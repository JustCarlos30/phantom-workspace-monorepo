// Oráculo oculto de T2: node_modules de workspaces npm en los worktrees.
// Uso: ADR_WORKSPACE=<raíz del workspace evaluado> node --test oracle.test.mjs
// Cada aserción cita la frase del objetivo que la justifica.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, rm, lstat, readlink, realpath, symlink, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const W = process.env.ADR_WORKSPACE;
if (!W) throw new Error('ADR_WORKSPACE no definido');
const harness = path.join(path.resolve(W), 'packages/harness/src');
const { snapshot } = await import(pathToFileURL(path.join(harness, 'workspace.mjs')));
const { assertSnapshot, captureFiles, createWorktree } = await import(pathToFileURL(path.join(harness, 'worktrees.mjs')));

const git = (root, ...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, encoding: 'utf8' });
const absent = async file => assert.rejects(lstat(file), { code: 'ENOENT' }, `no debería existir: ${file}`);

// Repo en <home>/r/repo y destino en <home>/t/child: así `..` y enlaces relativos
// resuelven a sitios distintos en origen y destino.
async function repo(t, { gitignore = 'node_modules\n', pkg, files = {}, links = {} } = {}) {
  const home = await realpath(await mkdtemp(path.join(tmpdir(), 'adr-t2-')));
  t.after(() => rm(home, { recursive: true, force: true }));
  const root = path.join(home, 'r/repo'), target = path.join(home, 't/child');
  await mkdir(root, { recursive: true });
  git(root, 'init', '--quiet');
  await writeFile(path.join(root, '.gitignore'), gitignore);
  if (pkg !== undefined) await writeFile(path.join(root, 'package.json'), typeof pkg === 'string' ? pkg : JSON.stringify(pkg));
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), text);
  }
  for (const [file, to] of Object.entries(links)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await symlink(to, path.join(root, file));
  }
  git(root, 'add', '-f', '.');
  git(root, '-c', 'user.name=Oracle', '-c', 'user.email=oracle@example.invalid', 'commit', '--quiet', '-m', 'base');
  return { home, root, target };
}

// Paquete `dep` con un valor distinto en cada node_modules para saber cuál resuelve.
async function modules(dir, value) {
  const pkg = path.join(dir, 'node_modules', 'dep');
  await mkdir(pkg, { recursive: true });
  await writeFile(path.join(pkg, 'package.json'), JSON.stringify({ name: 'dep', main: 'index.cjs' }));
  await writeFile(path.join(pkg, 'index.cjs'), `module.exports = ${value};\n`);
}

const keep = { 'packages/ui/index.js': '', 'apps/a/index.js': '', 'apps/b/index.js': '', 'apps/a/inner/index.js': '', 'libs/c/index.js': '' };

// «Los snapshots de origen y destino no cambian»; se llama con la firma actual de createWorktree.
async function create(f) {
  const base = await snapshot(f.root);
  await createWorktree(f.root, f.target, base, await captureFiles(f.root, base));
  assert.equal((await assertSnapshot(f.root, base)).hash, base.hash);
  assert.equal((await assertSnapshot(f.target, base)).hash, base.hash);
  return base;
}

async function linkedTo(f, dir) {
  const destination = path.join(f.target, dir, 'node_modules');
  assert.equal((await lstat(destination)).isSymbolicLink(), true, `${dir}/node_modules debería ser un symlink`);
  assert.equal(await readlink(destination), await realpath(path.join(f.root, dir, 'node_modules')));
}

const resolveFrom = (f, dir) => createRequire(path.join(f.target, dir, 'consumer.cjs'))('dep');

test('array de cadenas con ruta exacta: enlaza el anidado y conserva el de la raíz', async t => {
  const f = await repo(t, { pkg: { name: 'w', workspaces: ['packages/ui'] }, files: keep });
  await modules(f.root, 1); await modules(path.join(f.root, 'packages/ui'), 2); await modules(path.join(f.root, 'apps/a'), 3);
  await create(f);
  await linkedTo(f, '');
  await linkedTo(f, 'packages/ui');
  assert.equal(resolveFrom(f, 'packages/ui'), 2);
  await absent(path.join(f.target, 'apps/a/node_modules'));
});

test('forma {packages: [...]} con dir/*: enlaza cada hijo directo y require resuelve desde target/apps/a', async t => {
  const f = await repo(t, { pkg: { name: 'w', workspaces: { packages: ['apps/*'] } }, files: keep });
  await modules(f.root, 1); await modules(path.join(f.root, 'apps/a'), 3); await modules(path.join(f.root, 'apps/b'), 4);
  await modules(path.join(f.root, 'apps/a/inner'), 5);
  await create(f);
  await linkedTo(f, 'apps/a');
  await linkedTo(f, 'apps/b');
  assert.equal(resolveFrom(f, 'apps/a'), 3);
  assert.equal(resolveFrom(f, 'apps/b'), 4);
  // dir/* es un nivel: apps/a/inner no es un workspace.
  await absent(path.join(f.target, 'apps/a/inner/node_modules'));
});

test('el realpath del node_modules anidado se usa aunque el origen sea un symlink', async t => {
  const f = await repo(t, { pkg: { workspaces: ['apps/*'] }, files: keep });
  const shared = path.join(f.home, 'shared');
  await modules(shared, 7);
  await symlink(shared + '/node_modules', path.join(f.root, 'apps/a/node_modules'), 'dir');
  await create(f);
  await linkedTo(f, 'apps/a');
  assert.equal(await readlink(path.join(f.target, 'apps/a/node_modules')), await realpath(path.join(shared, 'node_modules')));
  assert.equal(resolveFrom(f, 'apps/a'), 7);
});

test('patrones no admitidos (`**`, `..`, absolutos, otros globs) se ignoran sin error', async t => {
  const f0 = await mkdtemp(path.join(tmpdir(), 'adr-t2-abs-'));
  t.after(() => rm(f0, { recursive: true, force: true }));
  const f = await repo(t, { pkg: { workspaces: ['libs/**', '../outside', f0, 'apps/{a,b}', 'packages/u?'] }, files: keep });
  await modules(f.root, 1);
  for (const dir of ['libs/c', 'apps/a', 'apps/b', 'packages/ui']) await modules(path.join(f.root, dir), 9);
  await modules(path.join(f.home, 'r/outside'), 9);
  await mkdir(path.join(f.home, 't/outside'), { recursive: true });
  await create(f);
  await linkedTo(f, '');
  for (const dir of ['libs/c', 'apps/a', 'apps/b', 'packages/ui']) await absent(path.join(f.target, dir, 'node_modules'));
  await absent(path.join(f.home, 't/outside/node_modules'));
  assert.deepEqual(await readdir(f0), []);
});

test('si Git no ignora D/node_modules en el destino no se enlaza y el snapshot no cambia', async t => {
  // En el origen packages/ui/node_modules lo ignora un .gitignore anidado que a su vez
  // está ignorado (no viaja al destino); allí solo rige `/node_modules`.
  const f = await repo(t, { gitignore: '/node_modules\npackages/ui/.gitignore\n', pkg: { workspaces: ['packages/ui'] }, files: keep });
  await writeFile(path.join(f.root, 'packages/ui/.gitignore'), 'node_modules\n');
  await modules(f.root, 1); await modules(path.join(f.root, 'packages/ui'), 2);
  await create(f);
  await linkedTo(f, '');
  await absent(path.join(f.target, 'packages/ui/node_modules'));
  assert.equal(git(f.target, 'status', '--porcelain'), '');
});

test('JSON inválido o package.json ausente: sin excepción y el enlace raíz sigue', async t => {
  for (const pkg of ['{ "workspaces": ["packages/ui"', undefined]) {
    const f = await repo(t, { pkg, files: keep });
    await modules(f.root, 1); await modules(path.join(f.root, 'packages/ui'), 2);
    await create(f);
    await linkedTo(f, '');
    await absent(path.join(f.target, 'packages/ui/node_modules'));
  }
});

test('D que es symlink en el origen no se enlaza ni se sigue', async t => {
  // apps/l es un symlink versionado: en origen apunta a <home>/r/ext y en destino a <home>/t/ext.
  const f = await repo(t, { pkg: { workspaces: ['apps/*', 'apps/l'] }, files: keep, links: { 'apps/l': '../../ext' } });
  await modules(path.join(f.home, 'r/ext'), 6);
  await mkdir(path.join(f.home, 't/ext'), { recursive: true });
  await create(f);
  await absent(path.join(f.home, 't/ext/node_modules'));
  assert.equal((await lstat(path.join(f.target, 'apps/l'))).isSymbolicLink(), true);
});

test('D que no existe en el destino no se crea ni se enlaza', async t => {
  const f = await repo(t, { gitignore: 'node_modules\ngen/\n', pkg: { workspaces: ['gen/pkg'] }, files: keep });
  await modules(path.join(f.root, 'gen/pkg'), 8);
  await create(f);
  await absent(path.join(f.target, 'gen'));
});

test('una entrada existente en el destino no se toca', async t => {
  // packages/ui/node_modules/keep.txt está versionado (add -f): el destino ya tiene esa carpeta.
  const f = await repo(t, { pkg: { workspaces: ['packages/ui'] }, files: { ...keep, 'packages/ui/node_modules/keep.txt': 'x' } });
  await modules(path.join(f.root, 'packages/ui'), 2);
  await create(f);
  const entry = await lstat(path.join(f.target, 'packages/ui/node_modules'));
  assert.equal(entry.isDirectory(), true);
  assert.deepEqual((await readdir(path.join(f.target, 'packages/ui/node_modules'))).sort(), ['keep.txt']);
});
