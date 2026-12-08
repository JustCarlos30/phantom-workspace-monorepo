import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { snapshot, changes, assertNoLinkChanges } from './workspace.mjs';
import { captureFiles, assertSnapshot, afterFiles } from './worktrees.mjs';
import { evaluateCheckGrowth } from './checks.mjs';

export const receiptOf = delivery => ({ key: delivery.key, taskId: delivery.taskId, runId: delivery.runId, snapshot: delivery.snapshot.hash });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sansBudget = spec => ({ ...spec, budget: undefined });

// Revalida una entrega frente al registro del store, su worktree, su evidencia, la política y las skills vigentes.
// `parentRunId` es el intento que produjo al hijo: el vigente para hijos nuevos, el original para los reutilizados.
export async function assertDelivery({ store, knowledge, skills, project }, delivery, parentRunId) {
  const child = store.task(delivery.taskId), childRun = store.run(delivery.runId);
  if (child.status !== 'completed' || child.latestRun !== childRun.id || child.parentRunId !== parentRunId || childRun.result.snapshot !== delivery.snapshot.hash || !childRun.evidence.at(-1)?.passed) throw new Error(`stale_delivery: entrega sustituida: ${delivery.key}`);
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
}

// El JSON de entrega es una copia no fiable: solo sirve para detectar manipulación, nunca aporta rutas ni identidades.
async function savedDelivery(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw new Error(`evidencia corrupta: ${path.basename(file)} ilegible (${error.message})`);
  }
}

async function validate(ctx, key, found, required) {
  const { store, taskId, run, base, signal } = ctx, { child } = found;
  const childRun = store.run(child.latestRun), origin = store.run(child.parentRunId);
  if (origin.taskId !== taskId) throw new Error('el intento productor pertenece a otra card');
  if (!same(sansBudget(origin.contract), sansBudget(run.contract))) throw new Error('el objetivo, alcance o checks de la card cambiaron desde el intento productor');
  if (origin.base.hash !== base.hash) throw new Error(`base_changed: el intento productor ${origin.id} partió de ${origin.base.hash.slice(0, 12)} y el workspace actual es ${base.hash.slice(0, 12)}`);
  if (childRun.status !== 'completed' || !childRun.evidence.at(-1)?.passed || typeof childRun.result?.snapshot !== 'string') throw new Error('el hijo no conserva evidencia aprobada');
  const expectedInput = required.reduce((state, delivery) => afterFiles(state, delivery.files), base);
  // Una repetición dirigida (origin.retriedInputs) partió de la entrega anterior; su entrada asignada sigue siendo base + antecesores.
  const retried = origin.retriedInputs?.[childRun.id];
  const input = retried ? expectedInput : childRun.base;
  if ((retried ?? childRun.base.hash) !== expectedInput.hash) throw new Error('la entrada del hijo no coincide con la base y las entregas de sus antecesores');
  const saved = origin.artifacts ? await savedDelivery(path.join(origin.artifacts, `delivery-${key}.json`)) : undefined;
  if (saved === undefined) return null;
  const workspace = child.contract.workspace;
  let final;
  try { final = await snapshot(workspace); }
  catch (error) { throw new Error(`workspace_changed: worktree de la entrega no disponible (${error.message})`); }
  if (final.hash !== childRun.result.snapshot) throw new Error('workspace_changed: el worktree de la entrega ya no coincide con su snapshot aceptado');
  const changed = changes(input, final);
  if (final.index !== childRun.base.index || final.revision !== childRun.base.revision || !changed.length || changed.some(file => !child.contract.scope.includes(file))) throw new Error('stale_delivery: la entrega altera archivos fuera de su alcance, el índice o HEAD');
  assertNoLinkChanges(input, final, changed, 'stale_delivery');
  const files = await captureFiles(workspace, final, changed, signal);
  const delivery = { key, taskId: child.id, runId: childRun.id, workspace, input: input.hash, snapshot: final, changed, files, summary: childRun.result.summary };
  const { reused: _provenance, ...bare } = saved;
  if (!same(bare, delivery)) throw new Error(`evidencia corrupta: delivery-${key}.json no coincide con el worktree y el registro del hijo`);
  await assertDelivery(ctx, delivery, child.parentRunId);
  return delivery;
}

// Decide qué entregas de intentos anteriores de la misma card pueden reutilizarse. Solo lee y valida:
// ante cualquier invalidez lanza `reuse_invalid` con el diagnóstico y no se ejecuta ni publica nada.
// Un hijo sin entrega aceptada, o cuyos antecesores no se reutilizan, es trabajo pendiente normal.
export async function planReuse(ctx) {
  const { store, taskId, run, ordered, signal } = ctx;
  const candidates = store.reuseCandidates(taskId, run.id);
  if (!candidates.size) return null;
  const previous = store.previousRuns(taskId, run.id), report = { previousRuns: previous.map(item => item.id), children: [] };
  const events = store.events(taskId), reused = new Map();
  for (const prior of previous) {
    if (prior.status !== 'completed' && (prior.result?.publicationObserved || events.some(e => e.run_id === prior.id && e.type === 'integration.file_observed'))) {
      throw Object.assign(new Error(`reuse_blocked: el intento ${prior.id} publicó parcialmente; ejecuta recover/verify y revisa el workspace antes de reintentar`), { report });
    }
  }
  const dependencies = key => { const found = new Set(); const walk = k => { for (const dep of ordered.find(c => c.key === k).dependencies) if (!found.has(dep)) { found.add(dep); walk(dep); } }; walk(key); return ordered.filter(c => found.has(c.key)); };
  for (const planned of ordered) {
    signal?.throwIfAborted();
    const { key } = planned, found = candidates.get(key);
    if (!found) { report.children.push({ key, status: 'pending', reason: 'sin entrega aceptada anterior' }); continue; }
    const missing = planned.dependencies.filter(dep => !reused.has(dep));
    if (missing.length) { report.children.push({ key, status: 'pending', reason: `antecesores sin entrega reutilizable: ${missing.join(', ')}` }); continue; }
    let delivery;
    try { delivery = await validate(ctx, key, found, dependencies(key).map(c => reused.get(c.key).delivery)); }
    catch (error) {
      signal?.throwIfAborted();
      report.children.push({ key, status: 'invalid', taskId: found.child.id, reason: error.message });
      throw Object.assign(new Error(`reuse_invalid: ${key}: ${error.message}`), { report });
    }
    if (!delivery) { report.children.push({ key, status: 'pending', reason: 'la entrega anterior no se registró como aceptada' }); continue; }
    reused.set(key, { delivery, taskId: found.child.id });
    report.children.push({ key, status: 'reused', taskId: found.child.id, runId: found.child.latestRun, producedBy: found.child.parentRunId, chain: found.chain });
  }
  return { reused, report };
}
