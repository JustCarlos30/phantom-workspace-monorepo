import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, document, until } from './load.mjs';
const { connectHarness } = await loadModule('../src/main/harness.ts');
const { McpSession } = await loadModule('../src/main/mcp-session.ts');

function server(documents) {
  const docs = new Map(documents.map(d => [d.id, d])), events = [], calls = [];
  let active = 0, maxActive = 0, shows = 0;
  const state = { docs, calls, events, before: null, get maxActive() { return maxActive; }, get shows() { return shows; } };
  state.fetch = async (_url, request) => {
    if (request.method === 'DELETE') return new Response(null, { status: 204 });
    const message = JSON.parse(request.body); calls.push(message);
    await state.before?.(message, request);
    request.signal.throwIfAborted();
    let result;
    if (message.method === 'initialize') result = { serverInfo: { version: 'test' } };
    else if (message.method === 'notifications/initialized') return new Response(null, { status: 202 });
    else if (message.method === 'events/poll') {
      const after = message.params.cursor === null ? events.length : Number(message.params.cursor);
      result = { events: events.slice(after).map(id => ({ data: { taskId: id } })), cursor: String(events.length), hasMore: false, truncated: false, nextPollMs: 5 };
    } else {
      const args = message.params.arguments;
      if (args.operation === 'list') {
        const rows = [...docs.values()].reverse(), tasks = rows.slice(args.offset, args.offset + args.limit).map(d => ({ id: d.id }));
        result = { tasks, total: rows.length, offset: args.offset, truncated: args.offset + tasks.length < rows.length };
      } else {
        shows++; active++; maxActive = Math.max(active, maxActive);
        await new Promise(resolve => setTimeout(resolve, 1));
        active--; result = docs.get(args.id);
      }
      result = { content: [{ type: 'text', text: JSON.stringify(result) }] };
    }
    return Response.json({ jsonrpc: '2.0', id: message.id, result }, { headers: { 'mcp-session-id': 'test-session' } });
  };
  return state;
}
function start(t, backend, options = {}) {
  const states = [], replacements = [], batches = [];
  const connection = connectHarness({ status: s => states.push(s), replace: (tasks, status) => { replacements.push(tasks); states.push(status); }, tasks: tasks => batches.push(tasks) }, {
    locate: async () => ({ url: 'http://127.0.0.1/mcp', token: 'test', workspace: '/repo' }), fetch: backend.fetch, retryMs: 5, pollFloorMs: 5, ...options,
  });
  t.after(() => connection.stop());
  return { connection, states, replacements, batches };
}

test('carga más de 100 tareas, acota concurrencia y publica una sola foto reconciliada', async t => {
  const backend = server(Array.from({ length: 205 }, (_, i) => document(`task_${i}`)));
  let changed = false;
  backend.before = message => {
    if (!changed && message.method === 'tools/call' && message.params.arguments.operation === 'show') {
      changed = true; backend.docs.set('task_0', document('task_0', { status: 'expired' })); backend.events.push('task_0');
    }
  };
  const view = start(t, backend);
  await until(() => view.replacements.length);
  assert.equal(view.replacements.length, 1);
  assert.equal(view.replacements[0].length, 205);
  assert.equal(view.replacements[0].find(d => d.id === 'task_0').status, 'expired');
  assert.ok(backend.maxActive <= 6 && backend.maxActive > 1);
  assert.equal(view.states.at(-1).state, 'connected');
});

test('reconexión sustituye la colección, recupera tareas antiguas y retira las ausentes', async t => {
  const backend = server([document('old'), document('removed')]);
  const view = start(t, backend);
  await until(() => view.replacements.length === 1);
  let fail = true;
  backend.before = message => {
    if (fail && message.method === 'events/poll') {
      fail = false;
      backend.docs.delete('removed'); backend.docs.set('old', document('old', { status: 'superseded' }));
      throw new Error('connection lost');
    }
  };
  await until(() => view.replacements.length === 2);
  assert.deepEqual(view.replacements[1].map(d => [d.id, d.status]), [['old', 'superseded']]);
  assert.ok(view.states.some(s => s.state === 'off'));
});

test('datos incompatibles bloquean la foto en vez de inventar una tarea blocked', async t => {
  const backend = server([document('a', { status: 'nuevo-estado-desconocido' })]);
  const view = start(t, backend, { retryMs: 1000 });
  await until(() => view.states.some(s => s.state === 'off'));
  assert.equal(view.replacements.length, 0);
});

test('el controlador perdido se revalida aunque no se escriba un evento', async t => {
  const backend = server([document('a', { status: 'running', controller: 'alive' })]);
  const view = start(t, backend, { refreshMs: 5 });
  await until(() => view.replacements.length);
  backend.docs.set('a', document('a', { status: 'running', controller: 'gone' }));
  await until(() => view.batches.some(batch => batch.some(d => d.controller === 'gone')));
  assert.equal(backend.events.length, 0);
});

test('detener cancela una petición colgada y no publica después de cerrar', async t => {
  const backend = server([document('a')]);
  let started = false, aborted = false;
  backend.before = (message, request) => {
    if (message.method !== 'events/poll') return;
    started = true;
    return new Promise((_, reject) => request.signal.addEventListener('abort', () => { aborted = true; reject(request.signal.reason); }, { once: true }));
  };
  const view = start(t, backend);
  await until(() => started);
  await view.connection.stop();
  const count = view.states.length;
  assert.equal(aborted, true); assert.equal(view.replacements.length, 0);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(view.states.length, count);
});

test('el timeout de transporte cubre la petición y la lectura del cuerpo', async () => {
  // El temporizador de AbortSignal no mantiene por sí solo el proceso de Node vivo.
  const keepAlive = setTimeout(() => {}, 1000);
  try {
    const session = new McpSession('http://127.0.0.1/mcp', 'token', new AbortController().signal, 10, async (_url, request) =>
      new Response(new ReadableStream({ start(controller) { request.signal.addEventListener('abort', () => controller.error(request.signal.reason), { once: true }); } })));
    await assert.rejects(session.request('initialize', {}), /timeout/i);
  } finally { clearTimeout(keepAlive); }
});

test('el transporte rechaza destinos externos y respuestas HTTP fallidas', async () => {
  assert.throws(() => new McpSession('https://example.com/mcp', 'secret', new AbortController().signal), /loopback/);
  const session = new McpSession('http://localhost/mcp', 'token', new AbortController().signal, 100, async () => new Response('no autorizado', { status: 401 }));
  await assert.rejects(session.request('x', {}), /HTTP 401/);
});
