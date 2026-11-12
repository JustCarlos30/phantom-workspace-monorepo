import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { snapshot } from '../src/workspace.mjs';
import { contract } from '../src/contract.mjs';
import { prepareGit, commitGit } from '../src/git-integration.mjs';

async function setup(t) {
  const f = await fixture(t);
  f.git = (...args) => execFileSync('git', args, { cwd: f.root, encoding: 'utf8' }).trim();
  f.git('config', 'user.name', 'Test'); f.git('config', 'user.email', 'test@example.invalid');
  f.git('add', '.'); f.git('commit', '-qm', 'base');
  f.base = await snapshot(f.root);
  return f;
}
test('Git es explícito, direct y con SHA completo', async t => {
  const f = await setup(t);
  assert.equal(contract(f.spec).git, undefined);
  assert.throws(() => contract({ ...f.spec, git: { message: 'merge', merge: 'main' } }), /SHA/);
  assert.throws(() => contract({ ...f.spec, lane: 'inspect', scope: [], checks: [], git: { message: 'commit' } }), /direct/);
});
test('commit conserva contenido verificado y registra solo alcance', async t => {
  const f = await setup(t), spec = contract({ ...f.spec, git: { message: 'Authorized fix' } });
  await prepareGit(f.root, spec, f.base);
  await writeFile(path.join(f.root, 'sum.mjs'), 'export const sum = (a,b) => a+b;\n');
  const final = await commitGit(f.root, spec, await snapshot(f.root));
  assert.equal(final.status, ''); assert.notEqual(final.revision, f.base.revision);
  assert.equal(f.git('show', '--format=', '--name-only', 'HEAD'), 'sum.mjs');
});
test('merge conserva dos padres y contenido comprobado', async t => {
  const f = await setup(t);
  f.git('checkout', '-qb', 'feature');
  await writeFile(path.join(f.root, 'sum.mjs'), 'export const sum = (a,b) => a+b;\n');
  f.git('commit', '-qam', 'feature'); const target = f.git('rev-parse', 'HEAD');
  f.git('checkout', '--detach', f.base.revision);
  const spec = contract({ ...f.spec, git: { message: 'Authorized merge', merge: target } });
  const prepared = await prepareGit(f.root, spec, f.base);
  assert.equal(prepared.revision, f.base.revision);
  const final = await commitGit(f.root, spec, prepared);
  assert.equal(f.git('rev-list', '--parents', '-n', '1', final.revision).split(' ').length, 3);
  assert.deepEqual(final.entries, prepared.entries);
});
test('rechaza borradores, merge fuera del alcance e índice ajeno sin avanzar HEAD', async t => {
  const f = await setup(t);
  await writeFile(path.join(f.root, 'personal.txt'), 'draft');
  const spec = contract({ ...f.spec, git: { message: 'commit' } });
  await assert.rejects(prepareGit(f.root, spec, await snapshot(f.root)), /git_dirty/);
  f.git('add', 'personal.txt');
  await assert.rejects(commitGit(f.root, spec, await snapshot(f.root)), /git_scope/);
  f.git('commit', '-qm', 'personal'); const target = f.git('rev-parse', 'HEAD');
  f.git('checkout', '--detach', f.base.revision);
  await assert.rejects(prepareGit(f.root, { ...spec, git: { message: 'merge', merge: target } }, f.base), /fuera del alcance/);
  assert.equal(f.git('rev-parse', 'HEAD'), f.base.revision);
});
test('evidencia obsoleta impide commit', async t => {
  const f = await setup(t), spec = contract({ ...f.spec, git: { message: 'commit' } });
  await writeFile(path.join(f.root, 'sum.mjs'), 'verified'); const verified = await snapshot(f.root);
  await writeFile(path.join(f.root, 'sum.mjs'), 'changed');
  await assert.rejects(commitGit(f.root, spec, verified), /git_stale/);
  assert.equal(f.git('rev-parse', 'HEAD'), f.base.revision);
});
