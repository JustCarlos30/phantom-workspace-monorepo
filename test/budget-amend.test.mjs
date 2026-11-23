import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fixture } from './helpers.mjs';
import { coordinationFixture } from './coordination-helpers.mjs';
import { contract } from '../src/contract.mjs';
import { snapshot } from '../src/workspace.mjs';

test('amendBudget sube el límite de una tarea bloqueada y deja historial', async t => {
  const { store, spec } = await fixture(t);
  const task = store.create({ ...spec, budget: { ...spec.budget, maxTokens: 24000 } });
  store.blockAdmission(task.id, 'Presupuesto de tokens agotado');
  assert.throws(() => store.amendBudget(task.id, { maxTokens: 24000, reason: 'x' }), /superar/);
  assert.throws(() => store.amendBudget(task.id, { maxTokens: 50000, reason: ' ' }), /motivo/);
  assert.throws(() => store.amendBudget(task.id, { maxTokens: 50000, reason: 'x', expected: 1 }), /vigente/);
  const amended = store.amendBudget(task.id, { maxTokens: 60000, reason: 'Contexto inicial mayor', expected: 24000 });
  assert.equal(amended.contract.budget.maxTokens, 60000);
  assert.equal(amended.status, 'blocked');
  assert.deepEqual(amended.budgetHistory.map(h => [h.from, h.to, h.reason]), [[24000, 60000, 'Contexto inicial mayor']]);
  assert.equal(store.task(task.id).contract.budget.maxTokens, 60000);
  assert.ok(store.events(task.id).some(e => e.type === 'task.budget_amended'));
});

test('amendBudget rechaza tareas completadas o canceladas', async t => {
  const { store, spec } = await fixture(t);
  const task = store.create(spec);
  store.cancel(task.id);
  assert.throws(() => store.amendBudget(task.id, { maxTokens: 5000, reason: 'x' }), /ready o blocked/);
});

const blockedWithUsage = async (t, budget) => {
  const f = await fixture(t);
  const task = f.store.create({ ...f.spec, budget: { ...f.spec.budget, ...budget } });
  const run = f.store.begin(task.id, await snapshot(f.root), f.root);
  f.store.consume(run.id, 'model'); f.store.consume(run.id, 'tool'); f.store.consume(run.id, 'tool');
  f.store.finish(run.id, 'blocked', 'Presupuesto agotado');
  return { ...f, task, run };
};

test('amendBudget amplía turnos, herramientas y tokens a la vez y audita campo, antes/después y consumo observado', async t => {
  const { store, task, run } = await blockedWithUsage(t, { maxTurns: 100, maxTools: 500, maxTokens: 24000 });
  const amended = store.amendBudget(task.id, { maxTokens: 90000, maxTurns: 400, maxTools: 2000, reason: ' Exploración amplia ', expectedRevision: 1 });
  assert.deepEqual([amended.contract.budget.maxTokens, amended.contract.budget.maxTurns, amended.contract.budget.maxTools], [90000, 400, 2000]);
  assert.equal(amended.status, 'blocked'); assert.equal(amended.contractRevision, 2);
  const [entry] = amended.budgetHistory;
  assert.deepEqual(entry.changes, [{ field: 'maxTokens', from: 24000, to: 90000 }, { field: 'maxTurns', from: 100, to: 400 }, { field: 'maxTools', from: 500, to: 2000 }]);
  assert.deepEqual([entry.from, entry.to, entry.reason, entry.fromRevision, entry.toRevision, entry.afterRun], [24000, 90000, 'Exploración amplia', 1, 2, run.id]);
  assert.deepEqual(entry.observed, { turns: 1, tools: 2, tokensSpent: null });
  const kept = store.run(run.id);
  assert.deepEqual([kept.status, kept.turns, kept.tools, kept.contract.budget.maxTurns], ['failed', 1, 2, 100]);
  assert.deepEqual(store.events(task.id).find(e => e.type === 'task.budget_amended').data.changes, entry.changes);
});

test('amendBudget es atómico: un campo inválido no muta ni el contrato, ni la revisión, ni los eventos', async t => {
  const { store, task } = await blockedWithUsage(t, { maxTurns: 100, maxTools: 500, maxTokens: 24000 });
  const before = JSON.stringify(store.task(task.id)), events = store.events(task.id).length;
  for (const bad of [{ maxTokens: 50000, maxTurns: 100 }, { maxTurns: 200, maxTools: 1 }, { maxTurns: 200, maxTools: 5001 }, { maxTurns: 1001 }, { maxTurns: 200, maxTools: 2.5 },
    { maxTurns: 200, maxTokens: 24000 }, { maxTurns: 200, maxTokens: 100000001 }, { maxTurns: NaN }, {}]) {
    assert.throws(() => store.amendBudget(task.id, { ...bad, reason: 'x' }), undefined, JSON.stringify(bad));
  }
  assert.equal(JSON.stringify(store.task(task.id)), before);
  assert.equal(store.events(task.id).length, events);
});

test('amendBudget compara la revisión del contrato (CAS), conserva expected histórico de tokens y no admite expected sin tokens', async t => {
  const { store, task } = await blockedWithUsage(t, { maxTurns: 100, maxTools: 500 });
  store.amendBudget(task.id, { maxTurns: 150, reason: 'a', expectedRevision: 1 });
  assert.throws(() => store.amendBudget(task.id, { maxTools: 600, reason: 'b', expectedRevision: 1 }), /Revisión concurrente: la revisión vigente es 2, no 1/);
  assert.equal(store.task(task.id).contract.budget.maxTools, 500);
  assert.throws(() => store.amendBudget(task.id, { maxTools: 600, reason: 'b', expected: 2 }), /--max-tokens/);
  assert.throws(() => store.amendBudget(task.id, { maxTools: 600, reason: 'b', expectedRevision: 0 }), /contract-revision/);
  const amended = store.amendBudget(task.id, { maxTools: 600, maxTokens: 5000, reason: 'b', expected: null, expectedRevision: 2 });
  assert.equal(amended.contractRevision, 3);
  assert.deepEqual(amended.budgetHistory.map(h => h.changes.map(c => c.field)), [['maxTurns'], ['maxTokens', 'maxTools']]);
  assert.equal(amended.budgetHistory[0].from, undefined);
});

test('amendBudget rechaza tareas running, hijos del plan y respeta el techo del padre coordinado', async t => {
  const f = await fixture(t);
  const task = f.store.create(f.spec);
  f.store.begin(task.id, await snapshot(f.root), f.root);
  assert.throws(() => f.store.amendBudget(task.id, { maxTurns: 900, reason: 'x' }), /ready o blocked, no running/);
  const c = await coordinationFixture(t);
  const parent = c.store.create({ ...c.spec, budget: { ...c.spec.budget, maxTurns: 8, maxTools: 12 } });
  const [first] = c.spec.coordination.children;
  const child = c.store.insertTask(contract({ goal: first.goal, scope: first.scope, checks: first.checks, budget: first.budget, lane: 'direct', workspace: c.root }), { parentTaskId: parent.id, childKey: first.key });
  assert.throws(() => c.store.amendBudget(child.id, { maxTurns: 50, reason: 'x' }), /hijo forma parte del plan/);
  assert.throws(() => c.store.amendBudget(parent.id, { maxTurns: 8001, reason: 'x' }), /entre 1 y 8000/);
  assert.throws(() => c.store.amendBudget(parent.id, { maxTools: 40001, reason: 'x' }), /entre 1 y 40000/);
  assert.equal(c.store.amendBudget(parent.id, { maxTurns: 8000, maxTools: 40000, reason: 'Tope agregado mayor' }).contract.budget.maxTurns, 8000);
  assert.equal(c.store.task(child.id).contract.budget.maxTurns, 4);
  const single = f.store.create({ ...f.spec, budget: { ...f.spec.budget } });
  assert.throws(() => f.store.amendBudget(single.id, { maxTurns: 1001, reason: 'x' }), /entre 1 y 1000/);
});

test('CLI amend admite varios campos con --contract-revision, conserva --max-tokens/--revision y rechaza revisión obsoleta', async t => {
  const { store, spec, home } = await fixture(t);
  const task = store.create({ ...spec, budget: { ...spec.budget, maxTokens: 1000 } });
  const env = { ...process.env, PHANTOM_HOME: path.join(home, 'state') };
  const amend = args => spawnSync(process.execPath, ['bin/phantom.mjs', 'amend', task.id, ...args], { env, encoding: 'utf8' });
  const legacy = amend(['--max-tokens', '2000', '--revision', '999', '--reason', 'compat']);
  assert.equal(legacy.status, 1); assert.match(legacy.stderr, /El límite vigente es 1000, no 999/);
  const ok = amend(['--max-tokens', '2000', '--revision', '1000', '--reason', 'compat']);
  assert.equal(ok.status, 0, ok.stderr);
  const multi = amend(['--max-turns', '300', '--max-tools', '900', '--max-tokens', '5000', '--contract-revision', '2', '--reason', 'varios']);
  assert.equal(multi.status, 0, multi.stderr);
  const stale = amend(['--max-turns', '400', '--contract-revision', '2', '--reason', 'obsoleto']);
  assert.equal(stale.status, 1); assert.match(stale.stderr, /Revisión concurrente/);
  const bad = amend(['--max-turns', 'abc', '--reason', 'x']);
  assert.equal(bad.status, 1); assert.match(bad.stderr, /maxTurns/);
  const current = store.task(task.id);
  assert.deepEqual([current.contract.budget.maxTurns, current.contract.budget.maxTools, current.contract.budget.maxTokens, current.contractRevision], [300, 900, 5000, 3]);
});

test('CLI amend', async t => {
  const { store, spec, home } = await fixture(t);
  const task = store.create({ ...spec, budget: { ...spec.budget, maxTokens: 1000 } });
  const out = execFileSync(process.execPath, ['bin/phantom.mjs', 'amend', task.id, '--max-tokens', '2000', '--reason', 'prueba'], { env: { ...process.env, PHANTOM_HOME: path.join(home, 'state') }, encoding: 'utf8' }).toString();
  assert.match(out, /2000/);
});
