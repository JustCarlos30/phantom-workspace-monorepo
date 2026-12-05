import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { stat, readFile, access } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { serveToolkitHttp, httpToken, httpEndpoint } from '../src/toolkit-http.mjs';
import { EVENTS_PROTOCOL } from '../src/events-mcp.mjs';
import { ACTIVITY_EVENT_NAME } from '../src/task-events.mjs';
import { cliFile } from '../src/package-info.mjs';

const INIT = { protocolVersion: '2025-06-18', clientInfo: { name: 'probe', version: '1' }, capabilities: {} };

async function server(t, options = {}) {
  const f = await fixture(t), data = path.join(f.home, 'state');
  const served = await serveToolkitHttp({ data, port: 0, ...options });
  t.after(() => served.close());
  return { f, data, served, token: await httpToken(data, { create: false }) };
}

// Cliente mínimo de Streamable HTTP: guarda la sesión y entiende respuestas JSON o SSE.
function client(url, token, { headers = {} } = {}) {
  let session, id = 0;
  const post = async (body, extra = {}) => {
    const res = await fetch(url, { method: 'POST', body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}`, ...(session ? { 'mcp-session-id': session } : {}), ...headers, ...extra } });
    session = res.headers.get('mcp-session-id') ?? session;
    return res;
  };
  const request = async (method, params) => { const res = await post({ jsonrpc: '2.0', id: ++id, method, ...(params ? { params } : {}) }); return { status: res.status, body: res.status === 202 ? null : await res.json() }; };
  return { post, request, get session() { return session; }, set session(value) { session = value; },
    initialize: (params = INIT) => request('initialize', params), call: async (name, args) => JSON.parse((await request('tools/call', { name, arguments: args })).body.result.content[0].text) };
}

// Petición con cabeceras arbitrarias (fetch no deja cambiar Host).
const raw = (url, { method = 'POST', headers = {}, body = '' } = {}) => new Promise((resolve, reject) => {
  const req = http.request(url, { method, headers }, res => { let text = ''; res.on('data', c => text += c); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text })); });
  req.on('error', reject); req.end(body);
});

test('un solo servidor HTTP atiende varias sesiones independientes con las herramientas del toolkit', async t => {
  const { f, served, token } = await server(t);
  const a = client(served.url, token), b = client(served.url, token);
  const init = await a.initialize();
  assert.equal(init.status, 200); assert.equal(init.body.result.serverInfo.name, 'phantom-harness');
  assert.ok(init.body.result.instructions.includes('Phantom toolkit'));
  await b.initialize();
  assert.ok(a.session && b.session && a.session !== b.session);
  assert.equal(served.sessions.size, 2);
  const tools = await a.request('tools/list');
  assert.ok(tools.body.result.tools.some(tool => tool.name === 'tasks'));
  f.store.create(f.spec);
  assert.equal((await a.call('tasks', { workspace: f.root, operation: 'list' })).total, 1);
  assert.equal((await b.call('tasks', { workspace: f.root, operation: 'list' })).total, 1);
  assert.equal((await a.post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  assert.equal((await a.request('ping')).body.result && true, true);
});

test('seguridad: token, Host, Origin, loopback, métodos y sesiones', async t => {
  const { data, served, token } = await server(t);
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: INIT });
  const json = { 'content-type': 'application/json' }, auth = { authorization: `Bearer ${token}` };
  assert.equal((await raw(served.url, { headers: json, body })).status, 401);
  assert.equal((await raw(served.url, { headers: { ...json, authorization: 'Bearer ' + 'x'.repeat(token.length) }, body })).status, 401);
  assert.equal((await raw(served.url, { headers: { ...json, ...auth, host: 'evil.example:80' }, body })).status, 403);
  assert.equal((await raw(served.url, { headers: { ...json, ...auth, origin: 'https://evil.example' }, body })).status, 403);
  assert.equal((await raw(served.url, { headers: { ...json, ...auth, origin: 'http://localhost:3000' }, body })).status, 200);
  assert.equal((await raw(served.url, { headers: { ...auth }, body })).status, 415);
  assert.equal((await raw(served.url, { method: 'GET', headers: auth })).status, 405);
  assert.equal((await raw(served.url.replace('/mcp', '/otro'), { headers: { ...json, ...auth }, body })).status, 404);
  assert.equal((await raw(served.url, { headers: { ...json, ...auth }, body: '{' })).status, 400);
  assert.equal((await raw(served.url, { headers: { ...json, ...auth }, body: JSON.stringify([{ jsonrpc: '2.0', id: 1, method: 'ping' }]) })).status, 400);
  assert.equal((await raw(served.url, { headers: { ...json, ...auth }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { x: 'y'.repeat(300000) } }) })).status, 413);
  const c = client(served.url, token);
  assert.equal((await c.request('ping')).status, 400, 'sin sesión');
  await c.initialize();
  const session = c.session;
  c.session = 'desconocida'; assert.equal((await c.request('ping')).status, 404);
  c.session = session; assert.equal((await c.request('ping')).status, 200);
  assert.equal((await raw(served.url, { method: 'DELETE', headers: { ...auth, 'mcp-session-id': session } })).status, 204);
  assert.equal((await c.request('ping')).status, 404, 'la sesión cerrada no vuelve');
  await assert.rejects(serveToolkitHttp({ data, port: 0, host: '0.0.0.0' }), /loopback/);
  const file = path.join(data, 'mcp-http.token');
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal(await httpToken(data), token, 'el token es estable');
});

test('?workspace= vincula la sesión a un proyecto y ?client= fija el cliente', async t => {
  const { f, served, token } = await server(t);
  const other = await fixture(t);
  const bound = client(httpEndpoint({ port: served.port, workspace: f.root, client: 'claude' }), token);
  await bound.initialize();
  const runtime = await bound.call('tasks', { operation: 'runtime' });
  assert.equal(runtime.client, 'claude'); assert.equal(runtime.boundWorkspace, f.root);
  assert.equal((await bound.call('tasks', { operation: 'list' })).total, 0, 'sin workspace usa el vinculado');
  const outside = await bound.request('tools/call', { name: 'tasks', arguments: { workspace: other.root, operation: 'list' } });
  assert.equal(outside.body.result.isError, true); assert.match(outside.body.result.content[0].text, /workspace_scope/);
  const free = client(served.url, token); await free.initialize();
  assert.equal((await free.call('tasks', { operation: 'runtime' })).boundWorkspace, null);
  const invalid = await client(httpEndpoint({ port: served.port, client: 'otro' }), token).initialize();
  assert.equal(invalid.status, 400);
});

test('events/stream responde por SSE, convive con tools/call y termina al desconectar', { timeout: 20000 }, async t => {
  const { f, served, token } = await server(t, { events: { heartbeatMs: 200, pollIntervalMs: 50 } });
  const c = client(served.url, token);
  await c.initialize({ ...INIT, protocolVersion: EVENTS_PROTOCOL });
  const abort = new AbortController();
  const res = await fetch(served.url, { method: 'POST', signal: abort.signal,
    headers: { 'content-type': 'application/json', accept: 'text/event-stream', authorization: `Bearer ${token}`, 'mcp-session-id': c.session },
    body: JSON.stringify({ jsonrpc: '2.0', id: 'stream-1', method: 'events/stream', params: { name: ACTIVITY_EVENT_NAME, arguments: { workspace: f.root }, cursor: null } }) });
  assert.equal(res.status, 200); assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const reader = res.body.getReader(), decoder = new TextDecoder(), notes = [];
  let buffer = '';
  const next = async () => {
    while (true) {
      const cut = buffer.indexOf('\n\n');
      if (cut >= 0) { const block = buffer.slice(0, cut); buffer = buffer.slice(cut + 2); const data = block.split('\n').find(l => l.startsWith('data: ')); if (data) return JSON.parse(data.slice(6)); continue; }
      const { value, done } = await reader.read(); if (done) return null; buffer += decoder.decode(value, { stream: true });
    }
  };
  notes.push(await next());
  assert.equal(notes[0].method, 'notifications/events/active');
  assert.equal(notes[0].params._meta['io.modelcontextprotocol/subscriptionId'], 'stream-1');
  // Mientras el stream sigue abierto, la misma sesión atiende otras peticiones.
  assert.equal((await c.call('tasks', { workspace: f.root, operation: 'list' })).total, 0);
  const session = served.sessions.get(c.session);
  assert.equal(session.pending.size, 1);
  abort.abort();
  const end = Date.now() + 5000;
  while (session.pending.size && Date.now() < end) await new Promise(r => setTimeout(r, 20));
  assert.equal(session.pending.size, 0, 'desconectar cancela el stream');
});

test('sesiones ociosas caducan y close() libera todo y borra el descubrimiento', async t => {
  const { data, served, token } = await server(t, { idleMs: 50 });
  const discovery = JSON.parse(await readFile(path.join(data, 'mcp-http.json'), 'utf8'));
  assert.equal(discovery.url, served.url); assert.equal(discovery.pid, process.pid);
  const c = client(served.url, token); await c.initialize();
  assert.equal(served.sessions.size, 1);
  const end = Date.now() + 3000;
  while (served.sessions.size && Date.now() < end) await new Promise(r => setTimeout(r, 25));
  assert.equal(served.sessions.size, 0);
  await served.close();
  await assert.rejects(access(path.join(data, 'mcp-http.json')));
});

test('CLI: phantom mcp --http sirve, informa la URL y termina limpio con SIGTERM', { timeout: 20000 }, async t => {
  const f = await fixture(t), data = path.join(f.home, 'state');
  const child = spawn(process.execPath, [cliFile, 'mcp', '--http', '--port', '0', '--data', data], { stdio: ['ignore', 'ignore', 'pipe'] });
  t.after(() => child.kill('SIGKILL'));
  const line = await new Promise((resolve, reject) => { createInterface({ input: child.stderr }).once('line', resolve); child.once('exit', code => reject(new Error(`salió ${code}`))); });
  const url = /en (http:\/\/\S+)/.exec(line)[1];
  const c = client(url, await httpToken(data, { create: false }));
  assert.equal((await c.initialize()).status, 200);
  const exited = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })));
  child.kill('SIGTERM');
  assert.deepEqual(await exited, { code: 0, signal: null });
  const bad = spawn(process.execPath, [cliFile, 'mcp', '--port', '1', '--data', data], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = ''; bad.stderr.on('data', c => stderr += c);
  assert.notEqual(await new Promise(resolve => bad.once('exit', resolve)), 0);
  assert.match(stderr, /--port y --host requieren --http/);
});
