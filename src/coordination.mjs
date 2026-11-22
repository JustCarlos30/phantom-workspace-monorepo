import { mkdir, realpath, readFile, writeFile } from 'node:fs/promises';
import { writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import { workspaceRoot, projectIdentity, boundedPath, snapshot, changes, diff, assertNoLinkChanges, entryOf } from './workspace.mjs';
import { captureFiles, createWorktree, applyFiles, assertSnapshot, afterFiles } from './worktrees.mjs';
import { check, evaluateCheckBaseline, evaluateCheckGrowth } from './checks.mjs';
import { writeTaskPatch } from './evidence.mjs';
import { SkillSession } from './skills.mjs';
import { modelRef } from './opencode.mjs';
import { responsePolicy, encodeContext } from './communication.mjs';
import { processTracker } from './managed-process.mjs';

const tools = ['read', 'glob', 'grep', 'list', 'edit', 'write', 'apply_patch', 'phantom_context', 'phantom_source', 'phantom_skills_resolve', 'phantom_skills_load', 'phantom_skills_resource'];
const within = (root, target) => { const relative = path.relative(root, target); return relative === '' || relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative); };

export async function executeCoordinated(store, taskId, options) {
  const { artifacts, model, variant, provider, binary, signal, knowledge, skills, executeChild, env } = options;
  modelRef(model); responsePolicy(options.responseMode); encodeContext({}, options.contextFormat);
  if (typeof executeChild !== 'function') throw new Error('Falta el ejecutor de hijos');
  const task = store.task(taskId), spec = task.contract, plan = spec.coordination;
  if (!plan) throw new Error('La etapa 3 requiere un plan coordination con contratos de hijos');
  const root = await workspaceRoot(spec.workspace);
  if (!artifacts || within(root, path.resolve(artifacts))) throw new Error('La evidencia debe guardarse fuera del workspace ejecutado');
  await mkdir(artifacts, { recursive: true, mode: 0o700 });
  const artifactRoot = await realpath(artifacts);
  if (within(root, artifactRoot)) throw new Error('La evidencia debe guardarse fuera del workspace ejecutado');
  for (const file of spec.scope) await boundedPath(root, file, { write: true });
  const prepared = knowledge ? await knowledge.prepareContext(root, spec) : null;
  const base = await snapshot(root);
  if (!base.revision) throw new Error('La coordinación requiere un repositorio con un commit inicial');
  const project = (await projectIdentity(root)).id;
  const run = store.begin(taskId, base, root), directory = path.join(artifactRoot, run.id);
  store.patchRun(run.id, { artifacts: directory });
  const tracker = processTracker(store, run.id, directory);
  const deadline = AbortSignal.timeout(spec.budget.timeoutMs), cancelled = new AbortController();
  const stopSignal = AbortSignal.any([deadline, cancelled.signal, ...(signal ? [signal] : [])]);
  const clock = performance.now(), timings = { mode: 'coordinated', phases: [] };
  const active = new Map(), children = new Map(), deliveries = new Map();
  const ordered = [], seen = new Set(), byKey = new Map(plan.children.map(c => [c.key, c]));
  const visit = key => { if (seen.has(key)) return; seen.add(key); byKey.get(key).dependencies.forEach(visit); ordered.push(byKey.get(key)); };
  plan.children.forEach(c => visit(c.key));
  let parentSkills, initialFiles, integrationRoot, published = false;
  let baseline = [];
  const save = async (name, value) => { const file = path.join(directory, name); await writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 }); return file; };
  const timed = async (name, action) => {
    const phase = { name, startMs: performance.now() - clock, status: 'running' }; timings.phases.push(phase);
    try { const value = await action(); phase.status = 'completed'; return value; }
    catch (error) { phase.status = 'failed'; throw error; }
    finally { phase.endMs = performance.now() - clock; phase.durationMs = phase.endMs - phase.startMs; }
  };
  const authority = async () => {
    stopSignal.throwIfAborted(); store.active(run.id);
    if (knowledge) await knowledge.assertPolicy(root, spec.scope, prepared.policyStamp);
    parentSkills?.assertReady();
    stopSignal.throwIfAborted();
  };
  const receiptOf = delivery => ({ key: delivery.key, taskId: delivery.taskId, runId: delivery.runId, snapshot: delivery.snapshot.hash });
  const assertDelivery = async delivery => {
    const child = store.task(delivery.taskId), childRun = store.run(delivery.runId);
    if (child.status !== 'completed' || child.latestRun !== childRun.id || child.parentRunId !== run.id || childRun.result.snapshot !== delivery.snapshot.hash || !childRun.evidence.at(-1)?.passed) throw new Error(`stale_delivery: entrega sustituida: ${delivery.key}`);
    if (child.contract.checks.some(item => item.minNewPassedTests !== undefined)) {
      const childBaseline = JSON.parse(await readFile(path.join(childRun.artifacts, 'baseline-checks.json'), 'utf8'));
      for (const item of child.contract.checks.filter(item => item.minNewPassedTests !== undefined)) {
        const result = childRun.evidence.at(-1).checks?.find(result => result.name === item.name);
        if (!result || !evaluateCheckGrowth(result, item, childBaseline).passed) throw new Error(`insufficient_new_tests: hijo ${delivery.key}, check ${item.name}`);
      }
    }
    await assertSnapshot(delivery.workspace, delivery.snapshot);
    if (knowledge) await knowledge.assertPolicy(delivery.workspace, child.contract.scope, childRun.policyStamp);
    for (const ref of childRun.skills?.references ?? []) skills.get(project, ref);
  };
  const ancestors = key => {
    const selected = new Set();
    const walk = k => { for (const dep of byKey.get(k).dependencies) if (!selected.has(dep)) { selected.add(dep); walk(dep); } };
    walk(key); return ordered.filter(c => selected.has(c.key)).map(c => deliveries.get(c.key));
  };
  const performChecks = async (workspace, checks, final = false) => {
    const results = [];
    for (const item of checks) { stopSignal.throwIfAborted(); const result = await check(workspace, item, stopSignal, tracker); results.push(final ? evaluateCheckGrowth(result, item, baseline) : result); }
    stopSignal.throwIfAborted(); return results;
  };
  const settleUsage = async () => {
    const reports = [], missing = [];
    for (const link of store.run(run.id).children) {
      const child = store.task(link.taskId), attempt = child.latestRun ? store.run(child.latestRun) : null;
      if (attempt?.turns && !attempt.usage?.reports?.length) missing.push(child.id);
      for (const report of attempt?.usage?.reports ?? []) reports.push({ ...report, taskId: child.id, runId: attempt.id });
    }
    for (const report of store.run(run.id).judge?.usage?.reports ?? []) reports.push({ ...report, role: 'judge', taskId, runId: run.id });
    const usage = { source: 'coordinated_children', reports, missing, estimatedCost: reports.length && !missing.length && reports.every(r => Number.isFinite(r.cost)) ? reports.reduce((n, r) => n + r.cost, 0) : null,
      note: 'Consumo reportado por los hijos, incluido el trabajo fallido. Caché y estimaciones del motor no acreditan factura.' };
    timings.totalMs = performance.now() - clock;
    store.patchRun(run.id, { usage, timings });
    await save('usage.json', usage); await save('timings.json', timings);
  };
  const runChild = async child => {
    const record = children.get(child.key), workspace = record.contract.workspace;
    await authority(); await assertSnapshot(root, base);
    const required = ancestors(child.key);
    for (const delivery of required) await assertDelivery(delivery);
    store.event(taskId, run.id, 'worktree.intended', { key: child.key, workspace, base: base.hash });
    await createWorktree(root, workspace, base, initialFiles, stopSignal, tracker);
    let input = base;
    for (const delivery of required) input = await applyFiles(workspace, delivery.files, { expected: input, signal: stopSignal });
    const inherited = knowledge ? await knowledge.prepareContext(root, child) : null;
    const delegation = { parentTaskId: taskId, parentRunId: run.id, key: child.key, base: base.hash, input: input.hash,
      dependencies: required.map(receiptOf), rules: inherited?.profile.knowledge.memory.rules.filter(rule => rule.space === 'workspace') ?? [], assertAuthority: authority };
    await authority(); await assertSnapshot(root, base);
    await save(`input-${child.key}.json`, { snapshot: input, dependencies: delegation.dependencies, rules: delegation.rules });
    store.event(taskId, run.id, 'child.started', { key: child.key, taskId: record.id, input: input.hash });
    const result = await executeChild(record.id, { signal: stopSignal, artifacts: path.join(directory, 'children'), delegation,
      env: { ...env, OPENCODE_DB: path.join(directory, 'engines', `${child.key}.sqlite`) } });
    store.event(taskId, run.id, 'child.settled', { key: child.key, taskId: record.id, status: result.status, runId: result.latestRun, reason: result.reason });
    if (result.status !== 'completed') throw new Error(`Hijo ${child.key}: ${result.reason ?? result.status}`);
    const childRun = store.run(result.latestRun), final = await snapshot(workspace);
    const changed = changes(childRun.base, final);
    if (childRun.base.hash !== input.hash || final.hash !== childRun.result.snapshot || !childRun.evidence.at(-1)?.passed || final.index !== childRun.base.index || final.revision !== childRun.base.revision || !changed.length || changed.some(file => !child.scope.includes(file))) throw new Error(`stale_delivery: resultado inválido del hijo ${child.key}`);
    assertNoLinkChanges(childRun.base, final, changed, `stale_delivery: resultado inválido del hijo ${child.key}`);
    const files = await captureFiles(workspace, final, changed, stopSignal);
    const delivery = { key: child.key, taskId: record.id, runId: childRun.id, workspace, input: input.hash, snapshot: final, changed, files, summary: childRun.result.summary };
    await assertDelivery(delivery);
    await save(`delivery-${child.key}.json`, delivery);
    store.event(taskId, run.id, 'child.delivery_accepted', receiptOf(delivery));
    return delivery;
  };
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 }); await mkdir(path.join(directory, 'engines'));
    store.patchRun(run.id, { artifacts: directory, requestedModel: model, requestedVariant: variant ?? null, policyStamp: prepared?.policyStamp ?? null });
    await save('contract.json', spec); await save('base.json', base);
    if (prepared) await save('context.json', prepared.profile);
    await authority();
    if (spec.skills) {
      if (!skills) throw new Error('skills_disabled: el padre requiere catálogo');
      parentSkills = new SkillSession(skills, project, { tools, record(type, data, packet) {
        const file = path.join(directory, 'skills.json');
        writeFileSync(`${file}.tmp`, JSON.stringify(packet, null, 2) + '\n', { mode: 0o600 }); renameSync(`${file}.tmp`, file);
        store.skillContext(run.id, type, data, packet);
      } });
      parentSkills.prepare(spec.skills);
    }
    initialFiles = await captureFiles(root, base, undefined, stopSignal);
    const originals = Object.fromEntries(spec.scope.map(file => [file, initialFiles[file]?.content ?? null]));
    await save('originals.json', originals);
    integrationRoot = path.join(directory, 'workspaces', 'integration');
    store.event(taskId, run.id, 'worktree.intended', { key: 'integration', workspace: integrationRoot, base: base.hash });
    await timed('integration_workspace', () => createWorktree(root, integrationRoot, base, initialFiles, stopSignal, tracker));
    await timed('preflight', async () => {
      baseline = (await performChecks(integrationRoot, spec.checks)).map((result, i) => evaluateCheckBaseline(result, spec.checks[i]));
      await save('baseline-checks.json', baseline);
      await assertSnapshot(integrationRoot, base); await assertSnapshot(root, base);
      const uncontrolled = baseline.find(r => r.error?.startsWith('process_guard:'));
      if (uncontrolled) throw new Error(`El verificador no terminó de forma controlada: ${uncontrolled.error}`);
      if (baseline.some(r => !r.tddBaseline && ['missing_test_report', 'invalid_test_report', 'insufficient_passing_tests'].includes(r.error))) throw new Error('Las comprobaciones no acreditan pruebas suficientes antes de delegar');
      if (baseline.some((r, i) => spec.checks[i].kind === 'regression' && !r.passed)) throw new Error('Hay una regresión previa al cambio; consulta baseline-checks.json');
      const tddChecks = baseline.filter(r => r.tddBaseline).map(r => r.name);
      if (tddChecks.length) store.event(taskId, run.id, 'preflight.tdd_baseline', { checks: tddChecks });
    });
    store.event(taskId, run.id, 'preflight.admitted');
    for (const child of ordered) {
      const { key, dependencies, ...fields } = child;
      const inherited = parentSkills?.snapshot().required ?? [];
      const requirements = fields.skills || inherited.length ? { ...fields.skills, required: [...inherited, ...(fields.skills?.required ?? [])], maxBytes: fields.skills?.maxBytes ?? spec.skills?.maxBytes ?? 16000 } : undefined;
      const created = store.createChild(run.id, key, { ...fields, ...(requirements ? { skills: requirements } : {}), lane: 'direct', workspace: path.join(directory, 'workspaces', `child-${key}`), dependencies: dependencies.map(dep => children.get(dep).id) });
      children.set(key, created);
    }
    await timed('children', async () => {
      const pending = new Set(ordered.map(c => c.key));
      while (pending.size || active.size) {
        await authority();
        for (const child of ordered) {
          if (active.size >= plan.maxConcurrency) break;
          if (!pending.has(child.key) || child.dependencies.some(dep => !deliveries.has(dep))) continue;
          pending.delete(child.key);
          active.set(child.key, runChild(child).then(delivery => ({ key: child.key, delivery }), error => ({ key: child.key, error })));
        }
        if (!active.size) throw new Error('Dependencias sin una entrega vigente');
        const result = await Promise.race(active.values()); active.delete(result.key);
        if (result.error) throw result.error;
        deliveries.set(result.key, result.delivery);
      }
    });
    await authority(); await assertSnapshot(root, base);
    const receipts = ordered.map(child => receiptOf(deliveries.get(child.key))), combined = {};
    for (const child of ordered) {
      const delivery = deliveries.get(child.key); await assertDelivery(delivery);
      for (const [file, value] of Object.entries(delivery.files)) {
        if (Object.hasOwn(combined, file)) throw new Error(`Conflicto de integración: ${file}`);
        combined[file] = value;
      }
    }
    store.phase(run.id, 'verifying');
    const integrated = await timed('integration', () => applyFiles(integrationRoot, combined, { expected: base, signal: stopSignal }));
    const expected = afterFiles(base, combined);
    await assertSnapshot(integrationRoot, expected);
    const combinedChecks = await timed('integration_verification', () => performChecks(integrationRoot, spec.checks, true));
    const stable = (await snapshot(integrationRoot)).hash === integrated.hash;
    const integrationProof = { stage: 'integration', passed: stable && combinedChecks.every(r => r.passed), stable, snapshot: integrated.hash, children: receipts, checks: combinedChecks };
    await save('integration-checks.json', integrationProof); store.evidence(run.id, integrationProof);
    if (!integrationProof.passed) throw new Error('La verificación conjunta falló; las entregas permanecen aisladas');
    for (const delivery of deliveries.values()) await assertDelivery(delivery);
    await authority(); await assertSnapshot(root, base);
    const patch = await writeTaskPatch(path.join(directory, 'revision-0'), integrationRoot, spec, originals, base, integrated);
    if (spec.judge) {
      const { judgeItems, parseVerdict, runJudge, verificationSummary } = await import('./judge.mjs');
      const judge = options.judge ?? runJudge, items = judgeItems(spec);
      const verification = verificationSummary({ root: integrationRoot, snapshot: integrationProof.snapshot, checks: integrationProof.checks });
      const text = await readFile(patch, 'utf8'), truncated = text.length > 60000;
      const judgeModel = spec.judge.model ?? model;
      const judgeVariant = spec.judge.variant ?? (spec.judge.model ? undefined : variant);
      store.event(taskId, run.id, 'judge.started', { model: judgeModel, items: items.map(item => item.id), snapshot: expected.hash });
      let result;
      try {
        result = await timed('judge', () => judge({ root: integrationRoot, spec, items, changed: Object.keys(combined), patch: text.slice(0, 60000), truncated, verification,
          model: judgeModel, variant: judgeVariant, provider, binary, env, signal: stopSignal, tracker }));
      } catch (error) {
        if (typeof error?.prompt === 'string') await writeFile(path.join(directory, 'judge-prompt.txt'), error.prompt, { mode: 0o600 });
        if (typeof error?.response === 'string') await writeFile(path.join(directory, 'judge-response.txt'), error.response, { mode: 0o600 });
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(message.startsWith('judge_') ? message : `judge_failed: ${message}`);
      }
      const { passed, verdicts, summary } = parseVerdict(JSON.stringify({ verdicts: result?.verdicts, summary: result?.summary }), items);
      try { await assertSnapshot(integrationRoot, expected); }
      catch (error) { throw new Error(`judge_modified_workspace: ${error.message}`); }
      const { usage, sessionId } = result;
      const file = await save('judge.json', { passed, snapshot: expected.hash, model: judgeModel, variant: judgeVariant ?? null, items, verdicts, summary, usage: usage ?? null, sessionId: sessionId ?? null });
      if (result.prompt !== undefined) await writeFile(path.join(directory, 'judge-prompt.txt'), result.prompt, { mode: 0o600 });
      if (result.response !== undefined) await writeFile(path.join(directory, 'judge-response.txt'), result.response, { mode: 0o600 });
      store.patchRun(run.id, { judge: { passed, snapshot: expected.hash, model: judgeModel, sessionId: sessionId ?? null, verdicts, summary, usage: usage ?? null, file } });
      const unmet = verdicts.filter(verdict => verdict.status !== 'met').map(verdict => verdict.id);
      store.event(taskId, run.id, 'judge.verdict', { passed, snapshot: expected.hash, unmet });
      if (!passed) throw new Error(`judge_rejected: requisitos sin acreditar: ${unmet.join(', ')}`);
    }
    await save('publication.json', { status: 'intended', base: base.hash, expected: expected.hash, changed: Object.keys(combined), children: receipts, patch });
    store.event(taskId, run.id, 'integration.publication_intended', { base: base.hash, expected: expected.hash, changed: Object.keys(combined), patch });
    await timed('publication', () => applyFiles(root, combined, { expected: base, signal: stopSignal,
      beforeWrite: async (file, value) => { await authority(); store.event(taskId, run.id, 'integration.file_intended', { file, before: base.entries[file] ?? null, after: value && entryOf(value) }); },
      afterWrite: async file => { published = true; store.event(taskId, run.id, 'integration.file_observed', { file }); if (knowledge) await knowledge.invalidate(root, [file]); },
    }));
    const results = await timed('verification_0', () => performChecks(root, spec.checks, true));
    const final = await snapshot(root);
    const proof = { stage: 'publication', workspace: root, round: 0, passed: final.hash === expected.hash && results.every(r => r.passed), stable: final.hash === expected.hash, snapshot: final.hash, changed: Object.keys(combined), checks: results, children: receipts, patch };
    const file = await save('verification-0.json', proof); store.evidence(run.id, { ...proof, file });
    if (!proof.passed) throw new Error('La verificación del workspace publicado falló; revisa el parche y la evidencia');
    for (const delivery of deliveries.values()) await assertDelivery(delivery);
    await authority(); await assertSnapshot(root, final);
    await save('publication.json', { status: 'verified', snapshot: final.hash, children: receipts, patch });
    await settleUsage();
    await authority(); await assertSnapshot(root, final); stopSignal.throwIfAborted();
    return store.finish(run.id, 'completed', 'Conjunto integrado y comprobado sobre el workspace final', {
      snapshot: final.hash, changed: proof.changed, artifacts: directory, children: receipts,
      ...(spec.judge ? { judge: { passed: true, snapshot: expected.hash } } : {}),
      summary: `${deliveries.size} entregas integradas y verificadas.\n${ordered.map(c => `${c.key}: ${deliveries.get(c.key).summary ?? 'Entrega aceptada.'}`).join('\n')}`,
    });
  } catch (error) {
    cancelled.abort(error);
    await Promise.all(active.values());
    for (const child of children.values()) if (store.task(child.id).status === 'ready') store.cancel(child.id);
    const reason = deadline.aborted ? 'Presupuesto de tiempo agregado agotado' : error.message;
    store.event(taskId, run.id, 'coordination.failed', { reason, publicationObserved: published });
    try { await save('interrupted-workspace.json', { snapshot: await snapshot(root), diff: diff(root), publicationObserved: published }); }
    catch (failure) { store.event(taskId, run.id, 'workspace.observation_failed', { reason: failure.message }); }
    try { await settleUsage(); } catch (failure) { store.event(taskId, run.id, 'usage.unavailable', { reason: failure.message }); }
    return store.finish(run.id, signal?.aborted ? 'cancelled' : 'blocked', reason, { artifacts: directory, publicationObserved: published });
  }
}
