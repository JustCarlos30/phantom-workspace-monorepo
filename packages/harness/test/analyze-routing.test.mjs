import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { Store } from '../src/store.mjs';
import { priceTable } from '../src/pricing.mjs';
import { wilson, taskView, summarizeRouting, collectEntries, formatReport } from '../scripts/analyze-routing.mjs';

const script = fileURLToPath(new URL('../scripts/analyze-routing.mjs', import.meta.url));
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
const tokens = (input, output = 0) => ({ input, output, cacheRead: 0, cacheWrite: 0, reasoning: 0 });
// Run con el esquema de ruteo; cada override pisa el valor base.
const run = (overrides = {}) => ({
  requestedModel: 'claude-code/haiku', finalModel: 'claude-code/haiku', rung: 0, repairs: 0, escalations: 0, models: [{ round: 0 }],
  tokens: tokens(1000, 100), listCost: 0.01, durationMs: 1000, ...overrides,
});
const entry = (taskId, status, runs, extra = {}) => ({ taskId, lane: 'direct', status, contractModel: 'claude-code/haiku', runs, ...extra });
const find = (report, initial, final) => report.groups.find(row => row.initialModel === initial && row.finalModel === final);

test('wilson coincide con valores conocidos', () => {
  const cases = [[5, 5, 0.5655, 1], [1, 1, 0.2065, 1], [0, 1, 0, 0.7935], [8, 10, 0.4902, 0.9433], [50, 100, 0.4038, 0.5962]];
  for (const [k, n, low, high] of cases) {
    const interval = wilson(k, n);
    assert.ok(Math.abs(interval.low - low) < 5e-4 && Math.abs(interval.high - high) < 5e-4, `${k}/${n}: ${JSON.stringify(interval)}`);
  }
  assert.equal(wilson(0, 0), null);
  assert.equal(wilson(3, 2), null);
});

test('tarea aceptada sin escalar: costo por aceptada = costo total / aceptadas', () => {
  const report = summarizeRouting([entry('t1', 'completed', [run()]), entry('t2', 'completed', [run({ listCost: 0.03 })])]);
  const row = find(report, 'claude-code/haiku', 'claude-code/haiku');
  assert.deepEqual([row.tasks, row.accepted, row.acceptanceRate, row.escalatedTasks, row.legacyTasks], [2, 2, 1, 0, 0]);
  near(row.listCost, 0.04);
  near(row.costPerAccepted, 0.02);
  assert.deepEqual(row.tokens, { input: 2000, output: 200, cacheRead: 0, cacheWrite: 0, reasoning: 0 });
  assert.equal(row.meanWallMs, 1000);
  assert.equal(row.meanRepairs, 0);
});

test('aceptada tras escalar: agrupa por modelo final y cuenta el peldaño final', () => {
  const escalated = entry('t1', 'completed', [run({ finalModel: 'claude-code/sonnet', rung: 1, escalations: 1, repairs: 0, listCost: 0.05, durationMs: 3000, tokens: tokens(5000, 500) })]);
  const report = summarizeRouting([escalated, entry('t2', 'completed', [run()])]);
  const row = find(report, 'claude-code/haiku', 'claude-code/sonnet');
  assert.deepEqual([row.tasks, row.accepted, row.escalatedTasks, row.escalatedByRung], [1, 1, 1, { 1: 1 }]);
  near(row.costPerAccepted, 0.05);
  assert.equal(find(report, 'claude-code/haiku', 'claude-code/haiku').tasks, 1);
});

test('bloqueada tras escalar: su costo cuenta en el grupo pero no hay aceptadas (costo por aceptada null)', () => {
  const blocked = entry('t1', 'blocked', [run({ finalModel: 'claude-code/sonnet', rung: 1, escalations: 1, repairs: 1, listCost: 0.08 })], { judgeRejections: 1 });
  const row = find(summarizeRouting([blocked]), 'claude-code/haiku', 'claude-code/sonnet');
  assert.deepEqual([row.accepted, row.acceptanceRate, row.escalatedTasks, row.judgeRejections, row.meanRepairs], [0, 0, 1, 1, 1]);
  near(row.listCost, 0.08);
  assert.equal(row.costPerAccepted, null);
  assert.ok(Math.abs(row.acceptanceWilson95.high - 0.7935) < 5e-4);
});

test('escalado denegado por presupuesto: motivo contado y sin escalado', () => {
  const denied = entry('t1', 'blocked', [run({ repairs: 1 })], { denied: ['budget'] });
  const other = entry('t2', 'completed', [run()], { denied: ['no_rung', 'no_rung'] });
  const row = find(summarizeRouting([denied, other]), 'claude-code/haiku', 'claude-code/haiku');
  assert.deepEqual(row.deniedByReason, { budget: 1, no_rung: 2 });
  assert.equal(row.escalatedTasks, 0);
  assert.equal(row.meanRepairs, 0.5);
});

test('el costo incluye todos los intentos de la tarea, también los fallidos', () => {
  const two = entry('t1', 'completed', [run({ listCost: 0.02 }), run({ listCost: 0.03 })]);
  const row = find(summarizeRouting([two]), 'claude-code/haiku', 'claude-code/haiku');
  near(row.listCost, 0.05);
  near(row.costPerAccepted, 0.05);
  assert.equal(row.meanWallMs, 2000);
  assert.equal(row.meanRepairs, 0);
});

test('precio faltante: costo y costo por aceptada son null, nunca una suma parcial', () => {
  const report = summarizeRouting([entry('t1', 'completed', [run()]), entry('t2', 'completed', [run({ listCost: null })])]);
  const row = find(report, 'claude-code/haiku', 'claude-code/haiku');
  assert.deepEqual([row.listCost, row.costPerAccepted, row.unpricedTasks], [null, null, 1]);
  assert.equal(row.accepted, 2);
  assert.match(formatReport(report), /1 tareas sin precio completo/);
  // Un run sin tokens no necesita precio.
  const empty = taskView(entry('t3', 'cancelled', [run({ tokens: tokens(0), listCost: null })]));
  assert.equal(empty.listCost, 0);
});

test('runs anteriores al ruteo: sin escalado, modelo final = pedido y cuenta de antiguos', () => {
  const legacy = { requestedModel: 'claude-code/haiku', tokens: tokens(100), listCost: 0.001, durationMs: null };
  const report = summarizeRouting([entry('old', 'completed', [legacy]), entry('new', 'completed', [run()]), entry('empty', 'cancelled', [])]);
  const row = find(report, 'claude-code/haiku', 'claude-code/haiku');
  assert.deepEqual([row.tasks, row.legacyTasks, row.escalatedTasks, row.tasksWithRepairData, row.tasksWithWallTime], [2, 1, 0, 1, 1]);
  assert.deepEqual(report.totals, { tasks: 2, legacyTasks: 1, tasksWithoutRuns: 1 });
  assert.equal(taskView(entry('x', 'completed', [{ requestedModel: 'claude-code/opus' }])).final, 'claude-code/opus');
  assert.equal(taskView(entry('y', 'completed', [{}])).initial, 'claude-code/haiku');
});

function fixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'phantom-routing-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const workspace = path.join(directory, 'workspace'), data = path.join(directory, 'data');
  const store = new Store(path.join(data, 'phantom.sqlite'));
  try {
    const add = (id, status, doc, events = []) => {
      const task = { id: `task-${id}`, status, latestRun: `run-${id}`, project: { id: 'p' }, contract: { lane: 'direct', model: 'claude-code/haiku', workspace } };
      store.db.prepare('INSERT INTO tasks VALUES (?,?)').run(task.id, JSON.stringify(task));
      const report = { provider: 'claude-code', model: 'claude-haiku-5-5', tokens: { input: 1000000, output: 1000000 }, cost: null };
      const body = { id: `run-${id}`, status, startedAt: '2026-12-08T10:00:00.000Z', workspace, timings: { totalMs: 2000 }, usage: { reports: [report] },
        requestedModel: 'claude-code/haiku', ...doc };
      store.db.prepare('INSERT INTO runs VALUES (?,?,?)').run(body.id, task.id, JSON.stringify(body));
      for (const [type, data] of events) store.event(task.id, body.id, type, data);
    };
    add('a', 'completed', { finalModel: 'claude-code/haiku', models: [{}], repairs: 0, escalations: 0, rung: 0 });
    add('b', 'blocked', { finalModel: 'claude-code/haiku', models: [{}], repairs: 1, escalations: 0, rung: 0 }, [['model.escalation_denied', { reason: 'budget' }], ['judge.verdict', { passed: false }]]);
    add('c', 'completed', {});
  } finally { store.close(); }
  const models = path.join(directory, 'models.json');
  writeFileSync(models, JSON.stringify({ version: 1, models: {}, prices: { 'claude-code/claude-haiku-5-5': { inputPerMTok: 1, outputPerMTok: 5 } } }));
  return { data, models, workspace };
}

test('collectEntries y la CLI leen el almacén en solo lectura y tarifan con la tabla', t => {
  const { data, models, workspace } = fixture(t);
  const store = new Store(path.join(data, 'phantom.sqlite'), { readOnly: true });
  try {
    const entries = collectEntries(store, { prices: priceTable({ prices: { 'claude-code/claude-haiku-5-5': { inputPerMTok: 1, outputPerMTok: 5 } } }) });
    assert.equal(entries.length, 3);
    assert.deepEqual(entries.find(item => item.taskId === 'task-b').denied, ['budget']);
    assert.equal(entries.find(item => item.taskId === 'task-b').judgeRejections, 1);
    assert.equal(collectEntries(store, { since: '2026-12-09' }).length, 0);
    assert.equal(collectEntries(store, { workspace: path.join(workspace, 'otro') }).length, 0);
  } finally { store.close(); }
  const result = spawnSync(process.execPath, [script, '--data', data, '--models', models, '--json'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  const [row] = report.groups;
  assert.equal(report.groups.length, 1);
  assert.deepEqual([row.tasks, row.accepted, row.legacyTasks, row.deniedByReason, row.judgeRejections], [3, 2, 1, { budget: 1 }, 1]);
  near(row.listCost, 18);
  near(row.costPerAccepted, 9);
  assert.equal(row.meanWallMs, 2000);
  const text = spawnSync(process.execPath, [script, '--data', data, '--workspace', workspace], { encoding: 'utf8' });
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /por tarea aceptada n\/d/);
  assert.equal(spawnSync(process.execPath, [script, '--data', data, '--since', 'ayer'], { encoding: 'utf8' }).status, 1);
});
