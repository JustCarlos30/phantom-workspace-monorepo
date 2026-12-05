import test from 'node:test';
import assert from 'node:assert/strict';
import { readlink, symlink, unlink, writeFile, lstat, mkdir, readFile, link, readdir } from 'node:fs/promises';
import path from 'node:path';
import { executeCoordinated } from '../src/coordination.mjs';
import { snapshot, changes, assertNoLinkChanges, linkEntry } from '../src/workspace.mjs';
import { captureFiles, createWorktree } from '../src/worktrees.mjs';
import { coordinationFixture, testExecutor, assertPersonal, git, fixed } from './coordination-helpers.mjs';
import { fixture } from './helpers.mjs';
import { contract, lintContract } from '../src/contract.mjs';
import { startGate } from '../src/gate.mjs';

const options = (f, hooks) => ({ artifacts: path.join(f.home, 'artifacts'), model: 'fixture/fixture-model', knowledge: null, skills: null, executeChild: testExecutor(f, hooks) });

async function nestedGate(t, guards = {}) {
  const f = await fixture(t);
  const spec = contract({ ...f.spec, scope: ['nuevo/mas/file.mjs'] });
  assert.deepEqual(await lintContract(spec), { errors: [], warnings: [] });
  const task = f.store.create(spec), run = f.store.begin(task.id, {}, f.root);
  const gate = await startGate({ root: f.root, spec, store: f.store, runId: run.id, ...guards });
  t.after(() => gate.close()); gate.bind('nested-session');
  const send = (endpoint, data) => fetch(`${gate.url}${endpoint}`, { method: 'POST',
    headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'nested-session', ...data }) });
  const write = async (filePath, callID) => {
    const action = { tool: 'write', callID, args: { filePath } };
    const response = await send('/before', action);
    if (response.status === 200) {
      const absolute = path.resolve(f.root, filePath);
      await mkdir(path.dirname(absolute), { recursive: true });
      await writeFile(absolute, 'export const value = 42;\n');
      assert.equal((await send('/after', { ...action, output: 'Creado' })).status, 200);
    }
    return response;
  };
  return { ...f, spec, task, run, gate, send, write };
}

test('gate permite creación nativa anidada sin ampliar scope ni habilitar mkdir o shell', async t => {
  const f = await nestedGate(t);
  const before = await snapshot(f.root);
  assert.equal(f.gate.capabilities.bash, false);
  for (const [file, id] of [['nuevo/mas/sibling.mjs', 'sibling-before'], ['otra/rama/file.mjs', 'outside-tree'],
    ['nuevo/../nuevo/mas/file.mjs', 'traversal'], [path.join(f.home, 'escape.mjs'), 'escape']]) {
    const response = await f.write(file, id);
    assert.equal(response.status, 403);
    assert.match((await response.json()).error, /alcance|ámbito|traversal/);
  }
  const patch = await f.send('/before', { tool: 'apply_patch', callID: 'mixed', args: {
    patchText: '*** Begin Patch\n*** Add File: nuevo/mas/file.mjs\n+ok\n*** Add File: otra/escape.mjs\n+no\n*** End Patch',
  } });
  assert.equal(patch.status, 403);
  for (const tool of ['bash', 'mkdir']) {
    assert.equal((await f.send('/before', { tool, callID: tool, args: { command: 'mkdir -p nuevo/mas', path: 'nuevo/mas' } })).status, 403);
  }
  for (const dir of ['nuevo', 'otra']) await assert.rejects(lstat(path.join(f.root, dir)), { code: 'ENOENT' });
  assert.equal(f.store.run(f.run.id).tools, 0);
  assert.equal(f.store.events(f.task.id).some(e => e.type === 'action.intended'), false);
  assert.equal((await f.write(path.join(f.root, f.spec.scope[0]), 'allowed')).status, 200);
  assert.equal(await readFile(path.join(f.root, f.spec.scope[0]), 'utf8'), 'export const value = 42;\n');
  assert.deepEqual(await readdir(path.join(f.root, 'nuevo/mas')), ['file.mjs']);
  assert.deepEqual(changes(before, await snapshot(f.root)), f.spec.scope);
  assert.equal((await f.write('nuevo/mas/sibling.mjs', 'sibling-after')).status, 403);
  assert.equal((await f.write(f.spec.scope[0], 'overwrite')).status, 403);
  assert.deepEqual(await readdir(path.join(f.root, 'nuevo/mas')), ['file.mjs']);
  assert.equal(f.store.run(f.run.id).tools, 1);
  assert.deepEqual(f.store.events(f.task.id).filter(e => e.type.startsWith('action.')).map(e => e.type), ['action.intended', 'action.observed']);
});

test('gate rechaza padre symlink introducido tras admisión, incluso si su destino no existe', async t => {
  const f = await nestedGate(t);
  const before = await readdir(f.home);
  for (const target of [f.root, path.join(f.home, 'inexistente')]) {
    await symlink(target, path.join(f.root, 'nuevo'));
    const response = await f.write(f.spec.scope[0], 'linked-parent');
    assert.equal(response.status, 403);
    assert.match((await response.json()).error, /enlaces simbólicos/);
    await unlink(path.join(f.root, 'nuevo'));
  }
  await assert.rejects(lstat(path.join(f.root, 'mas')), { code: 'ENOENT' });
  assert.deepEqual(await readdir(f.home), before);
  assert.equal(f.store.run(f.run.id).tools, 0);
});

test('gate rechaza symlink o hardlink del archivo introducido tras admisión', async t => {
  const f = await nestedGate(t);
  await mkdir(path.join(f.root, 'nuevo/mas'), { recursive: true });
  const absolute = path.join(f.root, f.spec.scope[0]);
  const original = await readFile(path.join(f.root, 'sum.mjs'), 'utf8');
  await symlink('../../sum.mjs', absolute);
  let response = await f.write(f.spec.scope[0], 'linked-file');
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /enlaces simbólicos/);
  await unlink(absolute);
  await link(path.join(f.root, 'sum.mjs'), absolute);
  response = await f.send('/before', { tool: 'edit', callID: 'hardlinked-file', args: { filePath: f.spec.scope[0] } });
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /hardlinks/);
  assert.equal(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), original);
  assert.equal(f.store.run(f.run.id).tools, 0);
});

test('gate rechaza padre archivo o destino directorio introducidos tras admisión', async t => {
  const f = await nestedGate(t);
  await writeFile(path.join(f.root, 'nuevo'), 'no soy directorio');
  let response = await f.write(f.spec.scope[0], 'file-parent');
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /El directorio padre no es un directorio/);
  await unlink(path.join(f.root, 'nuevo'));
  await mkdir(path.join(f.root, f.spec.scope[0]), { recursive: true });
  for (const tool of ['write', 'edit', 'apply_patch']) {
    response = await f.send('/before', { tool, callID: tool, args: tool === 'apply_patch'
      ? { patchText: '*** Begin Patch\n*** Delete File: nuevo/mas/file.mjs\n*** End Patch' }
      : { filePath: f.spec.scope[0] } });
    assert.equal(response.status, 403);
    assert.match((await response.json()).error, /archivo exacto/);
  }
  assert.equal(f.store.run(f.run.id).tools, 0);
});

test('creación anidada conserva autoridad, skills y política antes de cualquier efecto', async t => {
  let failure = 'authority';
  const f = await nestedGate(t, {
    assertAuthority() { if (failure === 'authority') throw new Error('authority revoked'); },
    skills: { assertReady() { if (failure === 'skills') throw new Error('skills revoked'); } },
    knowledge: { async assertPolicy() { if (failure === 'policy') throw new Error('policy changed'); } },
  });
  for (failure of ['authority', 'skills', 'policy']) {
    const response = await f.write(f.spec.scope[0], failure);
    assert.equal(response.status, 403);
    assert.match((await response.json()).error, new RegExp(failure));
    await assert.rejects(lstat(path.join(f.root, 'nuevo')), { code: 'ENOENT' });
    assert.equal(f.store.run(f.run.id).tools, 0);
    assert.equal(f.store.events(f.task.id).some(e => e.type === 'action.intended'), false);
  }
});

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
