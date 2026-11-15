import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, rm, lstat, realpath, readlink, symlink } from 'node:fs/promises';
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

test('una cadena rota en node_modules se omite', async t => {
  const f = await fixture(t);
  await symlink(path.join(f.home, 'missing'), path.join(f.home, 'deps-link'), 'dir');
  await symlink(path.join(f.home, 'deps-link'), path.join(f.root, 'node_modules'), 'dir');
  const base = await create(f);
  await assert.rejects(lstat(path.join(f.target, 'node_modules')), { code: 'ENOENT' });
  await assertSnapshot(f.target, base);
});
