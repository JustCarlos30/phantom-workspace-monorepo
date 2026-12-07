import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, realpath } from 'node:fs/promises';
import { execFileSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { TaskActivityFeed, ACTIVITY_EVENT_NAME, ACTIVITY_TYPES, activityDescriptor, ActivityError } from '../src/task-events.mjs';

const storeUrl = new URL('../src/store.mjs', import.meta.url).href;

async function repo(root, name) {
  const dir = path.join(root, name);
  execFileSync('git', ['init', '-q', dir]);
  execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'init']);
  await writeFile(path.join(dir, 'a.txt'), 'a');
  return realpath(dir);
}
const spec = (workspace, goal = 'objetivo') => ({ goal, lane: 'direct', workspace, scope: ['a.txt'], checks: [{ name: 'c', argv: [process.execPath, '-e', '0'] }] });

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'phantom-activity-'));
  const a = await repo(root, 'a'), b = await repo(root, 'b');
  const store = new Store(path.join(root, 'state', 'phantom.sqlite'));
  t.after(async () => { try { store.close(); } catch {} await rm(root, { recursive: true, force: true }); });
  const feed = new TaskActivityFeed(store, { pollIntervalMs: 10 });
  const args = (workspace, extra = {}) => ({ workspace, ...extra });
  const poll = (arguments_, cursor = null, extra = {}) => feed.poll({ name: ACTIVITY_EVENT_NAME, arguments: arguments_, cursor, ...extra });
  return { root, a, b, store, feed, args, poll };
}
const reason = fn => { try { fn(); } catch (error) { return error; } assert.fail('Debía fallar'); };
const until = async (cond, ms = 5000) => { const end = Date.now() + ms; while (!cond()) { if (Date.now() > end) assert.fail('timeout'); await new Promise(r => setTimeout(r, 10)); } };

function openStream(feed, args, { cursor = null, send } = {}) {
  const messages = [], controller = new AbortController();
  const done = feed.stream({ name: ACTIVITY_EVENT_NAME, arguments: args, cursor, requestId: 7, signal: controller.signal, heartbeatMs: 50, send: send ?? (m => { messages.push(m); }) });
  return { messages, controller, done, events: () => messages.filter(m => m.method === 'notifications/events/event').map(m => m.params) };
}

test('descriptor anuncia name, schemas y delivery poll/push; poll con cursor null empieza ahora', async t => {
  const { a, store, poll, args } = await fixture(t);
  const d = activityDescriptor();
  assert.equal(d.name, 'phantom.task.activity');
  assert.deepEqual(d.delivery, ['poll', 'push']);
  assert.ok(d.inputSchema && d.payloadSchema);
  const task = store.create(spec(a));
  const start = poll(args(a));
  assert.deepEqual({ ...start, cursor: typeof start.cursor }, { resultType: 'complete', events: [], cursor: 'string', truncated: false, hasMore: false, nextPollMs: start.nextPollMs });
  store.event(task.id, null, 'task.running');
  const next = poll(args(a), start.cursor);
  assert.equal(next.events.length, 1);
  assert.equal(next.events[0].name, ACTIVITY_EVENT_NAME);
  assert.deepEqual(next.events[0].data, { taskId: task.id, runId: null, parentTaskId: null, type: 'task.running', payload: {} });
  assert.deepEqual(poll(args(a), next.cursor).events, []);
});

test('aislamiento: otro proyecto no se ve, la tarea ajena es not_found y authorize puede denegar', async t => {
  const { a, b, store, feed, poll, args } = await fixture(t);
  const ta = store.create(spec(a)), tb = store.create(spec(b));
  const cursor = poll(args(a)).cursor;
  store.event(ta.id, null, 'task.running'); store.event(tb.id, null, 'task.running');
  const seen = poll(args(a), cursor).events;
  assert.deepEqual(seen.map(e => e.data.taskId), [ta.id]);
  assert.equal(reason(() => poll(args(a, { taskId: tb.id }))).reason, 'not_found');
  assert.equal(reason(() => poll(args(path.join(a, 'no-existe')))).reason, 'forbidden');
  const strict = new TaskActivityFeed(store, { authorize: () => false });
  assert.equal(reason(() => strict.poll({ name: ACTIVITY_EVENT_NAME, arguments: args(a), cursor: null })).reason, 'forbidden');
  assert.equal(feed.poll({ name: ACTIVITY_EVENT_NAME, arguments: args(b), cursor: null }).events.length, 0);
});

test('presupuesto, revisión de contrato, caducidad y sustitución invalidan la vista pública', async t => {
  const { a, store, poll, args } = await fixture(t);
  const task = store.create(spec(a)), cursor = poll(args(a)).cursor;
  store.amendBudget(task.id, { maxTools: task.contract.budget.maxTools + 1, reason: 'más herramientas' });
  const input = { ...store.task(task.id).contract, scope: ['a.txt', 'b.txt'] };
  await store.revise(task.id, input, { expectedRevision: 2, reason: 'añadir b' });
  const old = store.task(task.id); old.updatedAt = '2000-01-01T00:00:00Z';
  store.db.prepare('UPDATE tasks SET document=? WHERE id=?').run(JSON.stringify(old), old.id);
  store.expire({ olderThanDays: 1 });
  store.event(task.id, null, 'task.superseded', { supersededBy: 'task_new', private: 'secret' });
  const events = poll(args(a), cursor).events;
  assert.deepEqual(events.map(e => e.data.type), ['task.budget_amended', 'task.contract_revised', 'task.expired', 'task.superseded']);
  assert.deepEqual(events.at(-1).data.payload, { supersededBy: 'task_new' });
  assert.ok(!JSON.stringify(events).includes('private'));
});

test('un commit de otro proceso llega al suscriptor sin polling del cliente y con orden', async t => {
  const { root, a, store, feed, args } = await fixture(t);
  const task = store.create(spec(a));
  const sub = openStream(feed, args(a));
  t.after(() => sub.controller.abort());
  await until(() => sub.messages.length >= 1);
  assert.equal(sub.messages[0].method, 'notifications/events/active');
  assert.equal(sub.messages[0].params._meta['io.modelcontextprotocol/subscriptionId'], 7);
  const script = path.join(root, 'writer.mjs');
  await writeFile(script, `import { Store } from ${JSON.stringify(storeUrl)};
const s = new Store(process.argv[2]);
for (const type of ['task.running', 'task.verifying']) s.event(process.argv[3], null, type);
s.close();`);
  const code = await new Promise(resolve => spawn(process.execPath, [script, store.file, task.id], { stdio: 'inherit' }).on('exit', resolve));
  assert.equal(code, 0);
  await until(() => sub.events().length >= 2);
  assert.deepEqual(sub.events().map(e => e.data.type), ['task.running', 'task.verifying']);
  assert.ok(sub.events()[0].cursor && sub.events()[0].eventId !== sub.events()[1].eventId);
  sub.controller.abort();
  assert.deepEqual(await sub.done, {});
});

test('reconexión: el cursor del último evento reanuda sin duplicados ni huecos, también tras reabrir el store', async t => {
  const { a, store, feed, args } = await fixture(t);
  const task = store.create(spec(a));
  const first = openStream(feed, args(a));
  await until(() => first.messages.length >= 1);
  store.event(task.id, null, 'task.running');
  await until(() => first.events().length === 1);
  first.controller.abort(); await first.done;
  const cursor = first.events().at(-1).cursor;
  store.event(task.id, null, 'task.verifying'); // ocurre mientras no hay suscriptor
  const file = store.file; store.close();
  const reopened = new Store(file);
  t.after(() => reopened.close());
  const feed2 = new TaskActivityFeed(reopened, { pollIntervalMs: 10 });
  const second = openStream(feed2, args(a), { cursor });
  await until(() => second.events().length === 1);
  reopened.event(task.id, null, 'run.error', { reason: 'x' });
  await until(() => second.events().length === 2);
  second.controller.abort(); await second.done;
  assert.deepEqual(second.events().map(e => e.data.type), ['task.verifying', 'run.error']);
});

test('filtros: descendientes dinámicos, includeChildren=false y types', async t => {
  const { a, store, poll, args } = await fixture(t);
  const root = store.create(spec(a)), other = store.create(spec(a, 'otra'));
  const cursorTree = poll(args(a, { taskId: root.id })).cursor;
  const cursorNoKids = poll(args(a, { taskId: root.id, includeChildren: false })).cursor;
  const cursorTypes = poll(args(a, { types: ['task.verifying'] })).cursor;
  const child = store.transaction(() => store.insertTask(root.contract, { parentTaskId: root.id, parentRunId: null, childKey: 'k' }));
  const grandchild = store.transaction(() => store.insertTask(root.contract, { parentTaskId: child.id, parentRunId: null, childKey: 'g' }));
  store.event(root.id, null, 'task.running'); store.event(child.id, null, 'task.running'); store.event(grandchild.id, null, 'task.verifying'); store.event(other.id, null, 'task.running');
  const tree = poll(args(a, { taskId: root.id }), cursorTree).events;
  assert.deepEqual(tree.map(e => [e.data.taskId, e.data.type]), [
    [child.id, 'task.created'], [grandchild.id, 'task.created'], [root.id, 'task.running'], [child.id, 'task.running'], [grandchild.id, 'task.verifying']
  ]);
  assert.equal(tree.find(e => e.data.taskId === grandchild.id).data.parentTaskId, child.id);
  const solo = poll(args(a, { taskId: root.id, includeChildren: false }), cursorNoKids).events;
  assert.ok(solo.length === 1 && solo[0].data.taskId === root.id);
  const typed = poll(args(a, { types: ['task.verifying'] }), cursorTypes).events;
  assert.deepEqual(typed.map(e => e.data.taskId), [grandchild.id]);
});

test('cursor alterado, de otro filtro, ajeno al origen o futuro se rechaza; entradas inválidas también', async t => {
  const { root, a, b, store, feed, poll, args } = await fixture(t);
  store.create(spec(a));
  const cursor = poll(args(a)).cursor;
  const err = fn => reason(fn);
  assert.equal(err(() => poll(args(a), `${cursor.slice(0, -2)}AA`)).reason, 'invalid_cursor');
  assert.equal(err(() => poll(args(a), 'no-es-un-cursor!')).reason, 'invalid_cursor');
  assert.equal(err(() => poll(args(a), 12)).reason, 'invalid_cursor');
  assert.equal(err(() => poll(args(a, { types: ['task.running'] }), cursor)).reason, 'invalid_cursor');
  assert.equal(err(() => poll(args(b), cursor)).reason, 'invalid_cursor');
  const forged = JSON.parse(Buffer.from(cursor, 'base64url').toString()); forged.s += 5;
  assert.equal(err(() => poll(args(a), Buffer.from(JSON.stringify(forged)).toString('base64url'))).reason, 'invalid_cursor');
  const other = new Store(path.join(root, 'otro', 'phantom.sqlite')); t.after(() => other.close());
  assert.equal(err(() => new TaskActivityFeed(other).poll({ name: ACTIVITY_EVENT_NAME, arguments: args(a), cursor })).reason, 'invalid_cursor');
  for (const bad of [{ name: 'otro' }, { arguments: { workspace: 'relativo' } }, { arguments: { workspace: a, extra: 1 } }, { arguments: { workspace: a, types: ['task.nope'] } },
    { arguments: { workspace: a, taskId: '../x' } }, { arguments: { workspace: a, includeChildren: 'si' } }]) {
    const e = err(() => feed.poll({ name: ACTIVITY_EVENT_NAME, arguments: args(a), cursor: null, ...bad }));
    assert.ok(e instanceof ActivityError && e.reason === 'invalid_params' && e.code === -32602);
  }
});

test('límites: maxEvents pagina con hasMore, maxEvents/maxAgeMs inválidos fallan y maxAgeMs marca truncated', async t => {
  const { a, store, poll, args } = await fixture(t);
  const task = store.create(spec(a));
  const start = poll(args(a)).cursor;
  for (let i = 0; i < 5; i++) store.event(task.id, null, 'task.running');
  const p1 = poll(args(a), start, { maxEvents: 2 });
  assert.equal(p1.events.length, 2); assert.equal(p1.hasMore, true); assert.equal(p1.nextPollMs, 0);
  const p2 = poll(args(a), p1.cursor, { maxEvents: 2 }), p3 = poll(args(a), p2.cursor, { maxEvents: 2 });
  assert.deepEqual([p2.events.length, p3.events.length, p3.hasMore], [2, 1, false]);
  const all = [...p1.events, ...p2.events, ...p3.events].map(e => e.eventId);
  assert.equal(new Set(all).size, 5);
  for (const maxEvents of [0, 501, 1.5, '2']) assert.equal(reason(() => poll(args(a), start, { maxEvents })).reason, 'invalid_params');
  assert.equal(reason(() => poll(args(a), start, { maxAgeMs: -1 })).reason, 'invalid_params');
  await new Promise(r => setTimeout(r, 20));
  const aged = poll(args(a), start, { maxAgeMs: 1 });
  assert.deepEqual([aged.events.length, aged.truncated], [0, true]);
  assert.equal(poll(args(a), aged.cursor).events.length, 0);
});

test('cancelar termina el stream sin más envíos, repetir abort es inocuo y backpressure conserva el orden', async t => {
  const { a, store, feed, args } = await fixture(t);
  const task = store.create(spec(a));
  const order = []; let inFlight = 0, maxInFlight = 0;
  const send = async m => {
    inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise(r => setTimeout(r, 15));
    if (m.method === 'notifications/events/event') order.push(m.params.data.payload.reason);
    inFlight--;
  };
  const sub = openStream(feed, args(a), { send });
  await new Promise(r => setTimeout(r, 30));
  for (let i = 0; i < 6; i++) store.event(task.id, null, 'run.error', { reason: `r${i}` });
  await until(() => order.length === 6);
  assert.deepEqual(order, ['r0', 'r1', 'r2', 'r3', 'r4', 'r5']);
  assert.equal(maxInFlight, 1);
  sub.controller.abort(); sub.controller.abort();
  assert.deepEqual(await sub.done, {});
  const before = order.length;
  store.event(task.id, null, 'run.error', { reason: 'tarde' });
  await new Promise(r => setTimeout(r, 60));
  assert.equal(order.length, before);
  const aborted = new AbortController(); aborted.abort();
  assert.deepEqual(await feed.stream({ name: ACTIVITY_EVENT_NAME, arguments: args(a), cursor: null, requestId: 1, signal: aborted.signal, send: () => assert.fail('no debe enviar') }), {});
});

test('heartbeats periódicos y terminated si se revoca el acceso en la entrega', async t => {
  const { a, store, args } = await fixture(t);
  const task = store.create(spec(a));
  let allowed = true;
  const feed = new TaskActivityFeed(store, { pollIntervalMs: 10, authorize: () => allowed });
  const sub = openStream(feed, args(a));
  t.after(() => sub.controller.abort());
  await until(() => sub.messages.some(m => m.method === 'notifications/events/heartbeat'));
  allowed = false;
  store.event(task.id, null, 'task.running');
  assert.deepEqual(await sub.done, {});
  const last = sub.messages.at(-1);
  assert.equal(last.method, 'notifications/events/terminated');
  assert.equal(last.params.error.code, -32602);
  assert.equal(sub.events().length, 0);
});

test('payload: lista blanca, cierres sin integración inventada, texto acotado y tipos privados fuera', async t => {
  const { a, store, poll, args } = await fixture(t);
  const start = poll(args(a)).cursor;
  const task = store.create({ ...spec(a, `objetivo ${'x'.repeat(1000)}`), checks: [{ name: 'secreto', argv: [process.execPath, '-e', 'TOKEN=abc'] }] });
  store.event(task.id, null, 'action.intended', { file: '/etc/passwd', content: 'privado' });
  store.event(task.id, null, 'model.requested', { model: 'x/y' });
  store.event(task.id, null, 'task.completed', { reason: 'fallo en /home/usuario/proyecto/secreto.txt\nlinea', result: { snapshot: 's', files: ['/home/x'] }, apiKey: 'sk-123' });
  store.event(task.id, null, 'task.blocked', { reason: 'r' });
  store.event(task.id, null, 'run.error', { reason: 'y'.repeat(1000) });
  const { events } = poll(args(a), start);
  assert.deepEqual(events.map(e => e.data.type), ['task.created', 'task.completed', 'task.blocked', 'run.error']);
  const [created, done, blocked, error] = events.map(e => e.data.payload);
  assert.deepEqual(Object.keys(created).sort(), ['goal', 'kind', 'lane']);
  assert.equal(created.goal.length, 300);
  assert.deepEqual(done.closure, { execution: 'ended', acceptance: 'accepted', integration: 'not_recorded' });
  assert.deepEqual(blocked.closure, { execution: 'ended', acceptance: 'rejected', integration: 'not_recorded' });
  assert.equal(done.reason, 'fallo en <path> linea');
  assert.equal(error.reason.length, 300);
  const text = JSON.stringify(events);
  for (const leak of ['sk-123', 'privado', '/etc/passwd', '/home/', 'snapshot', 'apiKey', 'TOKEN', 'secreto', 'argv', a]) assert.ok(!text.includes(leak), leak);
  assert.ok(ACTIVITY_TYPES.includes('task.created') && !ACTIVITY_TYPES.includes('action.intended'));
});

const quota = (taskId, extra = {}) => ({
  state: 'waiting', taskId, from: { client: 'opencode', model: 'openai/gpt-6.2-sol' },
  to: null, notBefore: '2026-11-27T10:00:00.000Z', ...extra
});

test('quota.queue conserva el asiento del journal y la identidad del intento original', async t => {
  const { a, store, poll, args } = await fixture(t);
  const parent = store.create(spec(a));
  const task = store.transaction(() => store.insertTask(parent.contract, { parentTaskId: parent.id, childKey: 'quota' }));
  const run = store.begin(task.id, null, a);
  const filter = args(a, { taskId: parent.id, types: ['quota.queue'] });
  const { cursor } = poll(filter);
  const payload = quota(task.id, { attempt: 1 });
  store.event(task.id, run.id, 'quota.queue', payload);
  const row = store.eventsAfter(store.eventHead() - 1)[0];
  assert.deepEqual(JSON.parse(row.data), payload);
  assert.ok(activityDescriptor().payloadSchema.properties.type.enum.includes('quota.queue'));
  assert.deepEqual(poll(filter, cursor).events.map(e => e.data), [
    { taskId: task.id, runId: run.id, parentTaskId: parent.id, type: 'quota.queue', payload }
  ]);
});

test('quota.queue descarta filas inválidas y no expone datos extra ni referencias de otro proyecto', async t => {
  const { a, b, store, poll, args } = await fixture(t);
  const task = store.create(spec(a)), foreign = store.create(spec(b));
  const filter = args(a, { types: ['quota.queue'] });
  const { cursor } = poll(filter);
  for (const extra of [
    { state: 'done' }, { taskId: foreign.id }, { from: [] }, { to: { client: 'codex' } },
    { from: { client: 'opencode', model: '/tmp/secret' } }, { from: { client: 'opencode', model: 'openai/sk-example' } },
    { from: { client: 'opencode', model: 'prompt privado' } }, { from: { client: 'opencode', model: 'm'.repeat(301) } },
    { notBefore: '2026-02-30T12:15:00Z' }, { notBefore: 123 }
  ]) store.event(task.id, null, 'quota.queue', quota(task.id, extra));
  store.event(foreign.id, null, 'quota.queue', quota(foreign.id));
  const clean = quota(task.id, { to: { client: 'codex', model: 'gpt-6.2-sol' } });
  store.event(task.id, null, 'quota.queue', {
    ...clean, prompt: 'privado', nextTaskId: foreign.id, attempt: '1',
    from: { ...clean.from, apiKey: 'sk-hidden', path: '/tmp/secret' }, to: { ...clean.to, prompt: ['privado'] }
  });
  const replay = poll(filter, cursor, { maxEvents: 1 });
  assert.deepEqual(replay.events.map(e => e.data.payload), [clean]);
  assert.equal(replay.hasMore, false);
  assert.deepEqual(poll(filter, replay.cursor).events, []);
});

test('quota.queue llega desde otro proceso y replay conserva orden, sucesor e ids', async t => {
  const { root, a, store, feed, poll, args } = await fixture(t);
  const task = store.create(spec(a)), next = store.create(spec(a, 'sucesor'));
  const filter = args(a, { taskId: task.id, types: ['quota.queue'] });
  const { cursor } = poll(filter);
  const sub = openStream(feed, filter, { cursor });
  t.after(() => sub.controller.abort());
  await until(() => sub.messages.length >= 1);
  const route = { nextTaskId: next.id, to: { client: 'codex', model: 'gpt-6.2-sol' }, notBefore: null };
  const payloads = [quota(task.id), quota(task.id, { ...route, state: 'rerouted' }), quota(task.id, { ...route, state: 'resumed', attempt: 2 })];
  const script = path.join(root, 'quota-writer.mjs');
  await writeFile(script, `import { Store } from ${JSON.stringify(storeUrl)};
const store = new Store(process.argv[2]);
store.transaction(() => {
  for (const payload of JSON.parse(process.argv[3])) store.event(payload.taskId, null, 'quota.queue', payload);
});
store.close();`);
  const code = await new Promise((resolve, reject) => spawn(process.execPath, [script, store.file, JSON.stringify(payloads)], { stdio: 'inherit' }).on('error', reject).on('exit', resolve));
  assert.equal(code, 0);
  await until(() => sub.events().length >= 3);
  sub.controller.abort(); await sub.done;
  const seen = sub.events();
  assert.deepEqual(seen.map(e => e.data.payload), payloads);
  assert.deepEqual(seen.map(e => e.data.taskId), [task.id, task.id, task.id]);
  assert.equal(new Set(seen.map(e => e.eventId)).size, 3);
  assert.deepEqual(poll(filter, cursor).events.map(e => e.eventId), seen.map(e => e.eventId));
  assert.deepEqual(poll(filter, seen[0].cursor).events.map(e => e.eventId), seen.slice(1).map(e => e.eventId));
});
