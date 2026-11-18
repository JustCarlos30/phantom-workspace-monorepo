import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fixture } from './helpers.mjs';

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

test('CLI amend', async t => {
  const { store, spec, home } = await fixture(t);
  const task = store.create({ ...spec, budget: { ...spec.budget, maxTokens: 1000 } });
  const out = execFileSync(process.execPath, ['bin/phantom.mjs', 'amend', task.id, '--max-tokens', '2000', '--reason', 'prueba'], { env: { ...process.env, PHANTOM_HOME: path.join(home, 'state') }, encoding: 'utf8' }).toString();
  assert.match(out, /2000/);
});
