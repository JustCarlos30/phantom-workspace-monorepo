import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, document } from './load.mjs';
const { createHarnessSource, createTaskReplica, toCanvasTask } = await loadModule('../src/renderer/data/harness.ts');
const { createHarnessState } = await loadModule('../src/shared/harness.ts');
const connected = { state: 'connected', version: 'test', workspace: '/repo' };
const update = (revision, tasks = [], replace = false, status = connected) => ({ protocol: 1, revision, tasks, replace, status });

test('snapshot atrasado más eventos en vuelo conserva datos y estado nuevos', async () => {
  let resolve, receive;
  const bridge = { snapshot: () => new Promise(r => { resolve = r; }), onUpdate: fn => { receive = fn; return () => {}; } };
  const views = [], states = [];
  const off = createHarnessSource(bridge).connect({ tasks: tasks => views.push(tasks), harness: s => states.push(s) });
  receive(update(2, [document('b')]));
  receive(update(3, [document('a', { status: 'expired' })]));
  resolve(update(1, [document('a')], true, { state: 'connecting' }));
  await Promise.resolve();
  assert.equal(views.length, 1);
  assert.deepEqual(views[0].map(d => [d.id, d.status]), [['a', 'expired'], ['b', 'ready']]);
  assert.deepEqual(states, [connected]); off();
});

test('la réplica ignora duplicados y lotes viejos, reemplaza y detecta huecos de IPC', () => {
  const replica = createTaskReplica();
  replica.apply(update(4, [document('a'), document('b')], true));
  assert.equal(replica.apply(update(3, [], true, { state: 'connecting' })), false);
  assert.equal(replica.apply(update(4)), false);
  replica.apply(update(5, [document('b', { status: 'expired' })], true));
  assert.deepEqual(replica.snapshot().tasks.map(d => d.id), ['b']);
  assert.throws(() => replica.apply(update(7, [document('c')])), /Falta un lote/);
  assert.deepEqual(replica.snapshot().tasks.map(d => d.id), ['b']);
});

test('desmontar no permite que la foto pendiente publique y un rechazo del puente se informa', async () => {
  let resolve;
  const bridge = { snapshot: () => new Promise(r => { resolve = r; }), onUpdate: () => () => {} };
  const off = createHarnessSource(bridge).connect({ tasks: () => assert.fail('publicación tras desmontar'), harness: () => assert.fail('estado tras desmontar') });
  off(); resolve(update(0, [], true)); await Promise.resolve();
  const errors = [];
  const close = createHarnessSource({ snapshot: async () => { throw new Error('IPC cerrado'); }, onUpdate: () => () => {} }).connect({ tasks() {}, harness: s => errors.push(s) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(errors[0].state, 'off'); assert.match(errors[0].message, /IPC cerrado/); close();
});

test('main publica lotes monotónicos y su foto retira documentos reemplazados', () => {
  const state = createHarnessState();
  assert.equal(state.snapshot().revision, 0);
  state.update({ tasks: [document('a'), document('b')], replace: true, status: connected });
  const last = state.update({ tasks: [document('a')], replace: true });
  assert.equal(last.revision, 2);
  assert.deepEqual(state.snapshot().tasks.map(d => d.id), ['a']);
});

test('consumo desconocido, cero real y presupuesto sin límite siguen siendo distintos', () => {
  const base = document('a');
  assert.deepEqual(toCanvasTask(base).budget, { tokensSpent: null, maxTokens: null });
  assert.deepEqual(toCanvasTask({ ...base, run: { tokensSpent: 0, evidence: [] } }).budget, { tokensSpent: 0, maxTokens: null });
  assert.equal(toCanvasTask({ ...base, run: { tokensSpent: null, childTokens: { x: 50 }, evidence: [] } }).budget.tokensSpent, null);
  assert.equal(toCanvasTask({ ...base, run: { childTokens: { x: 3, y: 4 }, evidence: [] } }).budget.tokensSpent, 7);
});
