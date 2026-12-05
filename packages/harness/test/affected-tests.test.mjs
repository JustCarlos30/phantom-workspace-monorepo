import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { affectedTests } from '../src/affected-tests.mjs';
import { check, checkCacheKey, evaluateCheckBaseline, evaluateCheckGrowth } from '../src/checks.mjs';
import { contract } from '../src/contract.mjs';

const put = async (root, files) => {
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), text);
  }
};
const spec = (argv, extra = {}) => ({ name: 'a', cwd: '.', timeoutMs: 20000, argv: [process.execPath, '--test', ...argv], minPassedTests: 5, affected: true, affectedScope: ['src/a.mjs'], ...extra });
const body = name => `import test from 'node:test';\ntest('${name}', () => {});\n`;

async function project(t) {
  const { root } = await fixture(t);
  await put(root, {
    'src/a.mjs': 'export const a = 1;\n',
    'src/b.mjs': "export * from './a.mjs';\n",
    'src/c.mjs': "export const c = await import('./b.mjs');\n",
    'src/other.mjs': 'export const o = 1;\n',
    'test/direct.test.mjs': `import { a } from '../src/a.mjs';\n${body('direct')}`,
    'test/transitive.test.mjs': `import '../src/c.mjs';\n${body('transitive')}`,
    'test/unrelated.test.mjs': `import '../src/other.mjs';\n${body('unrelated')}`,
  });
  return root;
}

test('selecciona tests que importan el scope directa o transitivamente y excluye el resto', async t => {
  const root = await project(t);
  await put(root, { 'test/self.test.mjs': body('self') });
  const all = ['test/direct.test.mjs', 'test/transitive.test.mjs', 'test/unrelated.test.mjs', 'test/self.test.mjs'];
  assert.deepEqual(affectedTests(root, all, ['src/a.mjs', 'test/self.test.mjs']), ['test/direct.test.mjs', 'test/transitive.test.mjs', 'test/self.test.mjs']);
});

test('un scope no JS/TS no es analizable', async t => {
  const root = await project(t);
  assert.equal(affectedTests(root, ['test/direct.test.mjs'], ['src/a.mjs', 'README.md']), null);
});

test('affected corre solo los tests afectados y registra la reducción', async t => {
  const root = await project(t);
  const result = await check(root, spec(['test/*.test.mjs']));
  assert.equal(result.passed, true, result.stdout);
  assert.equal(result.affected.reduced, true);
  assert.deepEqual(result.affected.files, ['test/direct.test.mjs', 'test/transitive.test.mjs']);
  assert.equal(result.affected.total, 3);
  assert.equal(result.tests.counts.passed, 2);
});

test('un conjunto afectado vacío o un scope no analizable corren el argv completo', async t => {
  const root = await project(t);
  const empty = await check(root, spec(['test/*.test.mjs'], { affectedScope: ['src/nunca.mjs'], minPassedTests: 3 }));
  assert.equal(empty.affected.reduced, false);
  assert.equal(empty.tests.counts.passed, 3);
  const opaque = await check(root, spec(['test/*.test.mjs'], { affectedScope: ['src/a.mjs', 'README.md'], minPassedTests: 3 }));
  assert.equal(opaque.affected.reduced, false);
  assert.equal(opaque.tests.counts.passed, 3);
});

test('reducido no exige minPassedTests pero sí un test en verde y ninguno fallido', async t => {
  const root = await project(t);
  assert.equal((await check(root, spec(['test/*.test.mjs']))).passed, true);
  await put(root, { 'test/direct.test.mjs': "import '../src/a.mjs';\nimport test from 'node:test';\ntest('rojo', () => { throw new Error('x'); });\n" });
  const failed = await check(root, spec(['test/*.test.mjs']));
  assert.equal(failed.passed, false);
  assert.equal(failed.error, 'test_failures');
});

test('sin affected el check corre todo; el contrato lo activa por defecto en node --test y npm, y affected: false lo desactiva', async t => {
  const root = await project(t);
  const result = await check(root, spec(['test/*.test.mjs'], { affected: undefined, minPassedTests: 3 }));
  assert.equal(result.tests.counts.passed, 3);
  assert.equal(result.affected, undefined);
  const { spec: base } = await fixture(t);
  const make = checks => contract({ ...base, scope: ['src/a.mjs'], checks });
  assert.deepEqual(make([{ name: 'x', argv: ['node', '--test', 't.mjs'], affected: true }]).checks[0].affectedScope, ['src/a.mjs']);
  assert.equal(make([{ name: 'x', argv: ['npm', 'test'], affected: true }]).checks[0].affected, true);
  assert.throws(() => make([{ name: 'x', argv: ['npm', 'run', 'lint', '--', '--fix'], affected: true }]), /npm run SCRIPT/);
  assert.equal(make([{ name: 'x', argv: ['node', '--test', 't.mjs'] }]).checks[0].affected, true, 'por defecto');
  assert.deepEqual(make([{ name: 'x', argv: ['npm', 'test'] }]).checks[0].affectedScope, ['src/a.mjs']);
  assert.equal(make([{ name: 'x', argv: ['node', '--test', 't.mjs'], affected: false }]).checks[0].affected, undefined, 'opt-out');
  assert.equal(make([{ name: 'x', argv: ['node', 'check.mjs'] }]).checks[0].affected, undefined, 'no es un runner de tests');
});

const growthSpec = (extra = {}) => spec(['test/*.test.mjs'], { kind: 'acceptance', minNewPassedTests: 1, ...extra });
async function baseOf(root, s) {
  const result = evaluateCheckBaseline(await check(root, s), s);
  return { result, baseline: [{ name: s.name, cwd: s.cwd, argv: s.argv, ...result }] };
}

test('minNewPassedTests: un test afectado nuevo tras la base cuenta como nuevo sobre el mismo conjunto reducido', async t => {
  const root = await project(t);
  const s = growthSpec();
  const { result: base, baseline } = await baseOf(root, s);
  assert.equal(base.affected.reduced, true);
  assert.equal(base.tests.counts.passed, 2);
  await put(root, { 'test/nuevo.test.mjs': `import '../src/a.mjs';\n${body('nuevo')}` });
  const final = evaluateCheckGrowth(await check(root, s), s, baseline);
  assert.equal(final.affected.reduced, true);
  assert.equal(final.tests.counts.passed, 3);
  assert.equal(final.tests.baselinePassedTests, 2);
  assert.equal(final.passed, true, final.stdout);
});

test('minNewPassedTests: tests existentes o nuevos no afectados no inflan ni reducen el recuento', async t => {
  const root = await project(t);
  const s = growthSpec();
  const { baseline } = await baseOf(root, s);
  await put(root, { 'test/otro-no-afectado.test.mjs': `import '../src/other.mjs';\n${body('otro')}` });
  const final = evaluateCheckGrowth(await check(root, s), s, baseline);
  assert.equal(final.tests.counts.passed, 2);
  assert.equal(final.tests.baselinePassedTests, 2);
  assert.equal(final.passed, false);
  assert.equal(final.error, 'insufficient_new_tests');
  await put(root, { 'test/nuevo.test.mjs': `import '../src/a.mjs';\n${body('nuevo')}` });
  const again = evaluateCheckGrowth(await check(root, s), s, baseline);
  assert.equal(again.tests.counts.passed, 3);
  assert.equal(again.passed, true, again.stdout);
});

test('la clave de caché distingue la ejecución reducida de la completa', async t => {
  const { root } = await fixture(t);
  const snapshot = { entries: { 'a.txt': 'h' } };
  const full = spec(['t.mjs'], { affected: undefined, affectedScope: undefined });
  assert.notEqual(checkCacheKey(snapshot, full, root), checkCacheKey(snapshot, spec(['t.mjs']), root));
  assert.notEqual(checkCacheKey(snapshot, spec(['t.mjs']), root), checkCacheKey(snapshot, spec(['t.mjs'], { affectedScope: ['src/b.mjs'] }), root));
});

test('npm test con un node --test simple se reduce al scope; con hooks o shell corre tal cual', async t => {
  const { nodeTestScript } = await import('../src/test-report.mjs');
  const root = await project(t), npm = (extra = {}) => ({ name: 'npm', cwd: '.', timeoutMs: 30000, argv: ['npm', 'test'], affected: true, affectedScope: ['src/a.mjs'], ...extra });
  await put(root, { 'package.json': JSON.stringify({ scripts: { test: "node --test 'test/*.test.mjs'", unit: 'node --test test/direct.test.mjs' } }) });
  assert.deepEqual(nodeTestScript(root, ['npm', 'test']), ['node', '--test', 'test/*.test.mjs']);
  assert.deepEqual(nodeTestScript(root, ['npm', 'run', 'unit']), ['node', '--test', 'test/direct.test.mjs']);
  const reduced = await check(root, npm());
  assert.equal(reduced.passed, true, reduced.stderr);
  assert.deepEqual(reduced.affected, { reduced: true, files: ['test/direct.test.mjs', 'test/transitive.test.mjs'], total: 3, script: 'npm test' });
  assert.equal(reduced.tests.counts.passed, 2, 'con evidencia de node --test');
  for (const scripts of [{ test: 'node --test test/*.test.mjs', pretest: 'echo hola' }, { test: 'node --test test/*.test.mjs && echo fin' },
    { test: 'vitest run' }, { test: 'node --test "test/a b.mjs"' }]) {
    await put(root, { 'package.json': JSON.stringify({ scripts }) });
    assert.equal(nodeTestScript(root, ['npm', 'test']), null, JSON.stringify(scripts));
  }
  await put(root, { 'package.json': JSON.stringify({ scripts: { test: 'node --test test/*.test.mjs && echo fin' } }) });
  const full = await check(root, npm());
  assert.equal(full.passed, true, full.stderr); assert.equal(full.affected, undefined); assert.equal(full.tests, null);
  assert.equal(nodeTestScript(root, ['npm', 'test', '--', '-x']), null);
  assert.equal(nodeTestScript(path.join(root, 'nada'), ['npm', 'test']), null);
});
