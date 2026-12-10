import test from 'node:test';
import assert from 'node:assert/strict';
import { contract } from '../src/contract.mjs';
import { spentTokens, usage } from '../src/opencode.mjs';
import { startGate } from '../src/gate.mjs';

const spec = { goal: 'tokens', lane: 'direct', workspace: '/tmp/repo', scope: ['a.mjs'], checks: [{ name: 'test', argv: ['node', '--test', 'test.mjs'] }] };
const card = budget => ({ ...spec, lane: 'coordinated', coordination: { children: [{ key: 'a', goal: spec.goal, scope: spec.scope, checks: spec.checks, budget }] } });
const message = (id, tokens, role = 'assistant') => ({ info: { id, role, tokens } });

test('maxTokens acepta los extremos válidos', () => {
  for (const maxTokens of [1, 100000000]) assert.equal(contract({ ...spec, budget: { maxTokens } }).budget.maxTokens, maxTokens);
});

for (const maxTokens of [0, -1, 1.5, '10', 100000001, null, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
  test(`maxTokens rechaza ${String(maxTokens)}`, () => {
    assert.throws(() => contract({ ...spec, budget: { maxTokens } }), { message: 'maxTokens debe estar entre 1 y 100000000' });
  });
}

test('la normalización sin maxTokens conserva sus bytes', () => {
  assert.equal(JSON.stringify(contract(spec)), JSON.stringify({
    ...spec, checks: [{ name: 'test', kind: 'acceptance', argv: spec.checks[0].argv, affected: true, affectedScope: spec.scope, cwd: '.', protect: [], timeoutMs: 30000, minPassedTests: 1 }],
    dependencies: [], budget: { timeoutMs: 180000, maxTurns: 8, maxTools: 40, maxRepairs: 0 },
  }));
});

test('el padre coordinated acepta y normaliza maxTokens', () => {
  assert.deepEqual(contract({ ...card(), budget: { maxTokens: 10 } }).budget, {
    timeoutMs: 180000, maxTurns: 8, maxTools: 40, maxRepairs: 0, maxTokens: 10,
  });
});

test('el hijo y judge.budget admiten maxTokens y judge valida su rango', () => {
  assert.equal(contract(card({ maxTokens: 10 })).coordination.children[0].budget.maxTokens, 10);
  for (const maxTokens of [1, 10, 100000000]) {
    assert.deepEqual(contract({ ...card(), judge: { budget: { maxTokens } } }).judge.budget, {
      timeoutMs: 180000, maxTurns: 12, maxTokens,
    });
  }
  for (const maxTokens of [0, 1.5, '10', 100000001]) {
    assert.throws(() => contract({ ...card(), judge: { budget: { maxTokens } } }), { message: 'judge.maxTokens debe estar entre 1 y 100000000' });
  }
});

test('spentTokens suma todos los mensajes assistant sin id', () => {
  for (const id of [undefined, null]) {
    assert.equal(spentTokens([message(id, { input: 10, output: 5 }), message(id, { input: 2, reasoning: 3 })]), 20);
  }
});

test('spentTokens cuenta los valores negativos como cero', () => {
  assert.equal(spentTokens([message('a', { input: -10, output: 5, reasoning: -3 }), message('b', { input: 2, output: -4, reasoning: 1 })]), 8);
});

// Fórmula única de budget.maxTokens en los dos motores: input + cache write + output + reasoning; cache read no cuenta.
test('spentTokens suma input, cache write, output y reasoning deduplicados, sin cache read', () => {
  const first = message('a', { input: 10, output: 5, reasoning: 3, cache: { read: 100, write: 200 } });
  assert.equal(spentTokens([first, message('a', { input: 999 }), message('b', { input: 2, output: 1 }), first]), 221);
  assert.equal(spentTokens([message('c', { input: 0, output: 0, cache: { read: 50000, write: 0 } })]), 0);
});

test('spentTokens distingue ausencia de uso e inválidos de cero observado', () => {
  for (const tokens of [undefined, null, {}, { input: null }, { output: Infinity }, { reasoning: NaN }, { input: '10' }]) {
    assert.equal(spentTokens([message('a', { input: 4 }), message('b', tokens)]), null);
  }
  assert.equal(spentTokens([message('a', { input: 0, output: 0 })]), 0);
  assert.equal(spentTokens([]), 0);
});

test('usage no colapsa mensajes sin id y conserva consumo ausente como null', () => {
  const reports = usage([message(undefined, { input: 2 }), message(undefined, null), message('a', { input: 3 }), message('a', { input: 99 })]).reports;
  assert.equal(reports.length, 3);
  assert.deepEqual(reports.map(report => report.tokens), [{ input: 2 }, null, { input: 3 }]);
});

test('spentTokens excluye otros roles antes de deduplicar', () => {
  assert.equal(spentTokens([message('a', { input: 100 }, 'user'), message('b', { output: 100 }, 'system'), message('a', { input: 2 })]), 2);
});

async function setup(t, maxTokens) {
  const events = [];
  let turns = 0;
  const store = {
    active() {}, run() { return { taskId: 'task' }; },
    consume(_runId, kind) { assert.equal(kind, 'model'); turns++; },
    event(_taskId, _runId, type) { events.push(type); },
  };
  const gate = await startGate({ store, runId: 'run', root: spec.workspace, spec: contract({ ...spec, budget: { ...(maxTokens !== undefined ? { maxTokens } : {}) } }) });
  t.after(() => gate.close());
  gate.bind('session');
  return { gate, events, turns: () => turns, send: () => fetch(`${gate.url}/model`, {
    method: 'POST', headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'session', model: 'test' }),
  }) };
}

test('sin maxTokens el gate nunca invoca el medidor', async t => {
  const f = await setup(t);
  f.gate.meter(() => { throw new Error('no invocar'); });
  assert.equal((await f.send()).status, 200);
  assert.equal(f.turns(), 1);
});

test('por debajo del tope el gate admite el turno', async t => {
  const f = await setup(t, 10);
  f.gate.meter(async () => 9);
  assert.equal((await f.send()).status, 200);
  assert.equal(f.turns(), 1);
  assert.deepEqual(f.events, ['model.requested']);
});

for (const spent of [10, 11]) {
  test(`consumo ${spent} agota el tope sin consumir turno en store`, async t => {
    const f = await setup(t, 10);
    f.gate.meter(async () => spent);
    const response = await f.send();
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'Presupuesto de tokens agotado' });
    assert.equal(f.turns(), 0);
    assert.equal(f.gate.turns, 0);
    assert.equal(f.events.includes('model.requested'), false);
  });
}

test('sin medidor el gate falla cerrado', async t => {
  const f = await setup(t, 10), response = await f.send();
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'Presupuesto de tokens sin medidor' });
  assert.equal(f.turns(), 0);
});

test('gate sin Store respeta turnos concurrentes del judge', async t => {
  const gate = await startGate({ root: '/tmp', spec: { lane: 'inspect', scope: [], budget: { maxTurns: 1, maxTools: 0, maxTokens: 10 } } });
  t.after(() => gate.close());
  gate.bind('session');
  gate.meter(async () => { await new Promise(resolve => setTimeout(resolve, 20)); return 0; });
  const send = (endpoint, data) => fetch(`${gate.url}/${endpoint}`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'session', ...data }) });
  const responses = await Promise.all([send('model', {}), send('model', {})]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 403]);
  assert.equal(gate.turns, 1);
});

test('un error del medidor se propaga sin consumir turno', async t => {
  const f = await setup(t, 10);
  f.gate.meter(async () => { throw new Error('medición fallida'); });
  const response = await f.send();
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'medición fallida' });
  assert.equal(f.turns(), 0);
  assert.equal(f.events.includes('model.requested'), false);
});

for (const spent of [-1, 0.5, '0', null, undefined, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
  test(`medidor inválido ${String(spent)} falla cerrado`, async t => {
    const f = await setup(t, 10);
    f.gate.meter(async () => spent);
    const response = await f.send();
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'Consumo de tokens no medible' });
    assert.equal(f.turns(), 0);
    assert.equal(f.events.includes('model.requested'), false);
  });
}

test('meter requiere función y solo permite una fijación', async t => {
  const f = await setup(t, 10);
  for (const value of [undefined, null, 1, {}]) assert.throws(() => f.gate.meter(value), { message: 'El medidor de tokens requiere una función' });
  f.gate.meter(() => 0);
  assert.throws(() => f.gate.meter(() => 1), { message: 'El medidor de tokens ya está fijado' });
  assert.equal((await f.send()).status, 200);
});
