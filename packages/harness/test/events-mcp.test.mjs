import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, realpath } from 'node:fs/promises';
import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { PassThrough, Writable } from 'node:stream';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { cliFile } from '../src/package-info.mjs';
import { Store } from '../src/store.mjs';
import { TaskActivityFeed, ACTIVITY_EVENT_NAME } from '../src/task-events.mjs';
import { EventsMcp, EVENTS_EXTENSION, EVENTS_PROTOCOL } from '../src/events-mcp.mjs';
import { serveToolkit } from '../src/toolkit-mcp.mjs';

const storeUrl = new URL('../src/store.mjs', import.meta.url).href;
const MODERN = { protocolVersion: EVENTS_PROTOCOL, clientInfo: { name: 'probe', version: '1' }, capabilities: {} };
const until = async (cond, ms = 8000) => { const end = Date.now() + ms; while (!cond()) { if (Date.now() > end) assert.fail('timeout esperando condición'); await new Promise(r => setTimeout(r, 20)); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function repo(root, name) {
  const dir = path.join(root, name);
  execFileSync('git', ['init', '-q', dir]);
  execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'init']);
  await writeFile(path.join(dir, 'a.txt'), 'a');
  return realpath(dir);
}
const spec = workspace => ({ goal: 'objetivo', lane: 'direct', workspace, scope: ['a.txt'], checks: [{ name: 'c', argv: [process.execPath, '-e', '0'] }] });

// Entorno temporal fuera del repo; todo se limpia (procesos hijos incluidos) al terminar la prueba.
async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'phantom-events-mcp-'));
  const a = await repo(root, 'a'), b = await repo(root, 'b'), data = path.join(root, 'data');
  await mkdir(data, { recursive: true });
  const children = new Set();
  const writer = path.join(root, 'writer.mjs');
  await writeFile(writer, `import { Store } from ${JSON.stringify(storeUrl)};
const [data, plan] = [process.argv[2], JSON.parse(process.argv[3])];
const store = new Store(data + '/phantom.sqlite'), out = [];
for (const step of plan) {
  if (step.create) out.push(store.create(step.create).id);
  else store.event(step.task, null, step.type, step.data ?? {});
}
store.close(); console.log(JSON.stringify(out));
`);
  // Otro proceso escribe en el Store compartido (el suscriptor no hace polling del LLM).
  const write = plan => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [writer, data, JSON.stringify(plan)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = ''; child.stdout.on('data', c => { out += c; }); child.stderr.on('data', c => { err += c; });
    child.once('exit', code => code === 0 ? resolve(JSON.parse(out)) : reject(new Error(err)));
  });
  const connect = (extra = []) => {
    const child = spawn(process.execPath, [cliFile, 'mcp', '--data', data, ...extra, '--client', 'codex'], { stdio: ['pipe', 'pipe', 'pipe'] });
    children.add(child);
    const waiters = new Map(), notes = []; let id = 0;
    const exited = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })));
    createInterface({ input: child.stdout }).on('line', line => {
      const message = JSON.parse(line);
      if (message.id !== undefined && message.id !== null && ('result' in message || 'error' in message)) { waiters.get(message.id)?.(message); waiters.delete(message.id); } else notes.push(message);
    });
    const raw = value => child.stdin.write(JSON.stringify(value) + '\n');
    const request = (method, params, rid = ++id) => new Promise(resolve => { waiters.set(rid, resolve); raw({ jsonrpc: '2.0', id: rid, method, params }); });
    const events = () => notes.filter(m => m.method === 'notifications/events/event').map(m => m.params);
    return { child, request, raw, notes, events, exited, nextId: () => ++id, end: () => child.stdin.end() };
  };
  t.after(async () => { for (const c of children) c.kill(); await rm(root, { recursive: true, force: true }); });
  return { root, a, b, data, write, connect };
}
const modern = async (f, extra) => { const c = f.connect(extra); const init = await c.request('initialize', MODERN); assert.equal(init.result.protocolVersion, EVENTS_PROTOCOL); return c; };
const activity = (workspace, extra = {}) => ({ name: ACTIVITY_EVENT_NAME, arguments: { workspace, ...extra } });

test('handshake 2025 conserva initialize/tools sin extensiones y events/* no cuenta como soporte', { timeout: 30000 }, async t => {
  const f = await fixture(t), c = f.connect();
  const init = await c.request('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'legacy', version: '1' }, capabilities: {} });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.deepEqual(init.result.capabilities, { tools: {} });
  assert.equal(init.result.resultType, undefined);
  const refused = await c.request('events/list');
  assert.equal(refused.error.code, -32601);
  assert.equal(refused.error.data.reason, 'events_not_negotiated');
  const tools = (await c.request('tools/list')).result;
  assert.equal(tools.resultType, undefined);
  assert.ok(tools.tools.length > 0 && tools.tools.every(tool => !tool.name.startsWith('events')));
  const runtime = await c.request('tools/call', { name: 'tasks', arguments: { operation: 'runtime' } });
  assert.equal(JSON.parse(runtime.result.content[0].text).client, 'codex');
});

test('initialize 2026-07-28 anuncia la extensión Events y resultType; server/discover negocia sin handshake', { timeout: 30000 }, async t => {
  const f = await fixture(t), c = f.connect();
  const init = await c.request('initialize', MODERN);
  assert.deepEqual(init.result.capabilities.extensions, { [EVENTS_EXTENSION]: {} });
  assert.ok(init.result.capabilities.tools);
  assert.equal(init.result.resultType, 'complete');
  assert.equal((await c.request('tools/list')).result.resultType, 'complete');
  const d = f.connect(), discovered = await d.request('server/discover', {});
  assert.equal(discovered.result.resultType, 'complete');
  assert.equal(Object.hasOwn(discovered.result, 'protocolVersion'), false);
  assert.ok(discovered.result.supportedVersions.includes(EVENTS_PROTOCOL) && discovered.result.supportedVersions.includes('2025-03-26'));
  assert.ok(discovered.result.capabilities.extensions[EVENTS_EXTENSION]);
  assert.equal(discovered.result._meta['io.modelcontextprotocol/serverInfo'].name, 'phantom-harness');
  assert.equal(discovered.result.ttlMs, 0);
  assert.equal(discovered.result.cacheScope, 'private');
  const list = (await d.request('events/list', {})).result;
  assert.equal(list.resultType, 'complete');
  assert.equal(list.events.length, 1);
  assert.equal(list.events[0].name, 'phantom.task.activity');
  assert.deepEqual(list.events[0].delivery, ['poll', 'push']);
  assert.ok(list.events[0].inputSchema && list.events[0].payloadSchema);
  assert.equal((await d.request('events/nope', {})).error.code, -32601);
});

test('events/poll: cursor null empieza ahora y otro proceso que escribe el Store aparece sin duplicados al reanudar', { timeout: 30000 }, async t => {
  const f = await fixture(t), c = await modern(f);
  const [task] = await f.write([{ create: spec(f.a) }]);
  const start = (await c.request('events/poll', { ...activity(f.a), cursor: null })).result;
  assert.deepEqual({ ...start, cursor: typeof start.cursor }, { resultType: 'complete', events: [], cursor: 'string', truncated: false, hasMore: false, nextPollMs: start.nextPollMs });
  await f.write([{ task, type: 'task.running' }, { task, type: 'task.verifying' }]);
  const first = (await c.request('events/poll', { ...activity(f.a), cursor: start.cursor, maxEvents: 1 })).result;
  assert.deepEqual(first.events.map(e => e.data.type), ['task.running']);
  assert.equal(first.hasMore, true);
  assert.equal(first.events[0].name, ACTIVITY_EVENT_NAME);
  assert.match(first.events[0].eventId, /\S/);
  const rest = (await c.request('events/poll', { ...activity(f.a), cursor: first.cursor })).result;
  assert.deepEqual(rest.events.map(e => e.data.type), ['task.verifying']);
  assert.notEqual(rest.events[0].eventId, first.events[0].eventId);
  assert.equal(rest.hasMore, false);
  assert.deepEqual((await c.request('events/poll', { ...activity(f.a), cursor: rest.cursor })).result.events, []);
});

test('events/stream: active primero, entrega commits de otro proceso, multiplexa tools/call y cancel termina sin responder', { timeout: 30000 }, async t => {
  const f = await fixture(t), c = await modern(f);
  const [task] = await f.write([{ create: spec(f.a) }]);
  const sid = c.nextId(), done = c.request('events/stream', { ...activity(f.a, { taskId: task }), cursor: null }, sid);
  await until(() => c.notes.some(m => m.method === 'notifications/events/active'));
  const active = c.notes.find(m => m.method === 'notifications/events/active').params;
  assert.equal(typeof active.cursor, 'string'); assert.equal(active.truncated, false); assert.equal(active.heartbeatMs, 15000);
  assert.equal(active.params, undefined);
  assert.equal(active._meta['io.modelcontextprotocol/subscriptionId'], sid);
  // El stream sigue abierto: tools/call y poll funcionan en paralelo.
  const runtime = await c.request('tools/call', { name: 'tasks', arguments: { operation: 'runtime' } });
  assert.equal(JSON.parse(runtime.result.content[0].text).client, 'codex');
  await f.write([{ task, type: 'task.running' }]);
  await until(() => c.events().length === 1);
  const event = c.events()[0];
  assert.equal(event.data.type, 'task.running'); assert.equal(event.data.taskId, task);
  assert.equal(event._meta['io.modelcontextprotocol/subscriptionId'], sid);
  assert.ok(event.cursor && event.eventId && event.timestamp);
  c.raw({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: sid } });
  const outcome = await Promise.race([done.then(() => 'responded'), sleep(500).then(() => 'silent')]);
  assert.equal(outcome, 'silent');
  await f.write([{ task, type: 'task.verifying' }]);
  await sleep(600);
  assert.equal(c.events().length, 1);
  assert.equal((await c.request('ping')).result.resultType, 'complete');
});

test('reconexión: un stream nuevo desde el último cursor reproduce lo perdido sin duplicar', { timeout: 30000 }, async t => {
  const f = await fixture(t), [task] = await f.write([{ create: spec(f.a) }]);
  const first = await modern(f);
  first.request('events/stream', { ...activity(f.a), cursor: null }, 1);
  await until(() => first.notes.some(m => m.method === 'notifications/events/active'));
  await f.write([{ task, type: 'task.running' }]);
  await until(() => first.events().length === 1);
  const resume = first.events()[0].cursor;
  first.child.kill();
  await first.exited;
  await f.write([{ task, type: 'task.verifying' }, { task, type: 'task.completed', data: { reason: 'ok' } }]);
  const second = await modern(f);
  second.request('events/stream', { ...activity(f.a), cursor: resume }, 1);
  await until(() => second.events().length === 2);
  await f.write([{ task, type: 'run.started' }]);
  await until(() => second.events().length === 3);
  assert.deepEqual(second.events().map(e => e.data.type), ['task.verifying', 'task.completed', 'run.started']);
  assert.equal(new Set(second.events().map(e => e.eventId)).size, 3);
  assert.ok(!second.events().some(e => e.eventId === first.events()[0].eventId));
});

test('errores: params inválidos, evento desconocido, cursor ajeno/alterado y workspace no autorizado', { timeout: 30000 }, async t => {
  const f = await fixture(t), c = await modern(f), plain = path.join(f.root, 'no-git');
  await mkdir(plain);
  const error = async (method, params) => (await c.request(method, params)).error;
  assert.equal((await error('events/poll', { name: 'otro.evento', arguments: { workspace: f.a }, cursor: null })).code, -32602);
  assert.equal((await error('events/poll', { name: ACTIVITY_EVENT_NAME, arguments: { workspace: 'relativa' }, cursor: null })).data.reason, 'invalid_params');
  assert.equal((await error('events/poll', { ...activity(f.a, { types: ['no.existe'] }), cursor: null })).code, -32602);
  assert.equal((await error('events/poll', { ...activity(f.a), cursor: null, maxEvents: 100000 })).code, -32602);
  assert.equal((await error('events/poll', 'texto')).code, -32602);
  assert.equal((await error('events/poll', { ...activity(plain), cursor: null })).data.reason, 'forbidden');
  const cursor = (await c.request('events/poll', { ...activity(f.a), cursor: null })).result.cursor;
  assert.equal((await error('events/poll', { ...activity(f.a), cursor: cursor.slice(0, -2) + 'AA' })).data.reason, 'invalid_cursor');
  assert.equal((await error('events/poll', { ...activity(f.a, { types: ['task.running'] }), cursor })).data.reason, 'invalid_cursor');
  assert.equal((await error('events/poll', { ...activity(f.b), cursor })).data.reason, 'invalid_cursor');
  assert.equal((await error('events/stream', { ...activity(f.a), cursor: 'basura' })).data.reason, 'invalid_cursor');
  assert.equal((await error('events/poll', { ...activity(f.a, { taskId: 'task_inexistente' }), cursor: null })).data.reason, 'not_found');
  assert.equal((await c.request('ping')).result.resultType, 'complete');
});

test('instalación vinculada: otro proyecto es forbidden, también en stream, y las tareas ajenas no se filtran', { timeout: 30000 }, async t => {
  const f = await fixture(t), [mine, foreign] = await f.write([{ create: spec(f.a) }, { create: spec(f.b) }]);
  const c = await modern(f, ['--workspace', f.a]);
  assert.equal((await c.request('events/poll', { ...activity(f.b), cursor: null })).error.data.reason, 'forbidden');
  assert.equal((await c.request('events/stream', { ...activity(f.b), cursor: null })).error.data.reason, 'forbidden');
  assert.equal((await c.request('events/poll', { ...activity(f.a, { taskId: foreign }), cursor: null })).error.data.reason, 'not_found');
  const start = (await c.request('events/poll', { ...activity(f.a), cursor: null })).result.cursor;
  await f.write([{ task: foreign, type: 'task.running' }, { task: mine, type: 'task.running' }]);
  const seen = (await c.request('events/poll', { ...activity(f.a), cursor: start })).result.events;
  assert.deepEqual(seen.map(e => e.data.taskId), [mine]);
});

test('ids de petición duplicados con un stream activo se rechazan y el stream sigue vivo', { timeout: 30000 }, async t => {
  const f = await fixture(t), c = await modern(f);
  c.request('events/stream', { ...activity(f.a), cursor: null }, 50);
  await until(() => c.notes.some(m => m.method === 'notifications/events/active'));
  const duplicate = await c.request('tools/call', { name: 'tasks', arguments: { operation: 'runtime' } }, 50);
  assert.equal(duplicate.error.code, -32600);
  const [task] = await f.write([{ create: spec(f.a) }]);
  await until(() => c.events().length === 1);
  assert.equal(c.events()[0].data.taskId, task);
});

test('cerrar stdin con streams activos termina el proceso limpiamente y sin respuestas tardías', { timeout: 30000 }, async t => {
  const f = await fixture(t), c = await modern(f);
  for (const rid of [1000, 1001]) c.request('events/stream', { ...activity(f.a), cursor: null }, rid);
  await until(() => c.notes.filter(m => m.method === 'notifications/events/active').length === 2);
  c.end();
  const result = await Promise.race([c.exited, sleep(8000).then(() => 'colgado')]);
  assert.deepEqual(result, { code: 0, signal: null });
});

test('payload acotado y seguro: sin campos privados, rutas ocultas y cierre sin integración inventada', { timeout: 30000 }, async t => {
  const f = await fixture(t), [task] = await f.write([{ create: spec(f.a) }]), c = await modern(f);
  const start = (await c.request('events/poll', { ...activity(f.a), cursor: null })).result.cursor;
  await f.write([
    { task, type: 'task.blocked', data: { reason: 'falló /home/secreto/proyecto/clave.txt ' + 'x'.repeat(2000), thinking: 'pensamiento privado', prompt: 'prompt interno', token: 'sk-123' } },
    { task, type: 'task.completed', data: { reason: 'ok' } },
    { task, type: 'tool.output', data: { text: 'salida cruda' } }
  ]);
  const { events } = (await c.request('events/poll', { ...activity(f.a), cursor: start })).result;
  assert.deepEqual(events.map(e => e.data.type), ['task.blocked', 'task.completed']);
  const text = JSON.stringify(events);
  for (const leak of ['pensamiento privado', 'prompt interno', 'sk-123', '/home/secreto', 'salida cruda']) assert.ok(!text.includes(leak), leak);
  assert.ok(events[0].data.payload.reason.includes('<path>') && events[0].data.payload.reason.length <= 300);
  assert.deepEqual(events[0].data.payload.closure, { execution: 'ended', acceptance: 'rejected', integration: 'not_recorded' });
  assert.deepEqual(events[1].data.payload.closure, { execution: 'ended', acceptance: 'accepted', integration: 'not_recorded' });
});

test('EventsMcp en proceso: límite de suscriptores, heartbeat y terminated al revocarse el acceso', { timeout: 30000 }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'phantom-events-unit-'));
  const a = await repo(root, 'a'), store = new Store(path.join(root, 'state', 'phantom.sqlite'));
  t.after(async () => { store.close(); await rm(root, { recursive: true, force: true }); });
  let allowed = true;
  const feed = new TaskActivityFeed(store, { pollIntervalMs: 10, authorize: () => allowed });
  const mcp = new EventsMcp({ feed, serverInfo: { name: 'x', version: '1' }, maxStreams: 1, heartbeatMs: 40 });
  mcp.discover();
  const open = (id, controller = new AbortController()) => {
    const messages = [];
    const done = mcp.handle({ jsonrpc: '2.0', id, method: 'events/stream', params: { ...activity(a), cursor: null } },
      { signal: controller.signal, send: m => { messages.push(m); }, base: () => null });
    return { messages, controller, done };
  };
  const one = open(1);
  await until(() => one.messages.length > 0);
  assert.equal(mcp.activeStreams, 1);
  const refused = await open(2).done;
  assert.equal(refused.error.code, -32001); assert.equal(refused.error.data.reason, 'too_many_subscriptions');
  await until(() => one.messages.some(m => m.method === 'notifications/events/heartbeat'));
  assert.equal(one.messages[0].jsonrpc, '2.0');
  const task = store.create(spec(a));
  store.event(task.id, null, 'task.running');
  allowed = false;
  store.event(task.id, null, 'task.verifying');
  assert.deepEqual(await one.done, { jsonrpc: '2.0', id: 1, result: {} });
  const last = one.messages.at(-1);
  assert.equal(last.method, 'notifications/events/terminated');
  assert.equal(last.params._meta['io.modelcontextprotocol/subscriptionId'], 1);
  assert.ok(!one.messages.some(m => m.method === 'notifications/events/event'));
  assert.equal(mcp.activeStreams, 0);
  allowed = true;
  const controller = new AbortController(), two = open(3, controller);
  await until(() => two.messages.length > 0);
  controller.abort();
  assert.equal(await two.done, null);
  assert.equal(mcp.activeStreams, 0);
});

test('backpressure: con la salida bloqueada el stream no acumula y cerrar la conexión lo libera', { timeout: 30000 }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'phantom-events-bp-'));
  const a = await repo(root, 'a'), data = path.join(root, 'data');
  await mkdir(data);
  const store = new Store(path.join(data, 'phantom.sqlite')), task = store.create(spec(a));
  t.after(async () => { store.close(); await rm(root, { recursive: true, force: true }); });
  let writes = 0;
  const input = new PassThrough(), output = new Writable({ highWaterMark: 1, write() { writes++; /* nunca confirma: salida bloqueada */ } });
  const served = serveToolkit({ data, client: 'codex', events: { pollIntervalMs: 10 } }, { input, output });
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'server/discover' }) + '\n');
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'events/stream', params: { ...activity(a), cursor: null } }) + '\n');
  await until(() => writes >= 1);
  await sleep(500);
  const buffered = output.writableLength;
  for (let i = 0; i < 100; i++) store.event(task.id, null, 'task.running');
  await sleep(500);
  assert.equal(output.writableLength, buffered, 'el stream no debe escribir mientras la salida no drena');
  input.end();
  const outcome = await Promise.race([served.then(() => 'cerrado'), sleep(8000).then(() => 'colgado')]);
  assert.equal(outcome, 'cerrado');
});
