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
