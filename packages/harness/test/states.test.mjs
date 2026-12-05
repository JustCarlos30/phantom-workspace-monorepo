import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers.mjs';
import { snapshot } from '../src/workspace.mjs';

const age = (store, id, days) => {
  const task = store.task(id);
  task.updatedAt = new Date(Date.now() - days * 86400000).toISOString();
  store.db.prepare('UPDATE tasks SET document=? WHERE id=?').run(JSON.stringify(task), id);
};
const block = async (f, taskId, reason) => {
  const run = f.store.begin(taskId, await snapshot(f.root), f.root);
  f.store.finish(run.id, 'blocked', reason);
  return run;
};
const complete = async (f, taskId) => {
  const base = await snapshot(f.root);
  const run = f.store.begin(taskId, base, f.root);
  f.store.phase(run.id, 'verifying');
  f.store.evidence(run.id, { passed: true, snapshot: base.hash });
  return f.store.finish(run.id, 'completed', 'ok', { snapshot: base.hash });
};

test('finish blocked guarda la causa en tarea, run y evento; se elimina al dejar blocked', async t => {
  const f = await fixture(t);
  const task = f.store.create(f.spec);
  const run = await block(f, task.id, 'Presupuesto agotado');
  assert.equal(f.store.task(task.id).cause, 'budget');
  assert.equal(f.store.run(run.id).cause, 'budget');
  assert.equal(f.store.events(task.id).findLast(e => e.type === 'task.blocked').data.cause, 'budget');
  f.store.cancel(task.id);
  assert.equal('cause' in f.store.task(task.id), false);
  const other = f.store.create(f.spec);
  await block(f, other.id, 'Presupuesto agotado');
  const retry = f.store.begin(other.id, await snapshot(f.root), f.root);
  assert.equal('cause' in f.store.task(other.id), false);
  f.store.finish(retry.id, 'cancelled', 'x');
});

test('blockAdmission guarda causa reconocida o contract por defecto', async t => {
  const f = await fixture(t);
  const a = f.store.create(f.spec), b = f.store.create(f.spec);
  f.store.blockAdmission(a.id, 'Presupuesto de tokens agotado');
  f.store.blockAdmission(b.id, 'motivo cualquiera');
  assert.equal(f.store.task(a.id).cause, 'budget');
  assert.equal(f.store.task(b.id).cause, 'contract');
  assert.equal(f.store.events(b.id).find(e => e.type === 'task.admission_blocked').data.cause, 'contract');
});

test('create --supersedes valida existencia, estado y proyecto sin registrar nada al fallar', async t => {
  const f = await fixture(t);
  const before = f.store.list().length;
  assert.throws(() => f.store.create(f.spec, { supersedes: 'task_nope' }), /desconocida/);
  const ready = f.store.create(f.spec);
  assert.throws(() => f.store.create(f.spec, { supersedes: ready.id }), /blocked o cancelled/);
  assert.equal(f.store.list().length, before + 1);
  f.store.cancel(ready.id);
  const next = f.store.create(f.spec, { supersedes: ready.id });
  assert.equal(next.supersedes, ready.id);
  const foreign = f.store.create(f.spec);
  f.store.cancel(foreign.id);
  const doc = f.store.task(foreign.id);
  doc.project = { id: 'otro', commonDir: '/otro' };
  f.store.db.prepare('UPDATE tasks SET document=? WHERE id=?').run(JSON.stringify(doc), foreign.id);
  const count = f.store.list().length;
  assert.throws(() => f.store.create(f.spec, { supersedes: foreign.id }), /mismo proyecto/);
  assert.equal(f.store.list().length, count);
});

test('la anterior pasa a superseded solo cuando la sucesora completa, con evento', async t => {
  const f = await fixture(t);
  const old = f.store.create(f.spec);
  await block(f, old.id, 'Verificación fallida');
  const next = f.store.create(f.spec, { supersedes: old.id });
  const failed = await block(f, next.id, 'Verificación fallida');
  assert.equal(f.store.run(failed.id).status, 'failed');
  assert.equal(f.store.task(old.id).status, 'blocked');
  await complete(f, next.id);
  const replaced = f.store.task(old.id);
  assert.equal(replaced.status, 'superseded');
  assert.equal(replaced.supersededBy, next.id);
  assert.ok(f.store.events(old.id).some(e => e.type === 'task.superseded' && e.data.supersededBy === next.id));
});

test('superseded es terminal para cancel, amend, revise, begin y blockAdmission', async t => {
  const f = await fixture(t);
  const old = f.store.create(f.spec);
  f.store.cancel(old.id);
  const next = f.store.create(f.spec, { supersedes: old.id });
  await complete(f, next.id);
  assert.equal(f.store.task(old.id).status, 'superseded');
  assert.throws(() => f.store.cancel(old.id));
  assert.throws(() => f.store.amendBudget(old.id, { maxTokens: 50000, reason: 'x' }), /superseded/);
  await assert.rejects(() => f.store.revise(old.id, f.spec, { expectedRevision: 1, reason: 'x' }), /superseded/);
  assert.throws(() => f.store.begin(old.id, null, f.root), /superseded/);
  assert.throws(() => f.store.blockAdmission(old.id, 'x'), /superseded/);
});

test('expire caduca ready/blocked antiguas y --dry-run no escribe', async t => {
  const f = await fixture(t);
  const ready = f.store.create(f.spec), blocked = f.store.create(f.spec), fresh = f.store.create(f.spec);
  f.store.blockAdmission(blocked.id, 'x');
  age(f.store, ready.id, 10); age(f.store, blocked.id, 10);
  const preview = f.store.expire({ olderThanDays: 5, dryRun: true });
  assert.deepEqual(preview.map(item => item.id).sort(), [ready.id, blocked.id].sort());
  assert.equal(f.store.task(ready.id).status, 'ready');
  assert.equal(f.store.events(ready.id).some(e => e.type === 'task.expired'), false);
  const done = f.store.expire({ olderThanDays: 5 });
  assert.equal(done.length, 2);
  assert.equal(f.store.task(ready.id).status, 'expired');
  assert.equal(f.store.task(blocked.id).status, 'expired');
  assert.equal(f.store.task(fresh.id).status, 'ready');
  assert.match(f.store.events(ready.id).find(e => e.type === 'task.expired').data.reason, /5 días/);
  assert.throws(() => f.store.cancel(ready.id));
  assert.throws(() => f.store.expire({ olderThanDays: 0 }), /entero/);
});

test('expire nunca toca tareas con run activo, completadas, canceladas ni superseded', async t => {
  const f = await fixture(t);
  const running = f.store.create(f.spec);
  f.store.begin(running.id, await snapshot(f.root), f.root);
  const cancelled = f.store.create(f.spec);
  f.store.cancel(cancelled.id);
  for (const id of [running.id, cancelled.id]) age(f.store, id, 30);
  assert.deepEqual(f.store.expire({ olderThanDays: 1 }), []);
  assert.equal(f.store.task(running.id).status, 'running');
  assert.equal(f.store.task(cancelled.id).status, 'cancelled');
});

test('expire no toca una tarea con lease aunque su estado sea blocked', async t => {
  const f = await fixture(t);
  const task = f.store.create(f.spec);
  const run = f.store.begin(task.id, await snapshot(f.root), f.root);
  const doc = f.store.task(task.id);
  doc.status = 'blocked';
  f.store.db.prepare('UPDATE tasks SET document=? WHERE id=?').run(JSON.stringify(doc), task.id);
  age(f.store, task.id, 30);
  assert.ok(f.store.db.prepare('SELECT 1 FROM leases WHERE run_id=?').get(run.id));
  assert.deepEqual(f.store.expire({ olderThanDays: 1 }), []);
});

test('expire solo caduca un hijo junto con su card caducada', async t => {
  const f = await fixture(t);
  const card = f.store.create(f.spec), child = f.store.create(f.spec);
  const doc = f.store.task(child.id);
  doc.parentTaskId = card.id;
  f.store.db.prepare('UPDATE tasks SET document=? WHERE id=?').run(JSON.stringify(doc), child.id);
  age(f.store, child.id, 30);
  assert.deepEqual(f.store.expire({ olderThanDays: 1 }), []);
  age(f.store, card.id, 30);
  assert.deepEqual(f.store.expire({ olderThanDays: 1 }).map(item => item.id), [card.id, child.id]);
});
