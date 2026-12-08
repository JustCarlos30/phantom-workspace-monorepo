import { existsSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, readFile, rm, lstat, realpath, readlink, symlink } from 'node:fs/promises';
import { check } from '../src/checks.mjs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { snapshot } from '../src/workspace.mjs';
import { assertSnapshot, captureFiles, createWorktree } from '../src/worktrees.mjs';

const git = (root, ...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, encoding: 'utf8' });

async function fixture(t) {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-worktree-deps-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const root = path.join(home, 'repo'), target = path.join(home, 'child');
  await mkdir(root);
  git(root, 'init', '--quiet');
  await writeFile(path.join(root, '.gitignore'), 'node_modules\n');
  git(root, 'add', '.');
  git(root, '-c', 'user.name=Phantom fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'Fixture base');
  return { home, root, target };
}

async function packageAt(modules) {
  const directory = path.join(modules, 'fixture-dependency');
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'package.json'), JSON.stringify({ name: 'fixture-dependency', main: 'index.cjs' }));
  await writeFile(path.join(directory, 'index.cjs'), 'module.exports = { value: 42 };\n');
}

async function create(f) {
  const base = await snapshot(f.root);
  await createWorktree(f.root, f.target, base, await captureFiles(f.root, base));
  return base;
}

test('el worktree enlaza node_modules y resuelve un paquete desde el destino', async t => {
  const f = await fixture(t), modules = path.join(f.root, 'node_modules');
  await packageAt(modules);
  await create(f);
  const destination = path.join(f.target, 'node_modules');
  assert.equal((await lstat(destination)).isSymbolicLink(), true);
  assert.equal(await readlink(destination), await realpath(modules));
  const require = createRequire(path.join(f.target, 'consumer.cjs'));
  assert.deepEqual(require('fixture-dependency'), { value: 42 });
});

test('el enlace ignorado conserva el snapshot verificado en ambos workspaces', async t => {
  const f = await fixture(t);
  await packageAt(path.join(f.root, 'node_modules'));
  const base = await create(f);
  assert.equal((await assertSnapshot(f.target, base)).hash, base.hash);
  assert.equal((await assertSnapshot(f.root, base)).hash, base.hash);
  assert.equal(git(f.target, 'status', '--porcelain'), '');
  assert.equal(git(f.target, 'check-ignore', 'node_modules').trim(), 'node_modules');
});

test('sin node_modules en el origen no se crea una entrada en el destino', async t => {
  const f = await fixture(t), base = await create(f);
  await assert.rejects(lstat(path.join(f.target, 'node_modules')), { code: 'ENOENT' });
  await assertSnapshot(f.target, base);
});

test('un origen enlazado fuera del repositorio usa directamente su realpath existente', async t => {
  const f = await fixture(t), modules = path.join(f.home, 'shared-deps');
  await packageAt(modules);
  await symlink(modules, path.join(f.home, 'deps-link'), 'dir');
  await symlink(path.join(f.home, 'deps-link'), path.join(f.root, 'node_modules'), 'dir');
  const base = await create(f);
  assert.equal(await readlink(path.join(f.target, 'node_modules')), await realpath(modules));
  const require = createRequire(path.join(f.target, 'consumer.cjs'));
  assert.deepEqual(require('fixture-dependency'), { value: 42 });
  await assertSnapshot(f.target, base);
});

const modulesWith = (dir, name) => { for (let d = dir; ; d = path.dirname(d)) { const m = path.join(d, 'node_modules'); if (existsSync(path.join(m, name, 'package.json'))) return m; if (path.dirname(d) === d) throw new Error(`node_modules con ${name} no encontrado desde ${dir}`); } };
const project = modulesWith(path.resolve(import.meta.dirname, '..'), 'jsonc-parser');
const probe = "import { parse } from 'jsonc-parser';\nconsole.log('jsonc-parser:' + JSON.stringify(parse('{\"valor\": /* comentario */ 42}')));\n";
const probeTest = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { parse } from 'jsonc-parser';\ntest('importa jsonc-parser', () => assert.deepEqual(parse('{\"a\": 1 /* c */}'), { a: 1 }));\n";
const checks = [{ name: 'Importación directa', kind: 'acceptance', argv: [process.execPath, 'dep-check.mjs'], cwd: '.', timeoutMs: 30000 },
  { name: 'Importación en test', kind: 'acceptance', argv: [process.execPath, '--test', 'dep.test.mjs'], cwd: '.', timeoutMs: 30000, minPassedTests: 1 }];
const withProbes = async f => { await writeFile(path.join(f.root, 'dep-check.mjs'), probe); await writeFile(path.join(f.root, 'dep.test.mjs'), probeTest); };
const observed = async f => ({ head: git(f.root, 'rev-parse', 'HEAD'), index: git(f.root, 'ls-files', '--stage'), manifest: await readFile(path.join(project, 'jsonc-parser', 'package.json'), 'utf8') });

test('los checks ejecutan la importación real de una dependencia instalada en el worktree y en el origen sin modificar snapshots', async t => {
  const f = await fixture(t); await symlink(project, path.join(f.root, 'node_modules'), 'dir'); await withProbes(f);
  const base = await snapshot(f.root), before = await observed(f), created = await create(f);
  assert.equal(created.hash, base.hash);
  for (const workspace of [f.target, f.root]) {
    for (const item of checks) {
      const result = await check(workspace, item);
      assert.equal(result.passed, true, `${workspace}: ${result.stderr}`);
      if (item.argv.includes('--test')) assert.equal(result.tests.counts.passed, 1);
      else assert.equal(result.stdout.trim(), 'jsonc-parser:{"valor":42}');
    }
  }
  assert.equal((await assertSnapshot(f.target, base)).hash, base.hash); assert.equal((await assertSnapshot(f.root, base)).hash, base.hash);
  assert.deepEqual(await observed(f), before);
  assert.equal(git(f.target, 'rev-parse', 'HEAD'), before.head);
  assert.equal(await readlink(path.join(f.target, 'node_modules')), await realpath(project));
});

test('sin dependencia resoluble el check falla con diagnóstico de entorno y nunca queda en verde', async t => {
  for (const mode of ['sin-node_modules', 'sin-paquete', 'cadena-rota']) await t.test(mode, async t => {
    const f = await fixture(t); await withProbes(f);
    if (mode === 'sin-paquete') await mkdir(path.join(f.root, 'node_modules'));
    if (mode === 'cadena-rota') await symlink(path.join(f.home, 'missing'), path.join(f.root, 'node_modules'), 'dir');
    const base = await snapshot(f.root); await create(f);
    for (const item of checks) {
      const result = await check(f.target, item);
      assert.equal(result.passed, false); assert.notEqual(result.exitCode, 0);
      assert.match(result.stderr + result.stdout, /ERR_MODULE_NOT_FOUND|Cannot find package 'jsonc-parser'/);
      if (item.argv.includes('--test')) { assert.equal(result.tests.passed, false); assert.ok(!(result.tests.counts?.passed > 0)); assert.ok(result.error); }
      else assert.equal(result.stdout, '');
    }
    assert.equal((await assertSnapshot(f.target, base)).hash, base.hash); assert.equal((await assertSnapshot(f.root, base)).hash, base.hash);
    const linked = await lstat(path.join(f.target, 'node_modules')).then(info => info.isSymbolicLink(), error => error.code);
    assert.equal(linked, mode === 'sin-paquete' ? true : 'ENOENT');
  });
});

test('una cadena rota en node_modules se omite', async t => {
  const f = await fixture(t);
  await symlink(path.join(f.home, 'missing'), path.join(f.home, 'deps-link'), 'dir');
  await symlink(path.join(f.home, 'deps-link'), path.join(f.root, 'node_modules'), 'dir');
  const base = await create(f);
  await assert.rejects(lstat(path.join(f.target, 'node_modules')), { code: 'ENOENT' });
  await assertSnapshot(f.target, base);
});

// Monorepo npm: `node_modules/<paquete>` enlaza de forma relativa a `packages/<paquete>`.
async function monorepo(t) {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-worktree-mono-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const root = path.join(home, 'repo'), target = path.join(home, 'child'), modules = path.join(root, 'node_modules');
  await mkdir(path.join(root, 'packages', 'sibling', 'bin'), { recursive: true });
  await mkdir(path.join(root, 'packages', 'scoped'), { recursive: true });
  await writeFile(path.join(root, '.gitignore'), 'node_modules\n');
  await writeFile(path.join(root, 'packages', 'sibling', 'package.json'), JSON.stringify({ name: 'sibling', main: 'index.cjs', exports: { '.': { import: './index.mjs', require: './index.cjs' } } }));
  await writeFile(path.join(root, 'packages', 'sibling', 'index.cjs'), "module.exports = { origin: 'base' };\n");
  await writeFile(path.join(root, 'packages', 'sibling', 'index.mjs'), "export const origin = 'base';\n");
  await writeFile(path.join(root, 'packages', 'sibling', 'bin', 'tool.mjs'), "#!/usr/bin/env node\nconsole.log('tool');\n", { mode: 0o755 });
  await writeFile(path.join(root, 'packages', 'scoped', 'package.json'), JSON.stringify({ name: '@acme/scoped', main: 'index.cjs' }));
  await writeFile(path.join(root, 'packages', 'scoped', 'index.cjs'), "module.exports = 'scoped-base';\n");
  git(root, 'init', '--quiet'); git(root, 'add', '.');
  git(root, '-c', 'user.name=Phantom fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'Monorepo base');
  await packageAt(modules);
  await mkdir(path.join(modules, '.bin')); await mkdir(path.join(modules, '@acme'));
  await symlink('../packages/sibling', path.join(modules, 'sibling'), 'dir');
  await symlink('../../packages/scoped', path.join(modules, '@acme', 'scoped'), 'dir');
  await symlink('../sibling/bin/tool.mjs', path.join(modules, '.bin', 'tool'));
  await symlink('../fixture-dependency/index.cjs', path.join(modules, '.bin', 'dep'));
  return { home, root, target, modules };
}

const listing = async directory => execFileSync('find', [directory, '-printf', '%P %y %l\\n'], { encoding: 'utf8' }).split('\n').sort().join('\n');

test('monorepo: los enlaces de workspace resuelven dentro del worktree y el origen no cambia', async t => {
  const f = await monorepo(t), before = await listing(f.modules);
  const base = await create(f), shadow = path.join(f.target, 'node_modules');
  assert.equal((await lstat(shadow)).isSymbolicLink(), false);
  assert.equal(await readlink(path.join(shadow, 'sibling')), '../packages/sibling');
  assert.equal(await readlink(path.join(shadow, '@acme', 'scoped')), '../../packages/scoped');
  assert.equal(await readlink(path.join(shadow, '.bin', 'tool')), '../../packages/sibling/bin/tool.mjs');
  assert.equal(await readlink(path.join(shadow, '.bin', 'dep')), await realpath(path.join(f.modules, 'fixture-dependency', 'index.cjs')));
  assert.equal(await readlink(path.join(shadow, 'fixture-dependency')), await realpath(path.join(f.modules, 'fixture-dependency')));
  await writeFile(path.join(f.target, 'packages', 'sibling', 'index.cjs'), "module.exports = { origin: 'worktree' };\n");
  await writeFile(path.join(f.target, 'packages', 'sibling', 'index.mjs'), "export const origin = 'worktree';\n");
  const require = createRequire(path.join(f.target, 'consumer.cjs'));
  assert.deepEqual(require('sibling'), { origin: 'worktree' });
  assert.equal(require.resolve('sibling'), path.join(await realpath(f.target), 'packages', 'sibling', 'index.cjs'));
  assert.equal(require('@acme/scoped'), 'scoped-base');
  assert.equal(require.resolve('@acme/scoped'), path.join(await realpath(f.target), 'packages', 'scoped', 'index.cjs'));
  assert.deepEqual(require('fixture-dependency'), { value: 42 });
  await writeFile(path.join(f.target, 'probe.mjs'), "import { origin } from 'sibling';\nconsole.log(origin);\n");
  assert.equal(execFileSync(process.execPath, ['probe.mjs'], { cwd: f.target, encoding: 'utf8' }).trim(), 'worktree');
  assert.equal(execFileSync(path.join(shadow, '.bin', 'tool'), { encoding: 'utf8' }).trim(), 'tool');
  assert.equal(await readFile(path.join(f.root, 'packages', 'sibling', 'index.cjs'), 'utf8'), "module.exports = { origin: 'base' };\n");
  assert.deepEqual(createRequire(path.join(f.root, 'consumer.cjs'))('sibling'), { origin: 'base' });
  assert.equal(await listing(f.modules), before);
  assert.equal((await assertSnapshot(f.root, base)).hash, base.hash);
  assert.equal(git(f.target, 'check-ignore', 'node_modules').trim(), 'node_modules');
});

test('monorepo: la sombra no altera snapshot ni estado de Git del worktree', async t => {
  const f = await monorepo(t), base = await create(f);
  assert.equal((await assertSnapshot(f.target, base)).hash, base.hash);
  assert.equal(git(f.target, 'status', '--porcelain', '--untracked-files=all'), '');
});

test('monorepo: enlaces rotos o fuera del workspace no se tratan como enlaces de workspace', async t => {
  const f = await monorepo(t);
  const outside = path.join(f.home, 'outside-pkg'); await mkdir(outside); await writeFile(path.join(outside, 'index.js'), '');
  await symlink(path.join(f.home, 'missing'), path.join(f.modules, 'broken'), 'dir');
  await symlink('../packages/missing', path.join(f.modules, 'gone'), 'dir');
  await symlink(outside, path.join(f.modules, 'outside'), 'dir');
  await symlink('../../packages/nope', path.join(f.modules, '@acme', 'nope'), 'dir');
  // Existe en el origen pero no en el worktree (no versionado): se omite.
  await mkdir(path.join(f.root, 'packages', 'untracked'));
  await writeFile(path.join(f.root, '.gitignore'), 'node_modules\npackages/untracked\n');
  git(f.root, '-c', 'user.name=Phantom fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qam', 'Ignorar paquete local');
  await symlink('../packages/untracked', path.join(f.modules, 'untracked'), 'dir');
  const base = await create(f), shadow = path.join(f.target, 'node_modules');
  for (const name of ['broken', 'gone', 'untracked', '@acme/nope']) await assert.rejects(lstat(path.join(shadow, name)), { code: 'ENOENT' }, name);
  assert.equal(await readlink(path.join(shadow, 'outside')), await realpath(outside));
  assert.equal(await readlink(path.join(shadow, 'sibling')), '../packages/sibling');
  await assertSnapshot(f.target, base);
});

test('monorepo: un ámbito sin enlaces de workspace se enlaza entero', async t => {
  const f = await monorepo(t);
  await mkdir(path.join(f.modules, '@other', 'lib'), { recursive: true });
  await create(f);
  assert.equal(await readlink(path.join(f.target, 'node_modules', '@other')), await realpath(path.join(f.modules, '@other')));
  assert.equal((await lstat(path.join(f.target, 'node_modules', '@acme'))).isDirectory(), true);
});

test('monorepo: retirar el worktree borra la sombra sin tocar el node_modules original', async t => {
  const { removeWorktree } = await import('../src/worktrees.mjs');
  const { removeRunWorktree } = await import('../src/retention.mjs');
  for (const mode of ['removeWorktree', 'removeRunWorktree', 'rm']) await t.test(mode, async t => {
    const f = await monorepo(t), before = await listing(f.modules), files = await listing(path.join(f.root, 'packages'));
    await create(f);
    if (mode === 'removeWorktree') await removeWorktree(f.root, f.target);
    if (mode === 'removeRunWorktree') assert.equal((await removeRunWorktree(f.target, path.join(f.home, 'child.patch'))).error, null);
    if (mode === 'rm') await rm(f.target, { recursive: true, force: true });
    await assert.rejects(lstat(f.target), { code: 'ENOENT' });
    assert.equal(await listing(f.modules), before);
    assert.equal(await listing(path.join(f.root, 'packages')), files);
    assert.deepEqual(createRequire(path.join(f.root, 'consumer.cjs'))('fixture-dependency'), { value: 42 });
  });
});

test('repo sin enlaces de workspace: un único symlink, aunque haya ámbitos y .bin', async t => {
  const f = await fixture(t), modules = path.join(f.root, 'node_modules');
  await packageAt(modules); await mkdir(path.join(modules, '@scope', 'pkg'), { recursive: true }); await mkdir(path.join(modules, '.bin'));
  await symlink('../fixture-dependency/index.cjs', path.join(modules, '.bin', 'dep'));
  await symlink('../fixture-dependency', path.join(modules, 'alias'), 'dir');
  const base = await create(f);
  assert.equal((await lstat(path.join(f.target, 'node_modules'))).isSymbolicLink(), true);
  assert.equal(await readlink(path.join(f.target, 'node_modules')), await realpath(modules));
  await assertSnapshot(f.target, base);
});
