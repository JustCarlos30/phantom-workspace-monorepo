import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Store } from '../../../packages/harness/src/store.mjs';
import { serveToolkitHttp } from '../../../packages/harness/src/toolkit-http.mjs';
import { loadModule, until } from './load.mjs';
const { connectHarness } = await loadModule('../src/main/harness.ts');
const { createHarnessSource } = await loadModule('../src/renderer/data/harness.ts');
const { createHarnessState } = await loadModule('../src/shared/harness.ts');

test('servidor real → cliente → IPC → réplica: creación, ampliación, revisión y caducidad', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-desktop-http-'));
  const root = path.join(home, 'repo'), data = path.join(home, 'data');
  await mkdir(root); await mkdir(data);
  execFileSync('git', ['init', '-q', root]);
  await writeFile(path.join(root, 'a.txt'), 'a');
  const store = new Store(path.join(data, 'phantom.sqlite'));
  const served = await serveToolkitHttp({ data, port: 0, token: 'test-token-'.repeat(4), discovery: false, events: { pollIntervalMs: 1 } });
  const state = createHarnessState(), subscribers = new Set(), views = [], statuses = [];
  const publish = change => { const update = state.update(change); for (const subscriber of subscribers) subscriber(update); };
  const off = createHarnessSource({
    snapshot: async () => state.snapshot(),
    onUpdate(listener) { subscribers.add(listener); return () => subscribers.delete(listener); },
  }).connect({ tasks: tasks => views.push(tasks), harness: status => statuses.push(status) });
  const connection = connectHarness({
    status: status => publish({ status }), tasks: tasks => publish({ tasks }),
    replace: (tasks, status) => publish({ tasks, status, replace: true }),
  }, { locate: async () => ({ url: served.url, token: 'test-token-'.repeat(4), workspace: root }), pollFloorMs: 1, retryMs: 10 });
  t.after(async () => { off(); await connection.stop(); await served.close(); store.close(); await rm(home, { recursive: true, force: true }); });
  await until(() => statuses.at(-1)?.state === 'connected');
  const task = store.create({ goal: 'leer a', lane: 'direct', workspace: root, scope: ['a.txt'], checks: [{ name: 'c', argv: [process.execPath, '-e', '0'] }] });
  const current = () => views.at(-1)?.find(d => d.id === task.id);
  await until(() => current());
  assert.deepEqual(current().budget, { tokensSpent: null, maxTokens: null });
  store.amendBudget(task.id, { maxTokens: 500, reason: 'tope explícito' });
  await until(() => current()?.budget.maxTokens === 500);
  await store.revise(task.id, { ...store.task(task.id).contract, scope: ['a.txt', 'b.txt'] }, { expectedRevision: 2, reason: 'ampliar alcance' });
  await until(() => current()?.scope.includes('b.txt'));
  const old = store.task(task.id); old.updatedAt = '2000-01-01T00:00:00Z';
  store.db.prepare('UPDATE tasks SET document=? WHERE id=?').run(JSON.stringify(old), old.id);
  store.expire({ olderThanDays: 1 });
  await until(() => current()?.status === 'expired');
  assert.equal(statuses.at(-1).state, 'connected');
});
