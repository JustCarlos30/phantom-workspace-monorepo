import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { Store } from '../src/store.mjs';
import { startGate } from '../src/gate.mjs';

async function family(t, maxTokens = 10, localLimit) {
  const f = await fixture(t);
  const children = ['a', 'b'].map(key => ({
    key, goal: key, scope: [`${key}.mjs`], checks: f.spec.checks,
    budget: { ...(localLimit !== undefined ? { maxTokens: localLimit } : {}) },
  }));
  const task = f.store.create({ ...f.spec, lane: 'coordinated', scope: ['a.mjs', 'b.mjs'],
    budget: { ...f.spec.budget, ...(maxTokens !== null ? { maxTokens } : {}) },
    coordination: { children },
  });
  const parent = f.store.begin(task.id, {}, f.root);
  const runs = children.map(({ key, ...fields }) => {
    const workspace = path.join(f.home, key);
    const child = f.store.createChild(parent.id, key, { ...fields, lane: 'direct', workspace });
    return f.store.begin(child.id, {}, workspace);
  });
  return { ...f, parent, runs };
}

async function childGate(t, f, index = 0) {
  const run = f.runs[index];
  const gate = await startGate({ store: f.store, runId: run.id, root: run.workspace, spec: f.store.task(run.taskId).contract });
  t.after(() => gate.close());
  gate.bind('session');
  return { gate, send: () => fetch(`${gate.url}/model`, {
    method: 'POST', headers: { Authorization: `Bearer ${gate.token}` },
    body: JSON.stringify({ sessionID: 'session', model: 'test' }),
  }) };
}

function noTurn(f, index = 0) {
  const run = f.runs[index];
  assert.equal(f.store.run(run.id).turns, 0);
  assert.equal(f.store.run(f.parent.id).turns, 0);
  assert.equal(f.store.events(run.taskId).some(event => event.type === 'model.requested'), false);
}

test('aggregateTokenLimit devuelve null sin padre y el tope del padre para sus hijos', async t => {
  const f = await family(t);
  assert.equal(f.store.aggregateTokenLimit(f.parent.id), null);
  for (const run of f.runs) assert.equal(f.store.aggregateTokenLimit(run.id), 10);
});

test('aggregateTokenLimit devuelve null cuando el padre no declara tope', async t => {
  const f = await family(t, null);
  for (const run of f.runs) assert.equal(f.store.aggregateTokenLimit(run.id), null);
});

test('chargeTokens sin padre persiste el consumo y devuelve agregados null', async t => {
  const f = await family(t);
  assert.deepEqual(f.store.chargeTokens(f.parent.id, 0), { spent: 0, aggregate: null, aggregateLimit: null });
  assert.equal(f.store.run(f.parent.id).tokensSpent, 0);
});

test('chargeTokens suma hijos, sustituye el mismo run y persiste incluso al agotar', async t => {
  const f = await family(t), [a, b] = f.runs;
  assert.deepEqual(f.store.chargeTokens(a.id, 4), { spent: 4, aggregate: 4, aggregateLimit: 10 });
  assert.deepEqual(f.store.chargeTokens(b.id, 5), { spent: 5, aggregate: 9, aggregateLimit: 10 });
  assert.deepEqual(f.store.chargeTokens(a.id, 7), { spent: 7, aggregate: 12, aggregateLimit: 10 });
  const reopened = new Store(f.store.file);
  try {
    assert.equal(reopened.run(a.id).tokensSpent, 7);
    assert.equal(reopened.run(b.id).tokensSpent, 5);
    assert.deepEqual(reopened.run(f.parent.id).childTokens, { [a.id]: 7, [b.id]: 5 });
  } finally { reopened.close(); }
});

test('chargeTokens registra hijos sin tope agregado', async t => {
  const f = await family(t, null);
  assert.deepEqual(f.store.chargeTokens(f.runs[0].id, 3), { spent: 3, aggregate: 3, aggregateLimit: null });
});

for (const spent of [-1, 0.5, '0', null, undefined, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
  test(`chargeTokens rechaza consumo inválido ${String(spent)} sin modificar registros`, async t => {
    const f = await family(t), run = f.runs[0];
    f.store.chargeTokens(run.id, 2);
    assert.throws(() => f.store.chargeTokens(run.id, spent), { message: 'Consumo de tokens no medible' });
    assert.equal(f.store.run(run.id).tokensSpent, 2);
    assert.deepEqual(f.store.run(f.parent.id).childTokens, { [run.id]: 2 });
  });
}

test('chargeTokens revierte el registro si el padre ya no está activo', async t => {
  const f = await family(t), parent = f.store.run(f.parent.id);
  parent.status = 'failed'; f.store.saveRun(parent);
  assert.throws(() => f.store.chargeTokens(f.runs[0].id, 3), /Intento terminado o sustituido/);
  assert.equal(f.store.run(f.runs[0].id).tokensSpent, undefined);
  assert.equal(f.store.run(parent.id).childTokens, undefined);
});

test('gate de hijo sin tope local admite por debajo del agregado y cobra un turno', async t => {
  const f = await family(t), g = await childGate(t, f);
  f.store.chargeTokens(f.runs[1].id, 4);
  g.gate.meter(async () => 5);
  assert.equal((await g.send()).status, 200);
  assert.equal(f.store.run(f.runs[0].id).tokensSpent, 5);
  assert.equal(f.store.run(f.runs[0].id).turns, 1);
  assert.equal(f.store.run(f.parent.id).turns, 1);
});

for (const spent of [6, 7]) {
  test(`gate de hijo sin tope local rechaza agregado ${4 + spent} y conserva el consumo`, async t => {
    const f = await family(t), g = await childGate(t, f);
    f.store.chargeTokens(f.runs[1].id, 4);
    g.gate.meter(async () => spent);
    const response = await g.send();
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'Presupuesto agregado de tokens agotado' });
    assert.equal(f.store.run(f.runs[0].id).tokensSpent, spent);
    assert.deepEqual(f.store.run(f.parent.id).childTokens, { [f.runs[1].id]: 4, [f.runs[0].id]: spent });
    noTurn(f);
  });
}

test('gate con tope agregado requiere medidor aunque el hijo no tenga tope local', async t => {
  const f = await family(t), g = await childGate(t, f), response = await g.send();
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'Presupuesto de tokens sin medidor' });
  noTurn(f);
});

test('gate propaga errores del medidor agregado sin registrar consumo ni turno', async t => {
  const f = await family(t), g = await childGate(t, f);
  g.gate.meter(async () => { throw new Error('medición fallida'); });
  const response = await g.send();
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'medición fallida' });
  assert.equal(f.store.run(f.parent.id).childTokens, undefined);
  noTurn(f);
});

test('gate rechaza medición agregada inválida antes de registrar consumo', async t => {
  const f = await family(t), g = await childGate(t, f);
  g.gate.meter(async () => -1);
  const response = await g.send();
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'Consumo de tokens no medible' });
  assert.equal(f.store.run(f.parent.id).childTokens, undefined);
  noTurn(f);
});

test('gate sin tope local ni agregado nunca invoca el medidor', async t => {
  const f = await family(t, null), g = await childGate(t, f);
  g.gate.meter(() => { throw new Error('no invocar'); });
  assert.equal((await g.send()).status, 200);
  assert.equal(f.store.run(f.runs[0].id).tokensSpent, undefined);
});

test('gate registra consumo antes de rechazar el tope local y prioriza su error', async t => {
  const f = await family(t, 10, 5), g = await childGate(t, f);
  f.store.chargeTokens(f.runs[1].id, 5);
  g.gate.meter(async () => 5);
  const response = await g.send();
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'Presupuesto de tokens agotado' });
  assert.equal(f.store.run(f.runs[0].id).tokensSpent, 5);
  assert.equal(f.store.run(f.parent.id).childTokens[f.runs[0].id], 5);
  noTurn(f);
});

test('Store mantiene límites efectivos de herramientas y turnos antes de autorizar otra acción', async t => {
  const f = await fixture(t);
  const task = f.store.create({ ...f.spec, budget: { ...f.spec.budget, maxTools: 1, maxTurns: 1 } });
  const run = f.store.begin(task.id, {}, f.root);
  const gate = await startGate({ store: f.store, runId: run.id, root: f.root, spec: task.contract });
  t.after(() => gate.close()); gate.bind('session');
  const send = (route, data) => fetch(`${gate.url}/${route}`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'session', ...data }) });
  assert.equal((await send('before', { callID: 'r1', tool: 'read', args: { filePath: 'sum.mjs' } })).status, 200);
  const tool = await send('before', { callID: 'r2', tool: 'read', args: { filePath: 'sum.mjs' } });
  assert.equal(tool.status, 403); assert.match((await tool.json()).error, /tools agotado/);
  assert.equal((await send('model', { model: 'fixture' })).status, 200);
  assert.equal((await send('model', { model: 'fixture' })).status, 403);
  assert.equal(f.store.run(run.id).tools, 1); assert.equal(f.store.run(run.id).turns, 1);
  assert.equal(f.store.events(task.id).filter(event => event.type === 'action.intended').length, 1);
});

test('Store rechaza tiempo agotado sin consumir turno ni herramienta', async t => {
  const f = await fixture(t), task = f.store.create(f.spec), run = f.store.begin(task.id, {}, f.root);
  f.store.patchRun(run.id, { startedAt: new Date(Date.now() - task.contract.budget.timeoutMs - 1000).toISOString() });
  const gate = await startGate({ store: f.store, runId: run.id, root: f.root, spec: task.contract });
  t.after(() => gate.close()); gate.bind('session');
  for (const [route, data] of [['model', { model: 'fixture' }], ['before', { callID: 'r1', tool: 'read', args: { filePath: 'sum.mjs' } }]]) {
    const response = await fetch(`${gate.url}/${route}`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'session', ...data }) });
    assert.equal(response.status, 403); assert.match((await response.json()).error, /tiempo agotado/);
  }
  assert.equal(gate.turns, 0); assert.equal(f.store.run(run.id).turns, 0); assert.equal(f.store.run(run.id).tools, 0);
});
