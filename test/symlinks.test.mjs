import test from 'node:test';
import assert from 'node:assert/strict';
import { readlink, symlink, unlink, writeFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { executeCoordinated } from '../src/coordination.mjs';
import { snapshot, changes, assertNoLinkChanges, linkEntry } from '../src/workspace.mjs';
import { captureFiles, createWorktree } from '../src/worktrees.mjs';
import { coordinationFixture, testExecutor, assertPersonal, git, fixed } from './coordination-helpers.mjs';

const options = (f, hooks) => ({ artifacts: path.join(f.home, 'artifacts'), model: 'fixture/fixture-model', knowledge: null, skills: null, executeChild: testExecutor(f, hooks) });

// Un repo real con un enlace commiteado (como scripts/agent-shims/codex -> claude)
// y otro sin commit: ninguno debe bloquear a Phantom.
async function withLinks(t) {
  const f = await coordinationFixture(t);
  await symlink('check.mjs', path.join(f.root, 'alias.mjs'));
  git(f.root, 'add', 'alias.mjs');
  await symlink('/etc/hostname', path.join(f.root, 'outside-link'));
  return f;
}

test('el snapshot registra enlaces por su destino sin seguirlos', async t => {
  const f = await withLinks(t);
  const base = await snapshot(f.root);
  assert.deepEqual(base.entries['alias.mjs'], linkEntry('check.mjs'));
  assert.deepEqual(base.entries['outside-link'], linkEntry('/etc/hostname'));
  assert.equal(typeof base.entries['api.mjs'].mode, 'number');
  await unlink(path.join(f.root, 'alias.mjs')); await symlink('api.mjs', path.join(f.root, 'alias.mjs'));
  const after = await snapshot(f.root);
  assert.deepEqual(changes(base, after), ['alias.mjs']);
  assert.throws(() => assertNoLinkChanges(base, after, ['alias.mjs']), /enlace simbólico alias\.mjs/);
  assert.doesNotThrow(() => assertNoLinkChanges(base, after, ['api.mjs']));
});

test('reemplazar un archivo por un enlace (o al revés) queda fuera del mandato', async t => {
  const f = await withLinks(t);
  const base = await snapshot(f.root);
  await unlink(path.join(f.root, 'api.mjs')); await symlink('/etc/passwd', path.join(f.root, 'api.mjs'));
  const after = await snapshot(f.root);
  assert.throws(() => assertNoLinkChanges(base, after, changes(base, after)), /enlace simbólico api\.mjs/);
  await unlink(path.join(f.root, 'alias.mjs')); await writeFile(path.join(f.root, 'alias.mjs'), 'ya no es enlace\n');
  const replaced = await snapshot(f.root);
  assert.throws(() => assertNoLinkChanges(base, replaced, ['alias.mjs']),/enlace simbólico alias\.mjs/);
});

test('los worktrees aislados reproducen los enlaces tal cual', async t => {
  const f = await withLinks(t);
  const base = await snapshot(f.root), target = path.join(f.home, 'child');
  await createWorktree(f.root, target, base, await captureFiles(f.root, base));
  assert.equal((await snapshot(target)).hash, base.hash);
  assert.ok((await lstat(path.join(target, 'alias.mjs'))).isSymbolicLink());
  assert.equal(await readlink(path.join(target, 'alias.mjs')), 'check.mjs');
  assert.equal(await readlink(path.join(target, 'outside-link')), '/etc/hostname');
  assert.equal((await snapshot(f.root)).hash, base.hash);
});

test('una card coordinada corre y publica en un repo con enlaces', async t => {
  const f = await withLinks(t);
  const task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f));
  assert.equal(result.status, 'completed', result.reason);
  assert.equal(await readlink(path.join(f.root, 'alias.mjs')), 'check.mjs');
  assert.equal(await readlink(path.join(f.root, 'outside-link')), '/etc/hostname');
  await assertPersonal(assert, f.root);
});

test('un hijo que convierte su archivo en enlace no entrega nada', async t => {
  const f = await withLinks(t);
  const before = await snapshot(f.root);
  const task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f, { written: async child => {
    if (child.childKey !== 'api') return;
    // Apunta fuera del repo a un módulo válido: el check del hijo pasa, el coordinador debe rechazarlo.
    const outside = path.join(f.home, 'outside-api.mjs');
    await writeFile(outside, fixed['api.mjs']);
    const file = path.join(child.contract.workspace, 'api.mjs');
    await unlink(file); await symlink(outside, file);
  } }));
  assert.notEqual(result.status, 'completed');
  assert.match(result.reason ?? '', /enlace simbólico api\.mjs/);
  assert.equal((await snapshot(f.root)).hash, before.hash);
  assert.equal((await lstat(path.join(f.root, 'api.mjs'))).isSymbolicLink(), false);
});
