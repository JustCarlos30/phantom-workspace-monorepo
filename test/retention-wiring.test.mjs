import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { executeCoordinated } from '../src/coordination.mjs';
import { cliFile } from '../src/package-info.mjs';
import { coordinationFixture, testExecutor } from './coordination-helpers.mjs';

const options = (f, hooks) => ({ artifacts: path.join(f.home, 'state', 'artifacts'), model: 'fixture/fixture-model', knowledge: null, skills: null, executeChild: testExecutor(f, hooks) });
const names = async directory => (await readdir(directory).catch(() => [])).sort();

test('una card coordinada completada retira los worktrees y conserva parches y evidencia', async t => {
  const f = await coordinationFixture(t), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f));
  assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun), workspaces = path.join(run.artifacts, 'workspaces');
  const entries = await readdir(workspaces, { withFileTypes: true });
  assert.deepEqual(entries.filter(entry => entry.isDirectory()), []);
  const files = entries.map(entry => entry.name);
  for (const name of ['integration.patch', 'child-api.patch', 'child-client.patch']) assert.ok(files.includes(name), `${name} en ${files}`);
  await access(path.join(run.artifacts, 'revision-0', 'task.patch'));
  const event = f.store.events(task.id).find(e => e.type === 'worktree.retired');
  assert.equal(event.data.mode, 'all'); assert.deepEqual(event.data.errors, []);
});

test('artifacts-prune --dry-run por CLI informa lo que quitaría sin borrar nada', async t => {
  const f = await coordinationFixture(t), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, { ...options(f, { start: async child => { if (child.childKey === 'client') throw new Error('Fallo local'); } }) });
  assert.equal(result.status, 'blocked');
  f.store.cancel(task.id);
  const run = f.store.run(result.latestRun), workspaces = path.join(run.artifacts, 'workspaces');
  const before = await names(workspaces);
  assert.ok(before.some(name => name.startsWith('child-')), `quedan worktrees de hijos: ${before}`);
  const output = execFileSync(process.execPath, [cliFile, 'artifacts-prune', '--dry-run', '--json', '--data', path.join(f.home, 'state')], { encoding: 'utf8' });
  const summary = JSON.parse(output);
  assert.equal(summary.dryRun, true); assert.ok(summary.removed.length >= 1); assert.deepEqual(summary.errors, []);
  assert.deepEqual(await names(workspaces), before);
});
