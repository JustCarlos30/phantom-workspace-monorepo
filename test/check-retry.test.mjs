import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { check, checkFailureReason, verifyCheck } from '../src/checks.mjs';

// Cada ejecución incrementa un contador; el script se comporta distinto en el primer intento.
const counter = "import { readFileSync, writeFileSync } from 'node:fs';\nconst file = new URL('./count.txt', import.meta.url);\nlet n = 0; try { n = Number(readFileSync(file, 'utf8')); } catch {}\nwriteFileSync(file, String(n + 1));\n";

test('un tope de tiempo se distingue y pasa al reintentar con el doble', async t => {
  const { root } = await fixture(t);
  await writeFile(path.join(root, 'slow.mjs'), `${counter}if (n === 0) await new Promise(r => setTimeout(r, 5000));\n`);
  const spec = { name: 'lento', cwd: '.', timeoutMs: 1000, argv: [process.execPath, 'slow.mjs'] };
  const first = await check(root, spec);
  assert.equal(first.outcome, 'timeout');
  await writeFile(path.join(root, 'count.txt'), '0');
  const seen = [];
  const result = await verifyCheck(spec, { root, run: s => { seen.push(s.timeoutMs); return check(root, s); } });
  assert.deepEqual(seen, [1000, 2000]);
  assert.equal(result.passed, true); assert.equal(result.outcome, 'passed'); assert.equal(result.timedOut, true);
  assert.equal(result.retries[0].outcome, 'timeout'); assert.equal(result.retries[0].timeoutMs, 1000);
  const failing = { ...result, passed: false, outcome: 'timeout', error: 'timeout' };
  assert.match(checkFailureReason([failing]), /tope de tiempo de 1000 ms.*doble \(2000 ms\)/);
});

test('una prueba inestable se repite solo en su archivo y queda en flaky', async t => {
  const { root } = await fixture(t);
  await writeFile(path.join(root, 'flaky.test.mjs'), `${counter}import test from 'node:test';\ntest('inestable', () => { if (n === 0) throw new Error('flaky'); });\n`);
  await writeFile(path.join(root, 'stable.test.mjs'), "import test from 'node:test';\ntest('a', () => {});\ntest('b', () => {});\n");
  const spec = { name: 'suite', cwd: '.', timeoutMs: 20000, minPassedTests: 3, argv: [process.execPath, '--test', 'flaky.test.mjs', 'stable.test.mjs'] };
  const argvs = [];
  const result = await verifyCheck(spec, { root, run: s => { argvs.push(s.argv); return check(root, s); } });
  assert.deepEqual(argvs[1], [process.execPath, '--test', 'flaky.test.mjs']);
  assert.equal(result.passed, true); assert.deepEqual(result.flaky, ['flaky.test.mjs']);
  assert.equal(result.tests.counts.passed, 3); assert.equal(result.tests.counts.failed, 0);
  assert.equal(result.retries[0].outcome, 'failed');
});

const failing = { name: 'regresión', passed: false, outcome: 'failed', error: 'test_failures', exitCode: 1, durationMs: 5 };
const spec = { name: 'regresión', cwd: '.', timeoutMs: 1000, argv: ['npm', 'test'] };

test('una falla real que falla dos veces y pasa en la base bloquea', async () => {
  let runs = 0;
  const result = await verifyCheck(spec, { run: async () => { runs++; return { ...failing }; }, runBase: async () => ({ passed: true, outcome: 'passed' }) });
  assert.equal(runs, 2);
  assert.equal(result.passed, false); assert.equal(result.failsInBase, false);
  assert.deepEqual(result.base, { passed: true, outcome: 'passed' });
  assert.match(checkFailureReason([result]), /pruebas que fallan también al repetir; en la base sin las entregas pasa/);
});

test('una falla que también está en la base lo indica en la razón', async () => {
  const result = await verifyCheck(spec, { run: async () => ({ ...failing }), runBase: async () => ({ ...failing }) });
  assert.equal(result.passed, false); assert.equal(result.failsInBase, true);
  assert.deepEqual(result.base, { passed: false, outcome: 'failed' });
  assert.match(checkFailureReason([result]), /el fallo ya estaba en la base/);
});

test('los errores deterministas no se reintentan', async () => {
  let runs = 0;
  const result = await verifyCheck(spec, { run: async () => { runs++; return { ...failing, error: 'missing_test_report' }; } });
  assert.equal(runs, 1); assert.equal(result.retries, undefined);
});
