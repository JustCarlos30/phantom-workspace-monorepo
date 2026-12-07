import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { Store } from '../src/store.mjs';
import { projectIdentity } from '../src/workspace.mjs';
import { MEASURED_TIMEOUT_CEILING_MS, check, checkFailureReason, checkTiming, checkTimingKey, measuredCheck, measuredTimeout, verifyCheck } from '../src/checks.mjs';

const spec = { name: 'suite', cwd: '.', timeoutMs: 1000, argv: ['npm', 'test'] };
const passed = durationMs => ({ name: 'suite', passed: true, outcome: 'passed', error: null, exitCode: 0, durationMs });

test('con menos de 5 muestras rige el tope configurado', () => {
  assert.deepEqual(measuredTimeout(1000, [5000, 6000, 7000, 8000]), { configuredMs: 1000, effectiveMs: 1000, source: 'configured', samples: 4, p95Ms: null });
});

test('con 5 o más muestras el tope es el p95 por 1,5', () => {
  const durations = [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 11000, 12000, 13000, 14000, 15000, 16000, 17000, 18000, 19000, 20000];
  assert.deepEqual(measuredTimeout(1000, durations), { configuredMs: 1000, effectiveMs: 28500, source: 'measured', samples: 20, p95Ms: 19000 });
  assert.equal(measuredTimeout(1000, [801, 700, 600, 500, 400]).effectiveMs, 1202);
});

test('nunca baja del tope configurado', () => {
  const timeout = measuredTimeout(30000, [100, 120, 110, 130, 90]);
  assert.equal(timeout.effectiveMs, 30000); assert.equal(timeout.source, 'configured'); assert.equal(timeout.p95Ms, 130);
});

test('un historial patológico queda acotado por el techo', () => {
  const timeout = measuredTimeout(1000, Array(6).fill(10 * 60 * 60 * 1000));
  assert.equal(timeout.effectiveMs, MEASURED_TIMEOUT_CEILING_MS); assert.equal(timeout.source, 'measured');
  // El techo no recorta un tope configurado mayor.
  assert.equal(measuredTimeout(MEASURED_TIMEOUT_CEILING_MS + 1, Array(6).fill(10 * 60 * 60 * 1000)).effectiveMs, MEASURED_TIMEOUT_CEILING_MS + 1);
});

test('la identidad del check combina nombre, argv y cwd', () => {
  assert.equal(checkTimingKey(spec), checkTimingKey({ ...spec, timeoutMs: 5 }));
  assert.notEqual(checkTimingKey(spec), checkTimingKey({ ...spec, argv: ['npm', 'run', 'test'] }));
  assert.notEqual(checkTimingKey(spec), checkTimingKey({ ...spec, cwd: 'app' }));
  assert.notEqual(checkTimingKey(spec), checkTimingKey({ ...spec, name: 'otra' }));
});

test('solo cuentan las corridas aprobadas y la ventana queda acotada', async t => {
  const { store, root } = await fixture(t);
  const project = projectIdentity(root).id, key = checkTimingKey(spec);
  for (let i = 0; i < 4; i++) store.recordCheckDuration(project, key, { durationMs: 2000, passed: true, outcome: 'passed' });
  for (let i = 0; i < 3; i++) store.recordCheckDuration(project, key, { durationMs: 99000, passed: false, outcome: 'timeout' });
  assert.deepEqual(store.checkDurations(project, key), [2000, 2000, 2000, 2000]);
  assert.equal(checkTiming(store, root).plan(spec).source, 'configured');
  for (let i = 0; i < 30; i++) store.recordCheckDuration(project, key, { durationMs: 100 + i, passed: true, outcome: 'passed' });
  const durations = store.checkDurations(project, key);
  assert.equal(durations.length, 20); assert.equal(durations[0], 129); assert.equal(durations.at(-1), 110);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM check_durations').get().n, 20);
  assert.deepEqual(store.checkDurations('otro-proyecto', key), []);
});

test('las duraciones persisten al reabrir el store y migran un estado v1', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-timeout-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const file = path.join(home, 'phantom.sqlite');
  const legacy = new DatabaseSync(file);
  legacy.exec(`CREATE TABLE tasks(id TEXT PRIMARY KEY, document TEXT NOT NULL); PRAGMA user_version=1;`); legacy.close();
  const readOnly = new Store(file, { readOnly: true });
  assert.deepEqual(readOnly.checkDurations('p', 'k'), []); readOnly.close();
  let store = new Store(file);
  assert.equal(store.db.prepare('PRAGMA user_version').get().user_version, 1, 'tabla aditiva: el esquema no cambia de versión');
  for (const ms of [100, 200, 300, 400, 500]) store.recordCheckDuration('p', 'k', { durationMs: ms, passed: true, outcome: 'passed' });
  store.close();
  store = new Store(file);
  try { assert.deepEqual(store.checkDurations('p', 'k'), [500, 400, 300, 200, 100]); } finally { store.close(); }
});

test('verifyCheck usa el tope medido, lo declara y dobla sobre él al reintentar', async t => {
  const { store, root } = await fixture(t);
  const timing = checkTiming(store, root);
  for (const ms of [1500, 1600, 1700, 1800, 2000]) timing.record(spec, passed(ms));
  const seen = [];
  const result = await verifyCheck(spec, { timing, run: async s => { seen.push(s.timeoutMs); return seen.length === 1 ? { name: 'suite', passed: false, outcome: 'timeout', error: 'timeout', durationMs: s.timeoutMs } : passed(4000); } });
  assert.deepEqual(seen, [3000, 6000]);
  assert.equal(result.passed, true); assert.equal(result.timedOut, true);
  assert.deepEqual(result.timeout, { configuredMs: 1000, effectiveMs: 3000, source: 'measured', samples: 5, p95Ms: 2000 });
  assert.equal(result.retries[0].timeoutMs, 3000);
  // El reintento completo aprobado alimenta el historial; el timeout no cuenta.
  assert.deepEqual(store.checkDurations(projectIdentity(root).id, checkTimingKey(spec)), [4000, 2000, 1800, 1700, 1600, 1500]);
  const reason = checkFailureReason([{ ...result, passed: false, outcome: 'timeout', error: 'timeout' }]);
  assert.match(reason, /tope de tiempo de 3000 ms \(tope medido: p95 de 2000 ms × 1,5 sobre 5 corridas aprobadas; configurado 1000 ms\) y se reintentó con el doble \(6000 ms\)/);
});

test('sin historial suficiente el resultado declara el tope configurado', async () => {
  const result = await verifyCheck(spec, { run: async () => passed(10) });
  assert.deepEqual(result.timeout, { configuredMs: 1000, effectiveMs: 1000, source: 'configured', samples: 0, p95Ms: null });
  assert.doesNotMatch(checkFailureReason([{ ...result, passed: false, outcome: 'timeout', error: 'timeout' }]), /medido/);
});

test('un check real registra su duración y aplica el tope medido', async t => {
  const { store, root } = await fixture(t);
  const item = { name: 'rápido', cwd: '.', timeoutMs: 1000, argv: [process.execPath, '-e', 'setTimeout(() => {}, 1500)'] };
  const timing = checkTiming(store, root), project = projectIdentity(root).id, key = checkTimingKey(item);
  const first = await measuredCheck(item, s => check(root, s), timing);
  assert.equal(first.outcome, 'timeout'); assert.equal(first.timeout.source, 'configured');
  for (let i = 0; i < 5; i++) store.recordCheckDuration(project, key, { durationMs: 1400, passed: true, outcome: 'passed' });
  const second = await measuredCheck(item, s => check(root, s), timing);
  assert.equal(second.passed, true); assert.equal(second.timeout.source, 'measured'); assert.equal(second.timeout.effectiveMs, 2100);
  assert.equal(store.checkDurations(project, key).length, 6);
});
