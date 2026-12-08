import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { normalizeRecord, phantomRecords, aggregate, alerts, loadPriceTable } from '../src/ledger.mjs';

const zeroTokens = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0 };
const record = (overrides = {}) => normalizeRecord({ source: 'codex', sessionId: 'session-1', day: '2026-11-13', ...overrides });

test('normalizeRecord completa el objeto plano y conserva ceros y contadores originales', () => {
  const input = { tokens: { input: 100, cacheRead: 80, cacheWrite: 30, output: 20, reasoning: 10 }, tools: { read: { calls: 2, outputBytes: 123 } } };
  const normalized = record({ ...input, cost: 0, compacted: false, durationMs: 0 });
  assert.deepEqual(normalized.tokens, input.tokens);
  assert.equal(normalized.cost, 0);
  assert.equal(normalized.durationMs, 0);
  assert.equal(normalized.compacted, false);
  assert.equal(normalized.parentId, null);
  assert.equal(normalized.project, null);
  assert.equal(normalized.model, null);
  assert.equal(normalized.effort, null);
  assert.equal(normalized.outcome, null);
  assert.equal(normalized.maxContext, 0);
  assert.equal(normalized.calls, 0);
  assert.equal(normalized.imageReads, 0);
  assert.equal(normalized.kind, 'main');
  assert.ok(Number.isFinite(Date.parse(normalized.startedAt)));
  normalized.tokens.input = 1;
  normalized.tools.read.calls = 1;
  assert.equal(input.tokens.input, 100);
  assert.equal(input.tools.read.calls, 2);
  assert.deepEqual(record().tokens, zeroTokens);
  assert.equal(record({ source: 'phantom' }).kind, 'run');
});

test('normalizeRecord rechaza campos obligatorios ausentes y datos fuera del esquema', () => {
  const valid = { source: 'claude', sessionId: 's', day: '2026-11-13' };
  for (const key of ['source', 'sessionId', 'day']) {
    const input = { ...valid }; delete input[key];
    assert.throws(() => normalizeRecord(input), Error);
  }
  for (const invalid of [
    { source: 'other' }, { sessionId: '' }, { day: '2026-02-30' }, { day: '13-11-2026' },
    { calls: -1 }, { tokens: { input: 1.5 } }, { maxContext: NaN }, { imageReads: '20' },
    { project: 'relative/path' }, { kind: 'other' }, { outcome: 'running' }, { compacted: 1 },
    { startedAt: 'invalid' }, { durationMs: Infinity }, { cost: -1 }, { tools: { read: { calls: -1 } } },
  ]) assert.throws(() => normalizeRecord({ ...valid, ...invalid }), Error);
});

function fixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'phantom-ledger-'));
  const store = new Store(path.join(directory, 'state.sqlite'));
  t.after(() => { store.close(); rmSync(directory, { recursive: true, force: true }); });
  const workspace = path.join(directory, 'workspace');
  const task = { id: 'task-synthetic', latestRun: 'run-multi', project: { id: 'project-id', commonDir: '/repo/.git' }, contract: { workspace } };
  store.db.prepare('INSERT INTO tasks VALUES (?,?)').run(task.id, JSON.stringify(task));
  const runs = [
    { id: 'run-completed', status: 'completed', timings: { totalMs: 120.5 }, usage: { reports: [
      { messageId: 'm1', provider: 'openai', model: 'model-a', tokens: { input: 100, cache: { read: 80, write: 30 }, output: 20, reasoning: 10 }, cost: 0 },
      { messageId: 'm2', provider: 'openai', model: 'model-a', tokens: { input: 40, cache: { read: 10 }, output: 5 }, cost: 0 },
    ] } },
    { id: 'run-failed', status: 'failed', usage: { reports: [{ provider: 'anthropic', model: 'model-b', tokens: { input: 30, output: 10 }, cost: 0.25 }] } },
    { id: 'run-empty', status: 'interrupted', usage: null },
    { id: 'run-multi', status: 'completed', parentRunId: 'run-completed', usage: { reports: [
      { provider: 'anthropic', model: 'model-b', tokens: { input: 20, output: 2 }, cost: 0.1 },
      { provider: 'openai', model: 'model-a', tokens: { input: 50, cache: { write: 10 }, output: 5 }, cost: 0.2 },
    ] } },
  ];
  for (const [index, run] of runs.entries()) {
    const document = { ...run, taskId: task.id, startedAt: `2026-11-13T0${index}:00:00.000Z`, tools: 7 };
    store.db.prepare('INSERT INTO runs VALUES (?,?,?)').run(run.id, task.id, JSON.stringify(document));
  }
  return { store, workspace };
}

test('phantomRecords recupera todos los intentos sin eventos, suma por mensaje y no modifica Store', t => {
  const { store, workspace } = fixture(t);
  const before = store.db.prepare('SELECT * FROM runs ORDER BY rowid').all();
  const records = phantomRecords(store);
  assert.equal(records.length, 4);
  assert.equal(new Set(records.map(row => row.sessionId)).size, 4);
  const completed = records.find(row => row.sessionId === 'run-completed');
  assert.equal(completed.source, 'phantom');
  assert.equal(completed.kind, 'run');
  assert.equal(completed.project, workspace);
  assert.equal(completed.outcome, 'completed');
  assert.equal(completed.model, 'openai/model-a');
  assert.equal(completed.calls, 2);
  assert.deepEqual(completed.tokens, { input: 140, cacheRead: 90, cacheWrite: 30, output: 25, reasoning: 10 });
  assert.equal(completed.maxContext, 210);
  assert.equal(completed.durationMs, 120.5);
  assert.equal(completed.cost, 0);
  assert.deepEqual(completed.tools, {});
  const date = new Date(completed.startedAt);
  assert.equal(completed.day, `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`);
  const failed = records.find(row => row.sessionId === 'run-failed');
  assert.equal(failed.outcome, 'failed');
  assert.equal(failed.cost, 0.25);
  assert.equal(failed.durationMs, null);
  const empty = records.find(row => row.sessionId === 'run-empty');
  assert.equal(empty.outcome, 'interrupted');
  assert.equal(empty.calls, 0);
  assert.equal(empty.model, null);
  assert.equal(empty.cost, null);
  assert.equal(empty.maxContext, 0);
  assert.deepEqual(empty.tokens, zeroTokens);
  const multi = records.find(row => row.sessionId === 'run-multi');
  assert.equal(multi.model, 'anthropic/model-b, openai/model-a');
  assert.equal(multi.parentId, 'run-completed');
  assert.equal(multi.calls, 2);
  assert.deepEqual(multi.tokens, { input: 70, cacheRead: 0, cacheWrite: 10, output: 7, reasoning: 0 });
  assert.equal(multi.maxContext, 60);
  assert.ok(Math.abs(multi.cost - 0.3) < 1e-12);
  assert.deepEqual(store.db.prepare('SELECT * FROM runs ORDER BY rowid').all(), before);
});

test('phantomRecords conserva project explícito, desenlaces abiertos y costo desconocido', t => {
  const { store } = fixture(t);
  const task = store.list()[0]; task.project = '/explicit/project'; store.saveTask(task);
  const run = store.run('run-multi');
  run.status = 'running'; run.usage.reports[0].cost = null; store.saveRun(run);
  const records = phantomRecords(store);
  assert.ok(records.every(row => row.project === '/explicit/project'));
  assert.equal(records.find(row => row.sessionId === run.id).outcome, null);
  assert.equal(records.find(row => row.sessionId === run.id).cost, null);
  run.usage.estimatedCost = 0; store.saveRun(run);
  assert.equal(phantomRecords(store).find(row => row.sessionId === run.id).cost, 0);
});

test('phantomRecords conserva project legado cuando no hay workspace y mantiene desconocidos', t => {
  const { store } = fixture(t);
  const task = store.list()[0]; task.project = '/legacy'; delete task.contract.workspace; store.saveTask(task);
  const run = store.run('run-empty'); delete run.status; store.saveRun(run);
  const records = phantomRecords(store);
  assert.ok(records.every(row => row.project === '/legacy'));
  const unknown = records.find(row => row.sessionId === run.id);
  assert.equal(unknown.outcome, null);
  assert.equal(unknown.compacted, null);
});

test('phantomRecords atribuye cada intento a run.workspace antes del fallback legacy', t => {
  const { store, workspace } = fixture(t);
  const task = store.list()[0]; task.project = '/legacy/project'; store.saveTask(task);
  const run = store.run('run-completed'); run.workspace = '/observed/worktree'; store.saveRun(run);
  let records = phantomRecords(store);
  assert.equal(records.find(row => row.sessionId === run.id).project, '/observed/worktree');
  assert.equal(records.find(row => row.sessionId === 'run-empty').project, '/legacy/project');
  task.project = { id: 'identity' }; store.saveTask(task);
  records = phantomRecords(store);
  assert.equal(records.find(row => row.sessionId === run.id).project, '/observed/worktree');
  assert.equal(records.find(row => row.sessionId === 'run-empty').project, workspace);
  assert.equal(records.find(row => row.sessionId === 'run-empty').compacted, null);
});

test('el ledger incluye usage del judge directo una vez y conserva el rollup ya marcado', t => {
  const { store } = fixture(t), run = store.run('run-empty');
  const report = { provider: 'fixture', model: 'judge', messageId: 'judge-message', tokens: { input: 7, output: 3 }, cost: 0.2 };
  run.judge = { sessionId: 'judge-session', usage: { reports: [report] } }; store.saveRun(run);
  const direct = phantomRecords(store).find(row => row.sessionId === run.id);
  assert.equal(direct.calls, 1);
  assert.equal(direct.tokens.input, 7); assert.equal(direct.tokens.output, 3); assert.equal(direct.cost, 0.2);
  run.usage = { reports: [{ ...report, role: 'judge', runId: run.id }] }; store.saveRun(run);
  assert.deepEqual(phantomRecords(store).find(row => row.sessionId === run.id), direct);
});

test('phantomRecords usa el proveedor de cada report y deduplica modelos ya prefijados', t => {
  const { store } = fixture(t);
  const run = store.run('run-multi');
  run.usage.reports = [
    { provider: 'openai', model: 'gpt-6.1-sol' },
    { provider: 'openai', model: 'openai/gpt-6.1-sol' },
    { provider: 'azure', model: 'gpt-6.1-sol' },
    { provider: 'anthropic', model: 'anthropic/claude-sonnet' },
  ];
  store.saveRun(run);
  const item = phantomRecords(store).find(row => row.sessionId === run.id);
  assert.equal(item.model, 'anthropic/claude-sonnet, azure/gpt-6.1-sol, openai/gpt-6.1-sol');
  assert.equal(item.calls, 4);
});

test('aggregate calcula tasas por desenlace, desperdicio explícito y mediana sin renormalizar', () => {
  const rows = [
    record({ sessionId: 'a', outcome: 'completed', calls: 2, durationMs: 10, maxContext: 100, tokens: { input: 100, cacheRead: 50, cacheWrite: 20, output: 10, reasoning: 5 } }),
    record({ sessionId: 'b', outcome: 'failed', calls: 3, durationMs: 40, maxContext: 200, tokens: { input: 30, cacheRead: 10, cacheWrite: 7, output: 5, reasoning: 3 } }),
    record({ sessionId: 'c', outcome: 'cancelled', durationMs: 20, tokens: { input: 4, output: 1 } }),
    record({ sessionId: 'd', outcome: 'interrupted', durationMs: 30, tokens: { input: 6, output: 2 } }),
    record({ sessionId: 'e', tokens: { input: 200 } }),
  ];
  const [group] = aggregate(rows, { by: 'source' });
  assert.deepEqual(group, {
    key: 'codex', records: 5, calls: 5, completed: 1, failed: 1, acceptanceRate: 0.25,
    tokens: { input: 340, cacheRead: 60, cacheWrite: 27, output: 18, reasoning: 8 },
    knownOutcomes: 4, unknownOutcomes: 1, outcomeCoverage: 0.8,
    wastedTokens: 58, tokensPerCompleted: 453, medianDurationMs: 25, maxContext: 200,
  });
  assert.equal(aggregate(rows.slice(0, 3), { by: 'source' })[0].medianDurationMs, 20);
  const [unknown] = aggregate([record()], { by: 'status' });
  assert.equal(unknown.key, null);
  assert.equal(unknown.acceptanceRate, null);
  assert.equal(unknown.tokensPerCompleted, null);
  assert.equal(unknown.medianDurationMs, null);
  assert.equal(aggregate([rows[1]], { by: 'source' })[0].acceptanceRate, 0);
});

test('aggregate distingue cobertura desconocida de desperdicio cero', () => {
  const unknown = aggregate([record({ sessionId: 'u1', tokens: { input: 50 } }), record({ sessionId: 'u2' })], { by: 'source' })[0];
  assert.equal(unknown.knownOutcomes, 0);
  assert.equal(unknown.unknownOutcomes, 2);
  assert.equal(unknown.outcomeCoverage, 0);
  assert.equal(unknown.wastedTokens, 0);
  assert.equal(unknown.acceptanceRate, null);
  const mixed = aggregate([record({ sessionId: 'k', outcome: 'failed', tokens: { input: 10 } }), record({ sessionId: 'u', tokens: { input: 90 } })], { by: 'source' })[0];
  assert.deepEqual([mixed.knownOutcomes, mixed.unknownOutcomes, mixed.outcomeCoverage, mixed.wastedTokens], [1, 1, 0.5, 10]);
  const known = aggregate([record({ sessionId: 'c', outcome: 'completed' }), record({ sessionId: 'x', outcome: 'cancelled', tokens: { output: 4 } })], { by: 'source' })[0];
  assert.deepEqual([known.knownOutcomes, known.unknownOutcomes, known.outcomeCoverage, known.wastedTokens], [2, 0, 1, 4]);
});

test('phantomRecords mapea toolOutput cuando tools es contador y prioriza el objeto histórico', t => {
  const { store } = fixture(t), run = store.run('run-multi');
  run.toolOutput = { read: { calls: 3, outputBytes: 90000, deliveredBytes: 30000 }, edit: { calls: 1, outputBytes: 20, deliveredBytes: 20 } };
  run.compacted = true; store.saveRun(run);
  const mapped = phantomRecords(store).find(row => row.sessionId === run.id);
  assert.deepEqual(mapped.tools, { read: { calls: 3, outputBytes: 90000 }, edit: { calls: 1, outputBytes: 20 } });
  assert.equal(mapped.compacted, true);
  assert.equal(store.run(run.id).tools, 7);
  run.tools = { glob: { calls: 2, outputBytes: 50 } }; store.saveRun(run);
  assert.deepEqual(phantomRecords(store).find(row => row.sessionId === run.id).tools, run.tools);
});

test('aggregate agrupa por todas las dimensiones y filtra por fecha inclusiva y proyecto exacto', () => {
  const rows = [
    record({ sessionId: 'z', day: '2026-11-12', project: '/a', model: 'z', outcome: 'failed', kind: 'subagent' }),
    record({ sessionId: 'a', day: '2026-11-13', project: '/a', model: 'a', outcome: 'completed' }),
    record({ sessionId: 'b', day: '2026-11-14', project: '/b', model: null, source: 'claude' }),
  ];
  for (const [by, keys] of Object.entries({
    day: ['2026-11-12', '2026-11-13', '2026-11-14'], source: ['claude', 'codex'],
    model: [null, 'a', 'z'], project: ['/a', '/b'], session: ['a', 'b', 'z'],
    status: [null, 'completed', 'failed'], kind: ['main', 'subagent'],
  })) assert.deepEqual(aggregate(rows, { by }).map(row => row.key), keys);
  assert.deepEqual(aggregate(rows, { by: 'session', since: '2026-11-13', project: '/a' }).map(row => row.key), ['a']);
  assert.deepEqual(aggregate(rows, { by: 'day', project: '/missing' }), []);
  assert.deepEqual(aggregate([], { by: 'day' }), []);
  assert.throws(() => aggregate(rows, { by: 'invalid' }), Error);
  assert.throws(() => aggregate(rows, { by: 'day', since: 'invalid' }), Error);
});

test('alerts emite los cinco tipos y ordena por tokens descendentes', () => {
  const records = [
    record({ sessionId: 'long', maxContext: 200001, tokens: { input: 500 } }),
    record({ sessionId: 'poll', calls: 50, tools: { wait: { calls: 3 }, sleep: { calls: 2 } }, tokens: { input: 400 } }),
    record({ sessionId: 'effort', effort: 'xhigh', tokens: { input: 300 } }),
    record({ sessionId: 'failed', outcome: 'failed', tokens: { input: 200 } }),
    record({ sessionId: 'images', imageReads: 20, tokens: { input: 100, cacheRead: 20, cacheWrite: 3, output: 4, reasoning: 5 } }),
  ];
  const result = alerts(records);
  assert.deepEqual(result.map(alert => alert.type), ['long_session', 'polling', 'high_effort', 'failed_run', 'image_reads']);
  assert.deepEqual(result.map(alert => alert.tokens), [500, 400, 300, 200, 132]);
  for (const alert of result) {
    assert.equal(alert.source, 'codex');
    assert.equal(alert.project, null);
    assert.ok(alert.sessionId);
    assert.equal(typeof alert.detail, 'string');
    assert.ok(alert.detail.length);
  }
  assert.equal(alerts([record({ effort: 'high', outcome: 'failed', imageReads: 20 })]).length, 3);
});

test('alerts respeta límites estrictos de contexto, compactación y ambos umbrales de polling', () => {
  assert.deepEqual(alerts([
    record({ maxContext: 200000 }), record({ maxContext: 300000, compacted: true }),
    record({ calls: 40, tools: { wait: { calls: 4 } } }),
    record({ calls: 51, tools: { wait: { calls: 5 } } }),
    record({ effort: 'low', imageReads: 19, outcome: 'cancelled' }),
  ]), []);
  assert.equal(alerts([record({ maxContext: 200001, compacted: false })])[0].type, 'long_session');
  assert.match(alerts([record({ maxContext: 200001 })])[0].detail, /compacted=unknown/);
  assert.equal(alerts([record({ calls: 50, tools: { wait_agent: { calls: 3 }, list_agents: { calls: 2 } } })])[0].type, 'polling');
});

test('alerts permite personalizar contexto, herramientas y esfuerzos', () => {
  const input = record({ maxContext: 101, calls: 50, effort: 'custom', tools: { custom_poll: { calls: 5 } } });
  assert.deepEqual(alerts([input]), []);
  const result = alerts([input], { contextLimit: 100, pollTools: ['custom_poll', 'custom_poll'], highEfforts: ['custom'] });
  assert.deepEqual(result.map(alert => alert.type), ['long_session', 'polling', 'high_effort']);
  assert.match(result[1].detail, /pollCalls=5;/);
  assert.deepEqual(alerts([record({ effort: 'ultra' })], { highEfforts: [] }), []);
});

test('phantomRecords toma el esfuerzo de requestedVariant cuando no hay effort', t => {
  const { store } = fixture(t);
  const run = store.run('run-failed');
  run.requestedVariant = 'high'; store.saveRun(run);
  const withEffort = store.run('run-completed');
  withEffort.effort = 'low'; withEffort.requestedVariant = 'max'; store.saveRun(withEffort);
  const records = phantomRecords(store);
  assert.equal(records.find(row => row.sessionId === 'run-failed').effort, 'high');
  assert.equal(records.find(row => row.sessionId === 'run-completed').effort, 'low');
  assert.equal(records.find(row => row.sessionId === 'run-empty').effort, null);
});

const price = (input, output, extra = {}) => ({ inputPerMTok: input, outputPerMTok: output, ...extra });

test('phantomRecords sin tabla de precios no añade listCost', t => {
  const { store } = fixture(t);
  assert.ok(phantomRecords(store).every(row => !Object.hasOwn(row, 'listCost')));
});

test('phantomRecords calcula listCost con un modelo y conserva cost', t => {
  const { store } = fixture(t);
  const prices = new Map([['anthropic/model-b', price(2, 10)]]);
  const failed = phantomRecords(store, { prices }).find(row => row.sessionId === 'run-failed');
  assert.ok(Math.abs(failed.listCost - (30 * 2 + 10 * 10) / 1e6) < 1e-12);
  assert.equal(failed.cost, 0.25);
});

test('phantomRecords suma listCost por modelo y da null si falta precio o caché', t => {
  const { store } = fixture(t);
  const full = new Map([['anthropic/model-b', price(2, 10)], ['openai/model-a', price(4, 20, { cacheWritePerMTok: 5 })]]);
  const multi = phantomRecords(store, { prices: full }).find(row => row.sessionId === 'run-multi');
  assert.ok(Math.abs(multi.listCost - ((20 * 2 + 2 * 10) + (50 * 4 + 5 * 20 + 10 * 5)) / 1e6) < 1e-12);
  assert.ok(Math.abs(multi.cost - 0.3) < 1e-12);
  const missing = phantomRecords(store, { prices: new Map([['anthropic/model-b', price(2, 10)]]) });
  assert.equal(missing.find(row => row.sessionId === 'run-multi').listCost, null);
  const noCache = new Map([['anthropic/model-b', price(2, 10)], ['openai/model-a', price(4, 20)]]);
  assert.equal(phantomRecords(store, { prices: noCache }).find(row => row.sessionId === 'run-multi').listCost, null);
  assert.equal(phantomRecords(store, { prices: full }).find(row => row.sessionId === 'run-empty').listCost, null);
});

test('phantomRecords tarifa el tramo por petición, no por el total del run', t => {
  const { store } = fixture(t);
  const tier = price(1, 5, { cacheReadPerMTok: 0.1, above: { promptTokens: 1000, inputPerMTok: 5, outputPerMTok: 25, cacheReadPerMTok: 0.5 } });
  const run = store.run('run-failed');
  run.usage.reports = [
    { provider: 'anthropic', model: 'model-b', tokens: { input: 600, cache: { read: 400 }, output: 10 }, cost: 0 }, // 1000: base
    { provider: 'anthropic', model: 'model-b', tokens: { input: 600, cache: { read: 401 }, output: 10 }, cost: 0 }, // 1001: alta
    { provider: 'anthropic', model: 'model-b', tokens: { input: 100, output: 10 }, cost: 0 },
  ];
  store.saveRun(run);
  const prices = new Map([['anthropic/model-b', tier]]);
  const row = phantomRecords(store, { prices }).find(item => item.sessionId === 'run-failed');
  const expected = (600 * 1 + 400 * 0.1 + 10 * 5) + (600 * 5 + 401 * 0.5 + 10 * 25) + (100 * 1 + 10 * 5);
  assert.ok(Math.abs(row.listCost - expected / 1e6) < 1e-12);
  // Tarifar el total del run daría otro valor (todo en el tramo alto).
  const aggregate = (1300 * 5 + 801 * 0.5 + 30 * 25) / 1e6;
  assert.notEqual(Math.round(row.listCost * 1e9), Math.round(aggregate * 1e9));
  // Sin precio de caché en el tramo alto, la petición con caché por encima del umbral da null.
  const noCache = new Map([['anthropic/model-b', price(1, 5, { cacheReadPerMTok: 0.1, above: { promptTokens: 1000, inputPerMTok: 5, outputPerMTok: 25 } })]]);
  assert.equal(phantomRecords(store, { prices: noCache }).find(item => item.sessionId === 'run-failed').listCost, null);
});

test('phantomRecords cobra razonamiento a tarifa de salida, también si es lo único del report', t => {
  const { store } = fixture(t);
  const run = store.run('run-failed');
  run.usage.reports = [
    { provider: 'anthropic', model: 'model-b', tokens: { input: 10, output: 5, reasoning: 20 }, cost: 0 },
    { provider: 'anthropic', model: 'model-b', tokens: { reasoning: 100 }, cost: 0 },
  ];
  store.saveRun(run);
  const row = phantomRecords(store, { prices: new Map([['anthropic/model-b', price(2, 10)]]) }).find(item => item.sessionId === 'run-failed');
  assert.ok(Math.abs(row.listCost - (10 * 2 + 25 * 10 + 100 * 10) / 1e6) < 1e-12);
  run.usage.reports = [{ provider: 'anthropic', model: 'model-b', tokens: { reasoning: 100 }, cost: 0 }];
  store.saveRun(run);
  const only = phantomRecords(store, { prices: new Map([['anthropic/model-b', price(2, 10)]]) }).find(item => item.sessionId === 'run-failed');
  assert.ok(Math.abs(only.listCost - 1000 / 1e6) < 1e-12);
});

test('phantomRecords expone lane, finalModel y escalated; los runs antiguos quedan sin escalado y con modelo final = pedido', t => {
  const { store } = fixture(t);
  const task = store.task('task-synthetic');
  task.contract.lane = 'direct';
  store.db.prepare('UPDATE tasks SET document=? WHERE id=?').run(JSON.stringify(task), task.id);
  const run = store.run('run-failed');
  Object.assign(run, { requestedModel: 'claude-code/haiku', finalModel: 'claude-code/sonnet', escalations: 1 });
  store.saveRun(run);
  const old = store.run('run-completed');
  old.requestedModel = 'claude-code/haiku';
  store.saveRun(old);
  const records = phantomRecords(store);
  const failed = records.find(row => row.sessionId === 'run-failed');
  assert.deepEqual([failed.lane, failed.finalModel, failed.escalated], ['direct', 'claude-code/sonnet', true]);
  const legacy = records.find(row => row.sessionId === 'run-completed');
  assert.deepEqual([legacy.lane, legacy.finalModel, legacy.escalated], ['direct', 'claude-code/haiku', false]);
  const bare = records.find(row => row.sessionId === 'run-empty');
  assert.deepEqual([bare.finalModel, bare.escalated], [null, false]);
  assert.deepEqual([record().lane, record().finalModel, record().escalated], [null, null, null]);
  assert.throws(() => record({ escalated: 'yes' }), Error);
});

test('aggregate agrupa por lane, finalModel y escalated (sí/no, null sin dato)', () => {
  const rows = [
    record({ sessionId: 'a', source: 'phantom', lane: 'direct', finalModel: 'claude-code/sonnet', escalated: true }),
    record({ sessionId: 'b', source: 'phantom', lane: 'direct', finalModel: 'claude-code/haiku', escalated: false }),
    record({ sessionId: 'c', source: 'phantom', lane: 'inspect', finalModel: 'claude-code/haiku', escalated: false }),
    record({ sessionId: 'd' }),
  ];
  const keys = by => aggregate(rows, { by }).map(row => [row.key, row.records]);
  assert.deepEqual(keys('lane'), [[null, 1], ['direct', 2], ['inspect', 1]]);
  assert.deepEqual(keys('finalModel'), [[null, 1], ['claude-code/haiku', 2], ['claude-code/sonnet', 1]]);
  assert.deepEqual(keys('escalated'), [[null, 1], ['no', 2], ['sí', 1]]);
});

test('aggregate suma listCost solo si hay tabla y da null si algún miembro no tiene costo', () => {
  const rows = [record({ sessionId: 'a', listCost: 0.5 }), record({ sessionId: 'b', listCost: 0.25 }), record({ sessionId: 'c', source: 'claude', listCost: null })];
  assert.equal(aggregate(rows.slice(0, 2), { by: 'source' })[0].listCost, 0.75);
  const mixed = aggregate(rows, { by: 'day' })[0];
  assert.equal(mixed.listCost, null);
  assert.ok(Object.hasOwn(mixed, 'listCost'));
  assert.ok(aggregate([record()], { by: 'day' }).every(row => !Object.hasOwn(row, 'listCost')));
});

test('loadPriceTable lee el JSON crudo, tolera modelos sin precio y distingue archivo opcional ausente', async t => {
  const directory = mkdtempSync(path.join(tmpdir(), 'phantom-prices-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'phantom.models.json');
  writeFileSync(file, JSON.stringify({ version: 1, models: { a: { id: 'claude-code/a', tier: 1 }, b: { id: 'claude-code/b', tier: 2, price: { inputPerMTok: 1, outputPerMTok: 2 } } } }));
  const table = await loadPriceTable(file);
  assert.deepEqual([...table.keys()], ['claude-code/b']);
  assert.equal(await loadPriceTable(path.join(directory, 'absent.json'), { optional: true }), null);
  await assert.rejects(loadPriceTable(path.join(directory, 'absent.json')), /models_invalid/);
  writeFileSync(file, '{');
  await assert.rejects(loadPriceTable(file), /JSON ilegible/);
});
