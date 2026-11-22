import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { check, evaluateCheckGrowth, evaluateCheckBaseline } from '../src/checks.mjs';
import { contract } from '../src/contract.mjs';

test('un comando Node que filtra todas sus pruebas no acredita aceptación', async t => {
  const { root } = await fixture(t);
  await writeFile(path.join(root, 'proof.test.mjs'), "import test from 'node:test';\ntest('must-run', () => {});\n");
  const result = await check(root, {
    name: 'Pruebas filtradas', cwd: '.', timeoutMs: 5000,
    argv: [process.execPath, '--test', '--test-reporter=tap', '--test-name-pattern=does-not-match', 'proof.test.mjs'],
  });
  assert.equal(result.passed, false, 'exit 0 con cero pruebas ejecutadas no debe cerrar una tarea');
  assert.equal(result.error, 'insufficient_passing_tests');
  assert.equal(result.tests.counts.passed, 0);
});

test('el runner distingue pruebas pasadas, omitidas, fallidas y el mínimo esperado', async t => {
  const { root } = await fixture(t);
  await writeFile(path.join(root, 'proof.test.mjs'), "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('one', () => assert.equal(2+2,4));\ntest.skip('later', () => {});\n");
  const spec = { name: 'Pruebas reales', cwd: '.', timeoutMs: 5000, argv: [process.execPath, '--test', 'proof.test.mjs'] };
  const passed = await check(root, spec);
  assert.equal(passed.passed, true); assert.equal(passed.tests.counts.passed, 1); assert.equal(passed.tests.counts.skipped, 1);
  const insufficient = await check(root, { ...spec, minPassedTests: 2 });
  assert.equal(insufficient.passed, false); assert.equal(insufficient.error, 'insufficient_passing_tests');
  await writeFile(path.join(root, 'proof.test.mjs'), "import test from 'node:test';\ntest('fail', () => { throw new Error('broken contract'); });\n");
  const failed = await check(root, spec);
  assert.equal(failed.passed, false); assert.equal(failed.tests.counts.failed, 1); assert.match(failed.stdout, /broken contract/);
});

test('varios archivos suman pruebas reales sin contar wrappers de archivos vacíos', async t => {
  const { root } = await fixture(t);
  await writeFile(path.join(root, 'empty.test.mjs'), "import test from 'node:test';\ntest('filtered', () => {});\n");
  await writeFile(path.join(root, 'active.test.mjs'), "import test from 'node:test';\ntest('active', () => {});\n");
  const result = await check(root, { name: 'Mixed', cwd: '.', timeoutMs: 5000, argv: [process.execPath, '--test', '--test-reporter=spec', '--test-name-pattern=active', 'empty.test.mjs', 'active.test.mjs'] });
  assert.equal(result.passed, true); assert.equal(result.tests.counts.passed, 1);
  assert.equal(result.tests.files.length, 2);
});

test('minNewPassedTests admite base 3, rechaza final 4 con mínimo 2 y acepta final 5', async t => {
  const { root, spec } = await fixture(t);
  const item = contract({ ...spec, checks: [{ name: 'growth', argv: [process.execPath, '--test', 'growth.test.mjs'], minNewPassedTests: 2, timeoutMs: 5000 }] }).checks[0];
  const suite = async count => writeFile(path.join(root, 'growth.test.mjs'), `import test from 'node:test';\n${Array.from({ length: count }, (_, i) => `test('case-${i}', () => {});`).join('\n')}\n`);
  await suite(3);
  const baseline = [await check(root, item)];
  assert.equal(baseline[0].passed, true);
  assert.equal(baseline[0].tests.counts.passed, 3);
  await suite(4);
  const failed = evaluateCheckGrowth(await check(root, item), item, baseline);
  assert.equal(failed.passed, false);
  assert.equal(failed.error, 'insufficient_new_tests');
  assert.equal(failed.tests.passed, false);
  assert.equal(failed.tests.baselinePassedTests, 3);
  assert.equal(failed.tests.minNewPassedTests, 2);
  await suite(5);
  const passed = evaluateCheckGrowth(await check(root, item), item, baseline);
  assert.equal(passed.passed, true);
  assert.equal(passed.error, null);
  assert.equal(passed.tests.baselinePassedTests, 3);
  const unrelated = baseline.map(result => ({ ...result, name: 'other-check' }));
  assert.equal(evaluateCheckGrowth(passed, item, unrelated).error, 'insufficient_new_tests');
  assert.equal(evaluateCheckGrowth(passed, { ...item, argv: [...item.argv, '--test-only'] }, baseline).passed, false);
  assert.equal(evaluateCheckGrowth(passed, { ...item, cwd: 'other' }, baseline).passed, false);
});

test('el contrato valida minNewPassedTests positivo y solo para node --test directo', async t => {
  const { spec } = await fixture(t);
  const make = (value, argv = ['node', '--test', 'test.mjs']) => contract({ ...spec, checks: [{ name: 'growth', argv, minNewPassedTests: value }] });
  for (const value of [0, -1, 1.5, '2', null, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => make(value), /minNewPassedTests/);
  for (const argv of [['npm', 'test'], ['node', 'test.mjs'], ['npm', 'run', 'test:unit']]) assert.throws(() => make(2, argv), /node --test directamente/);
  assert.equal(make(2).checks[0].minNewPassedTests, 2);
  assert.equal(make(2).checks[0].minPassedTests, 1);
  assert.equal(make(undefined).checks[0].minNewPassedTests, undefined);
});

test('reporters y destinos declarados no desvían ni sustituyen la evidencia controlada', async t => {
  const { root, home } = await fixture(t);
  await writeFile(path.join(root, 'proof.test.mjs'), "import test from 'node:test';\ntest('one', () => {});\n");
  const destination = path.join(home, 'diverted.txt');
  const argv = [process.execPath, '--test', '--test-reporter', 'tap', '--test-reporter-destination', destination,
    '--test-reporter=spec', '--test-reporter-destination=stdout', 'proof.test.mjs'];
  const before = [...argv];
  const result = await check(root, { name: 'reporters', cwd: '.', timeoutMs: 5000, argv, minPassedTests: 1 });
  assert.equal(result.passed, true); assert.equal(result.tests.counts.passed, 1);
  assert.deepEqual(result.argv, before); assert.deepEqual(argv, before);
  assert.equal(result.executedArgv.filter(arg => arg.startsWith('--test-reporter=')).length, 1);
  await assert.rejects(access(destination), { code: 'ENOENT' });
});

test('baseline TDD explícito preserva el error y exige crecimiento final; no admite evidencia inválida ni fallos de entorno', () => {
  const spec = { name: 'new-tests', kind: 'acceptance', cwd: '.', argv: ['node', '--test', 'new.test.mjs'], minNewPassedTests: 2 };
  const raw = { name: spec.name, cwd: spec.cwd, argv: spec.argv, passed: false, error: 'missing_test_report' };
  const baseline = evaluateCheckBaseline(raw, spec);
  assert.equal(baseline.tddBaseline, true); assert.equal(baseline.baselinePassedTests, 0);
  assert.equal(baseline.passed, false); assert.equal(baseline.error, raw.error);
  for (const error of ['invalid_test_report', 'timeout', 'spawn ENOENT']) {
    assert.equal(evaluateCheckBaseline({ ...raw, error }, spec).tddBaseline, undefined);
  }
  assert.equal(evaluateCheckBaseline(raw, { ...spec, kind: 'regression' }).tddBaseline, undefined);
  assert.equal(evaluateCheckBaseline(raw, { ...spec, minNewPassedTests: undefined }).tddBaseline, undefined);
  const final = count => ({ ...raw, passed: true, error: null, tests: { passed: true, counts: { passed: count } } });
  assert.equal(evaluateCheckGrowth(final(1), spec, [baseline]).passed, false);
  assert.equal(evaluateCheckGrowth(final(2), spec, [baseline]).passed, true);
});
