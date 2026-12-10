import { mkdir, realpath, readFile, writeFile } from 'node:fs/promises';
import { writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import { workspaceRoot, projectIdentity, boundedPath, snapshot, changes, diff, assertNoLinkChanges, entryOf } from './workspace.mjs';
import { captureFiles, createWorktree, applyFiles, assertSnapshot, afterFiles, removeWorktree } from './worktrees.mjs';
import { planReuse, assertDelivery as assertDeliveryState, receiptOf } from './coordination-resume.mjs';
import { prepareContext, deliveryFor, withoutBodies } from './delegation-context.mjs';
import { check, checkFailureReason, checkTiming, dependencyFingerprint, evaluateCheckBaseline, evaluateCheckGrowth, measuredCheck, verifyCheck } from './checks.mjs';
import { writeTaskPatch } from './evidence.mjs';
import { retireRunWorktrees, TERMINAL_TASK } from './retention.mjs';
import { SkillSession } from './skills.mjs';
import { modelRef } from './opencode.mjs';
import { responsePolicy, encodeContext } from './communication.mjs';
import { processTracker } from './managed-process.mjs';
import { escalatedJudge, judgeSpecFor } from './judge-escalation.mjs';
import { archiveCaptures, assertCapturesIgnored, judgeCaptures } from './visual.mjs';
import { judgePolicy, judgeRequiredFiles } from './policy.mjs';
import { loadModelPlan, modelTier } from './model-routing.mjs';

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
  const project = (await projectIdentity(root)).id, timing = checkTiming(store, root);
  const run = store.begin(taskId, base, root), directory = path.join(artifactRoot, run.id);
  store.patchRun(run.id, { artifacts: directory });
  const tracker = processTracker(store, run.id, directory);
  const deadline = AbortSignal.timeout(spec.budget.timeoutMs), cancelled = new AbortController();
  const stopSignal = AbortSignal.any([deadline, cancelled.signal, ...(signal ? [signal] : [])]);
  const clock = performance.now(), timings = { mode: 'coordinated', phases: [] };
  const active = new Map(), children = new Map(), deliveries = new Map(), inputs = new Map();
  // Historial de veredictos del judge del padre (cada ronda de rechazo dirigido), para usage y ledger.
  const judges = [];
  const ordered = [], seen = new Set(), byKey = new Map(plan.children.map(c => [c.key, c]));
  const visit = key => { if (seen.has(key)) return; seen.add(key); byKey.get(key).dependencies.forEach(visit); ordered.push(byKey.get(key)); };
  plan.children.forEach(c => visit(c.key));
  let parentSkills, initialFiles, integrationRoot, sharedContext = null, published = false;
  let baseline = [];
  // Capturas base de los checks visuales con baseline: true, archivadas en el preflight del conjunto.
  const baselineCaptures = new Map();
  // Archiva las capturas visuales de unos resultados (fuera del workspace) y devuelve los resultados con `artifact`.
  const archiveVisual = async (workspace, checks, results, folder) => {
    const archived = [];
    for (const [index, result] of results.entries()) {
      const captures = result.visual?.captures;
      if (checks[index].kind !== 'visual' || !captures?.length) { archived.push(result); continue; }
      try { archived.push({ ...result, visual: { captures: await archiveCaptures(workspace, captures, path.join(directory, 'visual', folder), `c${index}`) } }); }
      catch (error) { archived.push({ ...result, passed: false, outcome: 'failed', error: error.message, visual: { captures: [] } }); }
    }
    return archived;
  };
  const save = async (name, value) => { const file = path.join(directory, name); await writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 }); return file; };
  const retire = async mode => {
    try {
      const results = await retireRunWorktrees(directory, mode);
      store.event(taskId, run.id, 'worktree.retired', { mode, removed: results.filter(r => r.removed).length, errors: results.filter(r => r.error).map(r => ({ worktree: r.worktree, error: r.error })) });
    } catch (failure) {
      try { store.event(taskId, run.id, 'worktree.retention_failed', { reason: failure?.message ?? String(failure) }); } catch {}
    }
  };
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
  // Un hijo reutilizado conserva su intento productor original; `delivery.reused` lo fija el store, no el JSON de entrega.
  const assertDelivery = delivery => assertDeliveryState({ store, knowledge, skills, project }, delivery, delivery.reused?.parentRunId ?? run.id);
  const failures = new Map(), skipped = new Map();
  let reuseReport = null;
  const dependentsOf = key => {
    const found = new Set(), walk = k => { for (const c of ordered) if (c.dependencies.includes(k) && !found.has(c.key)) { found.add(c.key); walk(c.key); } };
    walk(key); return [...found];
  };
  const childStates = () => ordered.map(child => {
    const record = children.get(child.key), task = record && store.task(record.id), link = record && store.run(run.id).children.find(c => c.key === child.key);
    const failure = failures.get(child.key), skip = skipped.get(child.key);
    return { key: child.key, taskId: record?.id ?? null, status: failure ? 'failed' : skip ? 'skipped' : task?.status ?? 'pending', reason: failure?.reason ?? skip?.reason ?? task?.reason ?? null,
      scope: failure ? 'local' : null, reused: Boolean(link?.reusedFrom), runId: task?.latestRun ?? null };
  });
  // Un fallo es local solo si el hijo llegó a tener intento propio, nada global cambió y los límites agregados siguen vivos.
  // Se decide con el estado observable del store y del workspace, nunca con el texto del error.
  const localFailure = async error => {
    const result = error.childResult;
    if (!result || result.status !== 'blocked' || !result.latestRun || stopSignal.aborted) return false;
    try { await authority(); await assertSnapshot(root, base); } catch { return false; }
    const parent = store.run(run.id), limits = spec.budget, attempt = store.run(result.latestRun);
    const spent = Object.values(parent.childTokens ?? {}).reduce((sum, value) => sum + value, 0);
    if (parent.turns >= limits.maxTurns || parent.tools >= limits.maxTools || (limits.maxTokens !== undefined && spent >= limits.maxTokens) || Date.now() - Date.parse(parent.startedAt) >= limits.timeoutMs) return false;
    return !(attempt.endedAt && Date.parse(attempt.endedAt) - Date.parse(attempt.startedAt) >= store.task(result.id).contract.budget.timeoutMs);
  };
  const ancestors = key => {
    const selected = new Set();
    const walk = k => { for (const dep of byKey.get(k).dependencies) if (!selected.has(dep)) { selected.add(dep); walk(dep); } };
    walk(key); return ordered.filter(c => selected.has(c.key)).map(c => deliveries.get(c.key));
  };
  // La card corre sus checks completos (base, integración y publicación); los hijos, reducidos a su scope.
  // Así la suite entera corre una vez por card y la base y el final se miden con el mismo conjunto de tests.
  const performChecks = async (workspace, checks, final = false, runBase) => {
    const results = [];
    for (const item of checks.map(({ affected: _a, affectedScope: _s, ...full }) => full)) {
      stopSignal.throwIfAborted();
      const run = spec => check(workspace, spec, stopSignal, tracker);
      const result = final ? await verifyCheck(item, { run, runBase, root: workspace, timing }) : await measuredCheck(item, run, timing);
      results.push(final ? evaluateCheckGrowth(result, item, baseline) : result);
    }
    stopSignal.throwIfAborted(); return results;
  };
  const settleUsage = async () => {
    const reports = [], missing = [], reused = [], current = store.run(run.id);
    for (const link of current.children) {
      const child = store.task(link.taskId), attempt = child.latestRun ? store.run(child.latestRun) : null;
      if (link.reusedFrom) {
        // Recibo histórico de una entrega ya pagada por un intento anterior: no suma a este intento ni a su coste.
        const own = attempt?.usage?.reports ?? null;
        reused.push({ key: link.key, taskId: child.id, runId: attempt?.id ?? null, producedBy: link.reusedFrom.parentRunId, chain: link.reusedFrom.chain,
          turns: attempt?.turns ?? null, tools: attempt?.tools ?? null, tokensSpent: attempt?.tokensSpent ?? null, reports: own,
          estimatedCost: own?.length && own.every(r => Number.isFinite(r.cost)) ? own.reduce((n, r) => n + r.cost, 0) : null });
        continue;
      }
      // Un hijo repetido por rechazo dirigido cuenta todos sus intentos de esta card, no solo el último.
      const attempts = current.childRetries?.[link.key] ? store.previousRuns(child.id, null) : attempt ? [attempt] : [];
      for (const item of attempts) {
        if (item.turns && !item.usage?.reports?.length) missing.push(child.id);
        for (const report of item.usage?.reports ?? []) reports.push({ ...report, taskId: child.id, runId: item.id });
      }
    }
    for (const verdict of current.judges?.length ? current.judges : current.judge ? [current.judge] : []) {
      for (const report of verdict.usage?.reports ?? []) reports.push({ ...report, role: 'judge', taskId, runId: run.id });
    }
    // Gasto de intentos anteriores de la card, incluida la labor fallida; lo desconocido queda en null.
    const history = store.previousRuns(taskId, run.id).map(prior => ({ runId: prior.id, status: prior.status, startedAt: prior.startedAt, endedAt: prior.endedAt ?? null,
      turns: prior.turns ?? null, tools: prior.tools ?? null, tokensSpent: prior.childTokens ? Object.values(prior.childTokens).reduce((sum, value) => sum + value, 0) : null,
      reports: prior.usage?.reports?.length ?? null, estimatedCost: prior.usage?.estimatedCost ?? null, usageRecorded: Boolean(prior.usage) }));
    const usage = { source: 'coordinated_children', reports, missing, estimatedCost: reports.length && !missing.length && reports.every(r => Number.isFinite(r.cost)) ? reports.reduce((n, r) => n + r.cost, 0) : null,
      reused, history,
      note: 'Consumo reportado por los hijos de este intento, incluido el trabajo fallido; las entregas reutilizadas aparecen como recibo histórico y las cifras de intentos anteriores en history. Los límites se aplican por intento, no de forma acumulada. Caché y estimaciones del motor no acreditan factura.' };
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
    inputs.set(child.key, input);
    const inherited = knowledge ? await knowledge.prepareContext(root, child) : null;
    const shared = sharedContext && deliveryFor(sharedContext, child.key, input);
    const delegation = { parentTaskId: taskId, parentRunId: run.id, key: child.key, base: base.hash, input: input.hash,
      dependencies: required.map(receiptOf), rules: inherited?.profile.knowledge.memory.rules.filter(rule => rule.space === 'workspace') ?? [], ...(shared ? { context: shared } : {}), assertAuthority: authority };
    await authority(); await assertSnapshot(root, base);
    await save(`input-${child.key}.json`, { snapshot: input, dependencies: delegation.dependencies, rules: delegation.rules, ...(shared ? { context: withoutBodies(shared) } : {}) });
    store.event(taskId, run.id, 'child.started', { key: child.key, taskId: record.id, input: input.hash });
    const result = await executeChild(record.id, { signal: stopSignal, artifacts: path.join(directory, 'children'), delegation,
      env: { ...env, OPENCODE_DB: path.join(directory, 'engines', `${child.key}.sqlite`) } });
    store.event(taskId, run.id, 'child.settled', { key: child.key, taskId: record.id, status: result.status, runId: result.latestRun, reason: result.reason });
    if (result.status !== 'completed') throw Object.assign(new Error(`Hijo ${child.key}: ${result.reason ?? result.status}`), { childResult: result });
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
  // Rechazo dirigido: modelo de la repetición. Se aplica la misma regla que direct ante judge_rejected: si al peldaño
  // alcanzado le quedan rondas (1 + maxRepairs en el inicial, roundsPerStep en uno escalado), se repite ahí; si no y la
  // escalera admite judge_rejected con subida disponible (maxSteps cuenta las subidas del intento anterior), sube un
  // peldaño; si no, repite en el alcanzado. Sin escalera, el modelo del contrato.
  const retryRoute = (contract, previousRun) => {
    const ladder = contract.escalation, rung = previousRun.rung ?? 0, used = previousRun.escalations ?? 0;
    if (!ladder) return { model: contract.model ?? model ?? null, variant: contract.variant ?? null, rung: null, decision: 'same_model', options: {} };
    const roundsInRung = rung === 0 ? contract.budget.maxRepairs + 1 : ladder.roundsPerStep;
    const roundsUsed = (previousRun.models ?? []).filter(item => item.rung === rung).length;
    let target = rung, decision = 'same_rung';
    if (roundsUsed >= roundsInRung) {
      if (ladder.on.includes('judge_rejected') && used < ladder.maxSteps && rung + 1 < ladder.ladder.length) { target = rung + 1; decision = 'next_rung'; }
      else decision = 'no_rung';
    }
    const step = ladder.ladder[target];
    return { model: step.model, variant: step.variant ?? null, rung: target, decision, options: { startRung: target, priorEscalations: used + (target > rung ? 1 : 0) } };
  };
  // Decide qué hijos repetir tras un judge_rejected o lanza `rejected` (la razón de hoy). Sin la opción no emite nada.
  const retryTargets = (verdicts, round, rejected) => {
    const limit = plan.retryChildren?.maxRounds ?? 0;
    if (!limit) throw new Error(rejected);
    const unmet = verdicts.filter(verdict => verdict.status !== 'met');
    const keys = unmet.filter(verdict => verdict.id.startsWith('child:')).map(verdict => verdict.id.slice(6)).filter(key => byKey.has(key));
    const deny = (reason, extra = {}) => { store.event(taskId, run.id, 'coordination.retry_denied', { reason, round, keys, ...extra }); throw new Error(rejected); };
    if (round > limit) deny('rounds_exhausted', { maxRounds: limit });
    if (!keys.length) deny('no_child');
    if (keys.length === ordered.length) deny('all_children');
    const reused = keys.filter(key => deliveries.get(key)?.reused || !inputs.has(key));
    if (reused.length) deny('reused_child', { children: reused });
    const upstream = keys.filter(key => dependentsOf(key).length);
    if (upstream.length) deny('has_dependents', { children: upstream });
    const growth = keys.filter(key => byKey.get(key).checks.some(item => item.minNewPassedTests !== undefined));
    if (growth.length) deny('tdd_growth', { children: growth });
    const parent = store.run(run.id), limits = spec.budget;
    const spent = Object.values(parent.childTokens ?? {}).reduce((sum, value) => sum + value, 0);
    if (stopSignal.aborted || parent.turns >= limits.maxTurns || parent.tools >= limits.maxTools || (limits.maxTokens !== undefined && spent >= limits.maxTokens) || Date.now() - Date.parse(parent.startedAt) >= limits.timeoutMs) deny('budget');
    return ordered.filter(child => keys.includes(child.key)).map(child => ({ child, objection: unmet.find(verdict => verdict.id === `child:${child.key}`).evidence }));
  };
  // Repite un hijo señalado partiendo de su entrega (su worktree la conserva), con la objeción del judge en el prompt.
  // La nueva entrega se mide contra la entrada original del hijo, así que sustituye a la anterior en la integración.
  const rerunChild = async ({ child, objection }, round, rejected) => {
    const previous = deliveries.get(child.key), record = children.get(child.key), input = inputs.get(child.key), workspace = previous.workspace;
    await authority(); await assertSnapshot(root, base); await assertDelivery(previous);
    const required = ancestors(child.key);
    for (const delivery of required) await assertDelivery(delivery);
    const route = retryRoute(store.task(record.id).contract, store.run(previous.runId));
    store.reopenChild(run.id, child.key, { round, rung: route.rung });
    const inherited = knowledge ? await knowledge.prepareContext(root, child) : null;
    const shared = sharedContext && deliveryFor(sharedContext, child.key, previous.snapshot);
    const delegation = { parentTaskId: taskId, parentRunId: run.id, key: child.key, base: base.hash, input: previous.snapshot.hash,
      dependencies: required.map(receiptOf), rules: inherited?.profile.knowledge.memory.rules.filter(rule => rule.space === 'workspace') ?? [], ...(shared ? { context: shared } : {}),
      retry: { round, objection, input: input.hash, previousRunId: previous.runId }, assertAuthority: authority };
    await authority(); await assertSnapshot(root, base);
    store.event(taskId, run.id, 'child.retry_started', { key: child.key, taskId: record.id, round, previousRunId: previous.runId, model: route.model, variant: route.variant, rung: route.rung, decision: route.decision, objection });
    const result = await executeChild(record.id, { signal: stopSignal, artifacts: path.join(directory, 'children'), delegation, ...route.options,
      env: { ...env, OPENCODE_DB: path.join(directory, 'engines', `${child.key}-retry-${round}.sqlite`) } });
    store.event(taskId, run.id, 'child.retry_settled', { key: child.key, taskId: record.id, round, status: result.status, runId: result.latestRun, reason: result.reason });
    if (result.status !== 'completed') throw new Error(`${rejected}; repetición dirigida de ${child.key} sin entrega: ${result.reason ?? result.status}`);
    const childRun = store.run(result.latestRun), final = await snapshot(workspace);
    // Procedencia en el intento del padre (estado del store, no del ejecutor): la reutilización posterior de la card
    // valida esta entrega contra su entrada asignada (base + antecesores), no contra la entrega anterior de la que partió.
    store.patchRun(run.id, { retriedInputs: { ...store.run(run.id).retriedInputs, [childRun.id]: input.hash } });
    const changed = changes(input, final);
    if (childRun.base.hash !== previous.snapshot.hash || final.hash !== childRun.result.snapshot || !childRun.evidence.at(-1)?.passed || final.index !== childRun.base.index || final.revision !== childRun.base.revision || !changed.length || changed.some(file => !child.scope.includes(file))) throw new Error(`stale_delivery: resultado inválido del hijo ${child.key}`);
    assertNoLinkChanges(input, final, changed, `stale_delivery: resultado inválido del hijo ${child.key}`);
    const files = await captureFiles(workspace, final, changed, stopSignal);
    const delivery = { key: child.key, taskId: record.id, runId: childRun.id, workspace, input: input.hash, snapshot: final, changed, files, summary: childRun.result.summary };
    await assertDelivery(delivery);
    await save(`delivery-${child.key}.json`, delivery);
    store.event(taskId, run.id, 'child.delivery_accepted', { ...receiptOf(delivery), retry: round });
    deliveries.set(child.key, delivery);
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
    // Paquete común: se verifica y persiste una vez, antes de arrancar hijos y de validar reutilizaciones.
    if (plan.context) {
      sharedContext = await timed('context_package', () => prepareContext(root, plan, base, stopSignal));
      await save('context-manifest.json', sharedContext.manifest); await assertSnapshot(root, base);
      store.event(taskId, run.id, 'context.prepared', { manifest: sharedContext.manifest.hash, ...sharedContext.manifest.metrics });
    }
    // Antes de ejecutar nada: las entregas aceptadas de intentos anteriores de esta card se validan o bloquean con diagnóstico.
    let reuse = null;
    try { reuse = await timed('reuse_validation', () => planReuse({ store, taskId, run: store.run(run.id), ordered, base, knowledge, skills, project, signal: stopSignal })); }
    catch (error) {
      if (error.report) { reuseReport = error.report; await save('reuse.json', { ...error.report, error: error.message }); store.event(taskId, run.id, 'reuse.rejected', { reason: error.message, children: error.report.children }); }
      throw error;
    }
    if (reuse) { reuseReport = reuse.report; await save('reuse.json', reuse.report); store.event(taskId, run.id, 'reuse.validated', { children: reuse.report.children }); }
    integrationRoot = path.join(directory, 'workspaces', 'integration');
    store.event(taskId, run.id, 'worktree.intended', { key: 'integration', workspace: integrationRoot, base: base.hash });
    await timed('integration_workspace', () => createWorktree(root, integrationRoot, base, initialFiles, stopSignal, tracker));
    await timed('preflight', async () => {
      assertCapturesIgnored(integrationRoot, spec.checks);
      baseline = (await performChecks(integrationRoot, spec.checks)).map((result, i) => evaluateCheckBaseline(result, spec.checks[i]));
      // Captura base del conjunto: el preflight corre sobre el árbol base; con baseline: true se archivan sus PNG.
      baseline = await archiveVisual(integrationRoot, spec.checks, baseline.map((result, i) => spec.checks[i].baseline && result.passed ? result : { ...result, ...(result.visual ? { visual: { captures: [] } } : {}) }), 'base');
      for (const [i, item] of spec.checks.entries()) if (item.baseline && baseline[i].visual?.captures?.length) baselineCaptures.set(item.name, baseline[i].visual.captures);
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
      const kept = reuse?.reused.get(key);
      if (kept) {
        // La entrega y su hijo no se reescriben: el intento vigente solo los referencia con su procedencia.
        kept.delivery.reused = store.reuseChild(run.id, key, kept.taskId);
        children.set(key, { id: kept.taskId }); deliveries.set(key, kept.delivery);
        await save(`delivery-${key}.json`, kept.delivery);
        store.event(taskId, run.id, 'child.delivery_accepted', { ...receiptOf(kept.delivery), reused: true });
        continue;
      }
      const inherited = parentSkills?.snapshot().required ?? [];
      const requirements = fields.skills || inherited.length ? { ...fields.skills, required: [...inherited, ...(fields.skills?.required ?? [])], maxBytes: fields.skills?.maxBytes ?? spec.skills?.maxBytes ?? 16000 } : undefined;
      const created = store.createChild(run.id, key, { ...fields, ...(requirements ? { skills: requirements } : {}), lane: 'direct', workspace: path.join(directory, 'workspaces', `child-${key}`), dependencies: dependencies.map(dep => children.get(dep).id) });
      children.set(key, created);
    }
    await timed('children', async () => {
      const pending = new Set(ordered.map(c => c.key).filter(key => !deliveries.has(key)));
      while (pending.size || active.size) {
        await authority();
        for (const child of ordered) {
          if (active.size >= plan.maxConcurrency) break;
          if (!pending.has(child.key) || child.dependencies.some(dep => !deliveries.has(dep))) continue;
          pending.delete(child.key);
          active.set(child.key, runChild(child).then(delivery => ({ key: child.key, delivery }), error => ({ key: child.key, error })));
        }
        if (!active.size) {
          if (!pending.size) break;
          throw new Error('Dependencias sin una entrega vigente');
        }
        const result = await Promise.race(active.values()); active.delete(result.key);
        if (result.error) {
          if (plan.failureMode !== 'continue-independent' || !await localFailure(result.error)) throw result.error;
          const reason = result.error.message;
          failures.set(result.key, { reason, runId: result.error.childResult.latestRun });
          store.event(taskId, run.id, 'child.failed_local', { key: result.key, taskId: children.get(result.key).id, runId: result.error.childResult.latestRun, reason });
          for (const key of dependentsOf(result.key)) {
            if (!pending.delete(key)) continue;
            const why = `Dependiente no ejecutable: falló ${result.key}`;
            skipped.set(key, { reason: why, blockedBy: result.key });
            store.cancel(children.get(key).id, why);
            store.event(taskId, run.id, 'child.skipped', { key, taskId: children.get(key).id, blockedBy: result.key, reason: why });
          }
          continue;
        }
        deliveries.set(result.key, result.delivery);
      }
      if (failures.size) throw new Error(`continue-independent: ${childStates().filter(s => ['failed', 'skipped'].includes(s.status)).map(s => `${s.key} (${s.status}: ${s.reason})`).join('; ')}; las entregas válidas se conservan para reintentar`);
    });
    // Integración, verificación conjunta y judge. Con coordination.retryChildren, un rechazo que señala hijos concretos
    // repite solo esos hijos y vuelve aquí (mismo run, lease y presupuesto del padre); sin la opción, una sola pasada como siempre.
    let receipts, combined, expected, combinedChecks, integrationDependencies, patch;
    for (let retryRound = 0; ; retryRound++) {
      await authority(); await assertSnapshot(root, base);
      receipts = ordered.map(child => receiptOf(deliveries.get(child.key))); combined = {};
      for (const child of ordered) {
        const delivery = deliveries.get(child.key); await assertDelivery(delivery);
        for (const [file, value] of Object.entries(delivery.files)) {
          if (Object.hasOwn(combined, file)) throw new Error(`Conflicto de integración: ${file}`);
          combined[file] = value;
        }
      }
      store.phase(run.id, 'verifying');
      if (retryRound) {
        // El worktree de integración vuelve a la base: la entrega repetida sustituye a la anterior, no se apila sobre ella.
        await removeWorktree(root, integrationRoot, tracker);
        await createWorktree(root, integrationRoot, base, initialFiles, stopSignal, tracker);
      }
      const integrated = await timed('integration', () => applyFiles(integrationRoot, combined, { expected: base, signal: stopSignal }));
      expected = afterFiles(base, combined);
      await assertSnapshot(integrationRoot, expected);
      const recheckRoot = path.join(directory, 'workspaces', 'base-recheck');
      let recheck = null;
      const runBase = async item => {
        recheck ??= createWorktree(root, recheckRoot, base, initialFiles, stopSignal, tracker);
        return check(await recheck, item, stopSignal, tracker);
      };
      try { combinedChecks = await timed('integration_verification', () => performChecks(integrationRoot, spec.checks, true, runBase)); }
      finally { if (recheck) await recheck.then(() => removeWorktree(root, recheckRoot, tracker), () => {}).catch(() => { /* retire() retira el resto */ }); }
      combinedChecks = await archiveVisual(integrationRoot, spec.checks, combinedChecks, `integration-${retryRound}`);
      integrationDependencies = (() => { try { return JSON.stringify(spec.checks.map(item => dependencyFingerprint(integrationRoot, item.cwd))); } catch { return null; } })();
      const stable = (await snapshot(integrationRoot)).hash === integrated.hash;
      const integrationProof = { stage: 'integration', passed: stable && combinedChecks.every(r => r.passed), stable, snapshot: integrated.hash, children: receipts, checks: combinedChecks, ...(retryRound ? { retryRound } : {}) };
      await save(retryRound ? `integration-checks-${retryRound}.json` : 'integration-checks.json', integrationProof); store.evidence(run.id, integrationProof);
      if (!integrationProof.passed) throw new Error(`La verificación conjunta falló; las entregas permanecen aisladas: ${stable ? checkFailureReason(combinedChecks) : 'los checks modificaron el conjunto integrado'}`);
      for (const delivery of deliveries.values()) await assertDelivery(delivery);
      await authority(); await assertSnapshot(root, base);
      patch = await writeTaskPatch(path.join(directory, `revision-${retryRound}`), integrationRoot, spec, originals, base, integrated);
      if (!spec.judge) break;
      // Judge del conjunto.
      {
        const { judgeItems, parseVerdict, runJudge, verificationSummary, cascadeSkipReason, cascadeObjections } = await import('./judge.mjs');
        const { visual, notes: visualNotes } = await judgeCaptures(integrationRoot, spec.checks, combinedChecks, baselineCaptures);
        const judge = options.judge ?? runJudge, items = judgeItems(spec, undefined, { visual });
        const verification = verificationSummary({ root: integrationRoot, snapshot: integrationProof.snapshot, checks: integrationProof.checks });
        const text = await readFile(patch, 'utf8'), truncated = text.length > 60000;
        // Judge del padre: como mínimo el tier máximo alcanzado por cualquier hijo con escalera (peldaño final de su intento).
        const ladders = [];
        let floor = null;
        for (const child of ordered) {
          const delivery = deliveries.get(child.key), childTask = store.task(delivery.taskId), ladder = childTask.contract.escalation?.ladder;
          if (!ladder) continue;
          ladders.push(ladder);
          const attempt = store.run(delivery.runId ?? childTask.latestRun), step = ladder[attempt.rung ?? 0];
          if (step && (!floor || step.tier > floor.tier)) floor = step;
        }
        const effective = await escalatedJudge({ root, ladders, floor, model: spec.judge.model ?? model,
          variant: spec.judge.variant ?? (spec.judge.model ? undefined : variant), declaredVariant: spec.judge.variant });
        const judgeModel = effective.model, judgeSpec = judgeSpecFor(spec, effective);
        // Cascada del conjunto: el ejecutor de la ronda es el hijo más fuerte (peldaño alcanzado o modelo del archivo).
        const cascade = spec.judge.cascade;
        let cascadeSkip = null;
        if (cascade) {
          const policy = await judgePolicy(root);
          let executorTier = null;
          try {
            const plan = ordered.some(child => !store.task(deliveries.get(child.key).taskId).contract.escalation) ? await loadModelPlan(root) : null;
            const tiers = ordered.map(child => {
              const delivery = deliveries.get(child.key), contract = store.task(delivery.taskId).contract;
              if (contract.escalation) return contract.escalation.ladder[store.run(delivery.runId ?? store.task(delivery.taskId).latestRun).rung ?? 0]?.tier ?? null;
              return modelTier(plan, contract.model ?? model);
            });
            executorTier = tiers.some(tier => tier === null || tier === undefined) ? null : Math.max(...tiers);
          } catch { executorTier = null; }
          cascadeSkip = cascadeSkipReason({ cascade, profile: spec.profile, required: judgeRequiredFiles(policy, spec.scope), allowRequired: policy.judgeRequiredCascade === true, items, executorTier });
        }
        const callJudge = async ({ callModel, callVariant, callSpec, objections, role, suffix = '' }) => {
          let result;
          try {
            result = await timed(role === 'first' ? 'judge_first' : 'judge', () => judge({ root: integrationRoot, spec: callSpec, items, changed: Object.keys(combined), patch: text.slice(0, 60000), truncated, verification,
              ...(visual.length ? { visual, visualNotes } : {}), ...(objections ? { objections } : {}), ...(role ? { role } : {}),
              model: callModel, variant: callVariant, provider, binary, env, signal: stopSignal, tracker, store, runId: run.id }));
          } catch (error) {
            if (typeof error?.prompt === 'string') await writeFile(path.join(directory, `judge${suffix}-prompt.txt`), error.prompt, { mode: 0o600 });
            if (typeof error?.response === 'string') await writeFile(path.join(directory, `judge${suffix}-response.txt`), error.response, { mode: 0o600 });
            const message = error instanceof Error ? error.message : String(error);
            throw new Error(message.startsWith('judge_') ? message : `judge_failed: ${message}`);
          }
          const parsed = parseVerdict(JSON.stringify({ verdicts: result?.verdicts, summary: result?.summary }), items);
          try { await assertSnapshot(integrationRoot, expected); }
          catch (error) { throw new Error(`judge_modified_workspace: ${error.message}`); }
          return { result, parsed };
        };
        const recordVerdict = async ({ result, parsed, recordModel, role, decisive, suffix = '', outcome }) => {
          const { passed, verdicts, summary } = parsed;
          const { usage, sessionId } = result;
          // Variante realmente ejecutada según runJudge (en Claude Code solo la declarada), no la heredada.
          const executedVariant = result.variant ?? null;
          const tag = role ? { role } : {};
          const body = { passed, snapshot: expected.hash, model: recordModel, variant: executedVariant, ...tag, items, verdicts, summary, usage: usage ?? null, sessionId: sessionId ?? null };
          const file = await save(`judge${suffix}.json`, body);
          if (decisive && suffix) await save('judge.json', body);
          if (result.prompt !== undefined) await writeFile(path.join(directory, `judge${suffix}-prompt.txt`), result.prompt, { mode: 0o600 });
          if (result.response !== undefined) await writeFile(path.join(directory, `judge${suffix}-response.txt`), result.response, { mode: 0o600 });
          const unmet = verdicts.filter(verdict => verdict.status !== 'met').map(verdict => verdict.id);
          judges.push({ round: retryRound, ...tag, passed, snapshot: expected.hash, model: recordModel, variant: executedVariant, sessionId: sessionId ?? null, unmet, usage: usage ?? null, ...(outcome ? { cascade: outcome } : {}) });
          store.patchRun(run.id, { ...(decisive ? { judge: { passed, snapshot: expected.hash, model: recordModel, variant: executedVariant, ...tag, sessionId: sessionId ?? null, verdicts, summary, usage: usage ?? null, file, ...(outcome ? { cascade: outcome } : {}) } } : {}), judges });
          store.event(taskId, run.id, 'judge.verdict', { passed, snapshot: expected.hash, unmet, model: recordModel, variant: executedVariant, ...tag, ...(retryRound ? { retryRound } : {}) });
          return unmet;
        };
        let parsed, objections;
        if (cascade && !cascadeSkip) {
          const firstSpec = { ...spec, judge: { ...spec.judge, model: cascade.first.model } };
          if (cascade.first.variant !== undefined) firstSpec.judge.variant = cascade.first.variant; else delete firstSpec.judge.variant;
          store.event(taskId, run.id, 'judge.started', { model: cascade.first.model, items: items.map(item => item.id), snapshot: expected.hash, role: 'first' });
          const first = await callJudge({ callModel: cascade.first.model, callVariant: cascade.first.variant, callSpec: firstSpec, role: 'first', suffix: '-first' });
          const saved = first.parsed.passed;
          await recordVerdict({ ...first, recordModel: cascade.first.model, role: 'first', decisive: saved, suffix: '-first', outcome: saved ? 'saved' : undefined });
          if (saved) {
            parsed = first.parsed;
            store.event(taskId, run.id, 'judge.cascade', { round: retryRound, outcome: 'saved', first: { model: cascade.first.model, unmet: [] } });
          } else objections = cascadeObjections(first.parsed.verdicts);
        } else if (cascade) store.event(taskId, run.id, 'judge.cascade', { round: retryRound, outcome: 'skipped', reason: cascadeSkip });
        if (!parsed) {
          const role = cascade ? 'final' : undefined;
          store.event(taskId, run.id, 'judge.started', { model: judgeModel, items: items.map(item => item.id), snapshot: expected.hash, ...(role ? { role } : {}), ...(effective.elevated ? { elevatedFrom: effective.from } : {}) });
          const strong = await callJudge({ callModel: judgeModel, callVariant: effective.variant, callSpec: judgeSpec, objections, role });
          parsed = strong.parsed;
          const outcome = objections ? (parsed.passed ? 'overturned' : 'confirmed') : cascade ? 'skipped' : undefined;
          const unmet = await recordVerdict({ ...strong, recordModel: judgeModel, role, decisive: true, outcome });
          if (objections) store.event(taskId, run.id, 'judge.cascade', { round: retryRound, outcome, first: { model: cascade.first.model, unmet: objections.map(item => item.id) }, final: { model: judgeModel, unmet } });
        }
        const { passed, verdicts } = parsed;
        const unmet = verdicts.filter(verdict => verdict.status !== 'met').map(verdict => verdict.id);
        if (passed) break;
        const rejected = `judge_rejected: requisitos sin acreditar: ${unmet.join(', ')}`;
        const targets = retryTargets(verdicts, retryRound + 1, rejected);
        store.phase(run.id, 'running');
        for (const target of targets) await rerunChild(target, retryRound + 1, rejected);
      }
    }
    await save('publication.json', { status: 'intended', base: base.hash, expected: expected.hash, changed: Object.keys(combined), children: receipts, patch });
    store.event(taskId, run.id, 'integration.publication_intended', { base: base.hash, expected: expected.hash, changed: Object.keys(combined), patch });
    await timed('publication', () => applyFiles(root, combined, { expected: base, signal: stopSignal,
      beforeWrite: async (file, value) => { await authority(); store.event(taskId, run.id, 'integration.file_intended', { file, before: base.entries[file] ?? null, after: value && entryOf(value) }); },
      afterWrite: async file => { published = true; store.event(taskId, run.id, 'integration.file_observed', { file }); if (knowledge) await knowledge.invalidate(root, [file]); },
    }));
    // Contenido publicado idéntico al verificado y misma huella de dependencias: se reutilizan los resultados del conjunto integrado.
    const dependencies = (workspace) => { try { return JSON.stringify(spec.checks.map(item => dependencyFingerprint(workspace, item.cwd))); } catch { return null; } };
    const rootDependencies = dependencies(root);
    const reusable = integrationDependencies !== null && integrationDependencies === rootDependencies && (await snapshot(root)).hash === expected.hash;
    const origin = { stage: 'integration_verification', snapshot: expected.hash, reason: 'published_content_identical' };
    if (reusable) store.event(taskId, run.id, 'verification.reused', origin);
    const results = reusable ? combinedChecks.map(result => ({ ...result, reusedFrom: origin })) : await timed('verification_0', () => performChecks(root, spec.checks, true));
    const final = await snapshot(root);
    const proof = { stage: 'publication', workspace: root, round: 0, passed: final.hash === expected.hash && results.every(r => r.passed), stable: final.hash === expected.hash, snapshot: final.hash, changed: Object.keys(combined), checks: results, children: receipts, patch };
    const file = await save('verification-0.json', proof); store.evidence(run.id, { ...proof, file });
    if (!proof.passed) throw new Error('La verificación del workspace publicado falló; revisa el parche y la evidencia');
    for (const delivery of deliveries.values()) await assertDelivery(delivery);
    await authority(); await assertSnapshot(root, final);
    await save('publication.json', { status: 'verified', snapshot: final.hash, children: receipts, patch });
    await settleUsage();
    await authority(); await assertSnapshot(root, final); stopSignal.throwIfAborted();
    await retire('all');
    return store.finish(run.id, 'completed', 'Conjunto integrado y comprobado sobre el workspace final', {
      snapshot: final.hash, changed: proof.changed, artifacts: directory, children: receipts, ...(reuseReport ? { reuse: reuseReport } : {}),
      ...(spec.judge ? { judge: { passed: true, snapshot: expected.hash } } : {}),
      summary: `${deliveries.size} entregas integradas y verificadas.\n${ordered.map(c => `${c.key}: ${deliveries.get(c.key).summary ?? 'Entrega aceptada.'}`).join('\n')}`,
    });
  } catch (error) {
    cancelled.abort(error);
    await Promise.all(active.values());
    for (const child of children.values()) if (store.task(child.id).status === 'ready') store.cancel(child.id);
    const reason = deadline.aborted ? 'Presupuesto de tiempo agregado agotado' : error.message;
    let states = [];
    try { states = childStates(); } catch (failure) { store.event(taskId, run.id, 'child.states_unavailable', { reason: failure.message }); }
    store.event(taskId, run.id, 'coordination.failed', { reason, publicationObserved: published, failureMode: plan.failureMode ?? 'fail-fast', children: states });
    try { await save('interrupted-workspace.json', { snapshot: await snapshot(root), diff: diff(root), publicationObserved: published }); }
    catch (failure) { store.event(taskId, run.id, 'workspace.observation_failed', { reason: failure.message }); }
    try { await settleUsage(); } catch (failure) { store.event(taskId, run.id, 'usage.unavailable', { reason: failure.message }); }
    let terminal = false;
    try { terminal = TERMINAL_TASK.includes(store.task(taskId).status); } catch {}
    await retire(terminal ? 'all' : 'integration');
    return store.finish(run.id, signal?.aborted ? 'cancelled' : 'blocked', reason, { artifacts: directory, publicationObserved: published, childStates: states, ...(reuseReport ? { reuse: reuseReport } : {}) });
  }
}
