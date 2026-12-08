import { mkdir, readFile, writeFile, realpath, lstat } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { processStatus } from './process-identity.mjs';
import { inspectManaged, processTracker } from './managed-process.mjs';
import { workspaceRoot, snapshot, changes, diff, hash, projectIdentity, assertNoLinkChanges } from './workspace.mjs';
import { writeTaskPatch } from './evidence.mjs';
import { Knowledge } from './knowledge.mjs';
import { Skills } from './skills.mjs';
import { check, checkTiming, measuredCheck } from './checks.mjs';
import { sweepOrphans } from './process-sweep.mjs';
import { escalatedJudge, judgeSpecFor } from './runtime.mjs';

const save = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
const inside = (root, file) => { const rel = path.relative(root, file); return rel === '' || rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel); };

export async function recoveryStatus(store, taskId) {
  const tree = store.recoveryTree(taskId);
  return { taskId: tree.task.id, status: tree.task.status, runId: tree.run?.id ?? null,
    members: await Promise.all(tree.members.map(async ({ task, run }) => ({ taskId: task.id, status: task.status, runId: run?.id ?? null,
      owner: run ? processStatus(run.owner) : null, recoveryOwner: run?.recovery?.state === 'observing' ? processStatus(run.recovery.owner) : null,
      processes: await Promise.all((run?.processes ?? []).map(async entry => ({ id: entry.id, kind: entry.kind, ...(await inspectManaged(entry)) }))),
    }))),
  };
}

async function originalsFor(run, spec, current) {
  let originals;
  try { originals = JSON.parse(await readFile(path.join(run.originalsFrom ?? run.artifacts, 'originals.json'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const result = {};
  for (const file of spec.scope) {
    if (!run.base.entries[file]) result[file] = null;
    else if (typeof originals?.[file] === 'string' && hash(Buffer.from(originals[file], 'base64')) === run.base.entries[file].hash) result[file] = originals[file];
    else if (current.entries[file]?.hash === run.base.entries[file].hash) result[file] = (await readFile(path.join(run.workspace, file))).toString('base64');
    else throw new Error(`No hay bytes originales fiables de ${file}; se conserva el diagnóstico sin fabricar un parche`);
  }
  return result;
}

export async function recover(store, taskId, { signal, waitMs = 5000, abandon = false } = {}) {
  const tree = store.recoveryTree(taskId);
  if (!tree.run || !['running', 'recovering'].includes(tree.run.status)) return { status: tree.run?.recovery?.state === 'reconciled' ? 'already_recovered' : 'terminal', task: tree.task };
  const claim = store.claimRecovery(tree.task.id, tree.run.id, tree.run.recovery?.id ?? null);
  const artifacts = tree.run.artifacts ?? (store.file !== ':memory:' ? path.join(path.dirname(store.file), 'artifacts', tree.run.id) : null);
  let file;
  const reports = [];
  try {
    if (!artifacts || tree.members.some(m => inside(m.run?.workspace ?? m.task.contract.workspace, path.resolve(artifacts)))) throw new Error('La evidencia de recuperación requiere un directorio externo');
    await mkdir(artifacts, { recursive: true, mode: 0o700 });
    const canonical = await realpath(artifacts);
    if (tree.members.some(m => inside(m.run?.workspace ?? m.task.contract.workspace, canonical))) throw new Error('La evidencia de recuperación apunta dentro del workspace');
    const directory = path.join(canonical, 'recoveries', claim.id); await mkdir(directory, { recursive: true, mode: 0o700 });
    file = path.join(directory, 'report.json');
    // Con los controladores ya muertos (claimRecovery), lo que aún lleve la marca de estos intentos es huérfano:
    // se termina antes de esperar la quiescencia, que sigue siendo quien decide.
    let swept = [];
    if (store.file !== ':memory:') try { swept = (await sweepOrphans(store, { runIds: tree.members.map(m => m.run?.id).filter(Boolean) })).terminated; } catch { /* auxiliar */ }
    for (const { task, run } of tree.members) {
      if (!run || !['running', 'recovering'].includes(run.status)) continue;
      signal?.throwIfAborted();
      let processes;
      const until = Date.now() + waitMs;
      do {
        processes = await Promise.all((run.processes ?? []).map(async entry => ({ id: entry.id, kind: entry.kind, ...(await inspectManaged(entry)) })));
        if (processes.every(p => p.quiet)) break;
        if (Date.now() >= until) throw new Error(`Procesos no reconciliados en ${task.id}; se conserva el lease y la evidencia`);
        await delay(50, undefined, { signal });
      } while (true);
      if (!Array.isArray(run.processes)) throw new Error('Intento antiguo sin registro de procesos; requiere reconciliación manual');
      const events = store.events(task.id), observed = new Set(events.filter(e => e.type === 'action.observed' && e.run_id === run.id).map(e => e.data.callID));
      const unconfirmedActions = events.filter(e => e.type === 'action.intended' && e.run_id === run.id && !observed.has(e.data.callID)).map(e => ({ seq: e.seq, callID: e.data.callID, tool: e.data.tool, args: e.data.args }));
      if (abandon) {
        try {
          await lstat(run.workspace);
          throw new Error(`El workspace de ${task.id} existe; usa recover normal (sin --abandon)`);
        } catch (error) { if (error.code !== 'ENOENT') throw error; }
        reports.push({ taskId: task.id, runId: run.id, workspace: { path: run.workspace, exists: false, error: 'ENOENT' },
          owner: processStatus(run.owner), quiet: true, processes, unconfirmedActions });
        continue;
      }
      const root = await workspaceRoot(run.workspace), current = await snapshot(root), changed = changes(run.base, current);
      let patch = null, patchError = null;
      try { patch = await writeTaskPatch(path.join(directory, run.id), root, task.contract, await originalsFor(run, task.contract, current), run.base, current); }
      catch (error) { patchError = error.message; }
      if ((await snapshot(root)).hash !== current.hash) throw new Error('El workspace cambió durante la observación de recuperación');
      reports.push({ taskId: task.id, runId: run.id, quiet: true, processes, snapshot: current, changed, outsideScope: changed.filter(f => !task.contract.scope.includes(f)),
        indexPreserved: current.index === run.base.index, headPreserved: current.revision === run.base.revision,
        patch, patchError, unconfirmedActions, diff: diff(root), admittedTurns: run.turns, admittedTools: run.tools,
        usage: run.usage, usageStatus: run.turns && !run.usage?.reports?.length ? 'unavailable_after_crash' : 'recorded_or_no_model_calls',
        // Peldaño persistido por el runtime al escalar: un run muerto a mitad de escalado conserva dónde estaba.
        ...(task.contract.escalation ? { escalation: { rung: run.rung ?? 0, escalations: run.escalations ?? 0, model: run.finalModel ?? task.contract.model ?? null,
          variant: run.finalVariant ?? null, rounds: run.models ?? [] } } : {}),
        attribution: 'Cambios observados desde la base; no acredita autoría exclusiva ni repetición segura de efectos externos.' });
    }
    const report = { claim, state: abandon ? 'abandoned' : 'reconciled', reports, swept, checkedAt: new Date().toISOString(), effectsReplayed: false, modelsCalled: 0 };
    await save(file, report);
    if (abandon) {
      const task = store.abandonRecovery(tree.task.id, claim.id, reports, file);
      return { status: 'abandoned', task, evidence: file, next: `cancel ${task.id} permite cancelar la tarea bloqueada; verify requiere evidencia reconciliada.` };
    }
    const task = store.finishRecovery(tree.task.id, claim.id, reports, file);
    return { status: 'recovered', task, evidence: file, next: `verify ${task.id} comprueba el artefacto existente; run ${task.id} inicia un intento nuevo explícito.` };
  } catch (error) {
    if (file) try { await save(file, { claim, state: 'unresolved', reports, error: error.message, effectsReplayed: false }); } catch { /* La reclamación y el error permanecen en SQLite. */ }
    store.releaseRecovery(tree.task.id, claim.id, file ?? null, error.message);
    throw error;
  }
}

export async function verifyRecovered(store, taskId, { artifacts, signal, judge } = {}) {
  const task = store.task(taskId), previous = task.latestRun && store.run(task.latestRun), spec = task.contract;
  if (!previous || !store.reconciliationOrigin(previous.id) || task.status !== 'blocked') throw new Error('verify requiere una tarea reconciliada mediante recover');
  if (spec.lane === 'inspect' || !spec.checks.length) throw new Error('Una inspección requiere retomar su respuesta con run; verify solo comprueba artefactos con checks');
  const root = await workspaceRoot(spec.workspace), initial = await snapshot(root);
  if (!artifacts || inside(root, path.resolve(artifacts))) throw new Error('La evidencia debe estar fuera del workspace');
  await mkdir(artifacts, { recursive: true, mode: 0o700 });
  const artifactRoot = await realpath(artifacts);
  if (inside(root, artifactRoot) || (previous.children ?? []).some(c => inside(c.workspace, artifactRoot))) throw new Error('La evidencia debe estar fuera de los workspaces');
  const run = store.begin(task.id, previous.base, root, { recoveryOf: previous.id }), directory = path.join(artifactRoot, run.id);
  store.patchRun(run.id, { artifacts: directory, policyStamp: previous.policyStamp ?? null, skills: previous.skills ?? null, originalsFrom: previous.originalsFrom ?? previous.artifacts,
    // El peldaño alcanzado viaja a cada verificación sucesiva: fija el tier mínimo del judge.
    ...(previous.rung !== undefined ? { rung: previous.rung } : {}) });
  if (spec.judge) store.patchRun(run.id, { judge: previous.judge ?? null });
  const tracker = processTracker(store, run.id, directory), timeout = AbortSignal.timeout(spec.budget.timeoutMs), stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let memory, skills;
  const validateAuthority = async () => {
    stop.throwIfAborted();
    if (memory) await memory.assertPolicy(root, spec.scope, previous.policyStamp);
    const project = (await projectIdentity(root)).id;
    for (const ref of previous.skills?.references ?? []) skills.get(project, ref);
    for (const link of previous.children ?? []) {
      const child = store.task(link.taskId), attempt = store.run(child.latestRun);
      if (child.status !== 'completed' || (await snapshot(child.contract.workspace)).hash !== attempt.result.snapshot) throw new Error('Entrega hija obsoleta; verifica el plan antes de reintentar');
      if (memory && attempt.policyStamp) await memory.assertPolicy(child.contract.workspace, child.contract.scope, attempt.policyStamp);
      for (const ref of attempt.skills?.references ?? []) skills.get(project, ref);
    }
  };
  try {
    if (previous.policyStamp) memory = new Knowledge(path.join(path.dirname(store.file), 'knowledge.sqlite'));
    if (previous.skills || previous.children) skills = new Skills(path.join(path.dirname(store.file), 'skills.sqlite'));
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await save(path.join(directory, 'contract.json'), spec); await save(path.join(directory, 'base.json'), previous.base); await save(path.join(directory, 'inspection-base.json'), initial);
    await validateAuthority();
    const changed = changes(previous.base, initial);
    if (initial.index !== previous.base.index || initial.revision !== previous.base.revision || changed.some(f => !spec.scope.includes(f))) throw new Error('La recuperación incluye cambios fuera del mandato o en índice/HEAD');
    assertNoLinkChanges(previous.base, initial, changed, 'La recuperación incluye cambios fuera del mandato');
    if (spec.lane !== 'inspect' && !changed.length) throw new Error('No hay un cambio atribuible desde la base interrumpida');
    const originals = await originalsFor(previous, spec, initial); await save(path.join(directory, 'originals.json'), originals);
    store.phase(run.id, 'verifying');
    const checks = [], timing = checkTiming(store, root); for (const item of spec.checks) checks.push(await measuredCheck(item, s => check(root, s, stop, tracker), timing));
    stop.throwIfAborted();
    const final = await snapshot(root), stable = final.hash === initial.hash;
    const covered = previous.judge?.passed === true && previous.judge.snapshot === final.hash;
    if (spec.judge && !covered && !judge) throw new Error('judge_required: verify no llama al modelo; el veredicto del judge no cubre este artefacto. Usa run para un intento nuevo o verify --judge');
    const patch = await writeTaskPatch(path.join(directory, 'revision-0'), root, spec, originals, previous.base, final);
    const children = (previous.children ?? []).map(c => { const child = store.task(c.taskId), attempt = store.run(child.latestRun); return { key: c.key, taskId: child.id, runId: attempt.id, snapshot: attempt.result.snapshot }; });
    const proof = { stage: 'publication', workspace: root, passed: stable && checks.every(c => c.passed), stable, snapshot: final.hash, changed, checks, children, patch, recoveryOf: previous.id };
    const file = path.join(directory, 'verification-0.json'); await save(file, proof); store.evidence(run.id, { ...proof, file });
    if (!proof.passed) throw new Error('El artefacto recuperado no supera la verificación o cambió durante ella');
    let summary = 'Artefacto recuperado verificado; cero llamadas al modelo.';
    if (spec.judge && !covered) {
      const { judgeItems, parseVerdict, runJudge, verificationSummary } = await import('./judge.mjs');
      const items = judgeItems(spec), verification = verificationSummary({ root, snapshot: final.hash, checks });
      const text = await readFile(patch, 'utf8'), truncated = text.length > 60000;
      // Judge no más débil que el peldaño que alcanzó el intento interrumpido.
      const effective = await escalatedJudge({ root, ladders: spec.escalation ? [spec.escalation.ladder] : [], floor: spec.escalation ? spec.escalation.ladder[previous.rung ?? 0] ?? null : null,
        model: spec.judge.model ?? judge.model, variant: spec.judge.variant ?? (spec.judge.model ? undefined : judge.variant), declaredVariant: spec.judge.variant });
      const judgeModel = effective.model;
      store.event(task.id, run.id, 'judge.started', { model: judgeModel, items: items.map(item => item.id), snapshot: final.hash, ...(effective.elevated ? { elevatedFrom: effective.from } : {}) });
      let result;
      try {
        result = await (judge.run ?? runJudge)({ root, spec: judgeSpecFor(spec, effective), items, changed, patch: text.slice(0, 60000), truncated, verification,
          model: judgeModel, variant: effective.variant, provider: judge.provider, binary: judge.binary, env: judge.env, signal: stop, tracker, store, runId: run.id });
      } catch (error) {
        if (typeof error?.prompt === 'string') await writeFile(path.join(directory, 'judge-prompt.txt'), error.prompt, { mode: 0o600 });
        if (typeof error?.response === 'string') await writeFile(path.join(directory, 'judge-response.txt'), error.response, { mode: 0o600 });
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(message.startsWith('judge_') ? message : `judge_failed: ${message}`);
      }
      const verdict = parseVerdict(JSON.stringify({ verdicts: result?.verdicts, summary: result?.summary }), items);
      try { if ((await snapshot(root)).hash !== final.hash) throw new Error('El workspace cambió después de verificar'); }
      catch (error) { throw new Error(`judge_modified_workspace: ${error.message}`); }
      const { usage, sessionId } = result;
      const file = path.join(directory, 'judge.json');
      // Variante realmente ejecutada según runJudge, no la heredada.
      const executedVariant = result.variant ?? null;
      await save(file, { passed: verdict.passed, snapshot: final.hash, model: judgeModel, variant: executedVariant, items, verdicts: verdict.verdicts, summary: verdict.summary, usage: usage ?? null, sessionId: sessionId ?? null });
      if (result.prompt !== undefined) await writeFile(path.join(directory, 'judge-prompt.txt'), result.prompt, { mode: 0o600 });
      if (result.response !== undefined) await writeFile(path.join(directory, 'judge-response.txt'), result.response, { mode: 0o600 });
      store.patchRun(run.id, { judge: { passed: verdict.passed, snapshot: final.hash, model: judgeModel, variant: executedVariant, sessionId: sessionId ?? null, verdicts: verdict.verdicts, summary: verdict.summary, usage: usage ?? null, file } });
      const unmet = verdict.verdicts.filter(v => v.status !== 'met').map(v => v.id);
      store.event(task.id, run.id, 'judge.verdict', { passed: verdict.passed, snapshot: final.hash, unmet, model: judgeModel, variant: executedVariant });
      if (!verdict.passed) throw new Error(`judge_rejected: requisitos sin acreditar: ${unmet.join(', ')}`);
      summary = verdict.summary || summary;
    }
    await validateAuthority(); if ((await snapshot(root)).hash !== final.hash) throw new Error('Evidencia obsoleta tras verificar');
    stop.throwIfAborted();
    return store.finish(run.id, 'completed', 'Artefacto recuperado verificado sin reanudar el modelo', { snapshot: final.hash, changed, children, artifacts: directory, summary });
  } catch (error) { return store.finish(run.id, signal?.aborted ? 'cancelled' : 'blocked', error.message, { artifacts: directory, recoveryOf: previous.id }); }
  finally { memory?.close(); skills?.close(); }
}
