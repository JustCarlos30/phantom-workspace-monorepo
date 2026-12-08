// Regresión de rendimiento, sin tiempos: cuántas llamadas al host cuesta cada cosa que pasa, cuánto de la foto
// cruza por IPC y cuántas sesiones cambian de identidad (las que la mesa vuelve a pintar).
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadModule, until } from './load.mjs';
const { WorkspaceController } = await loadModule('../src/main/workspace.ts');
const { snapshotDelta, applyWorkspaceDelta, emptyDelta } = await loadModule('../src/shared/workspace-delta.ts');
const { createWorkspaceSource } = await loadModule('../src/renderer/data/workspace.ts');

const SESSIONS = 12;
const thread = id => [{ id: `${id}-u`, role: 'user', parts: [{ type: 'text', text: 'pedido' }] }, { id: `${id}-r`, role: 'assistant', status: 'done', parts: [{ type: 'tool', id: `${id}-t`, name: 'Bash', detail: 'ls', status: 'done', output: 'x'.repeat(4000) }, { type: 'text', text: 'hecho' }] }];

async function host(t) {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-incremental-')), socketPath = path.join(home, 'host.sock'), project = path.join(home, 'repo');
  execFileSync('git', ['init', '-q', '-b', 'main', project]);
  execFileSync('git', ['-c', 'user.name=prueba', '-c', 'user.email=prueba@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'inicio'], { cwd: project });
  const ids = Array.from({ length: SESSIONS }, (_, index) => `s${index}`);
  const chats = Object.fromEntries(ids.map(id => [id, { provider: 'claude', running: false, model: null, reasoning: {}, mode: 'ask', operation: null, meta: {}, messages: thread(id), queue: [] }]));
  const nodes = ids.map((id, index) => ({ id, title: `Sesión ${index}`, type: 'terminal', x: index * 600, y: 0, width: 560, height: 520, data: { chat: { provider: 'claude' } } }));
  const calls = [], peers = new Set();
  let hold;
  const answer = ({ method, payload }) => {
    // La lista de proyectos recientes (`state.get` sin proyecto) va por su cuenta y no es de esta cuenta.
    if (method !== 'state.get' || payload.workspaceId) calls.push(method === 'chat.get' ? `chat.get:${payload.nodeId}` : method);
    if (method === 'workspace.open') return { id: 'w', name: 'repo', canonicalPath: payload.path, nodes: [] };
    if (method === 'state.get') return { workspaces: [{ id: 'w', name: 'repo', canonicalPath: project, nodes }] };
    if (method === 'chat.get') return structuredClone(chats[payload.nodeId]);
    if (method === 'agent.traces.list' || method === 'phantom.controllers') return { items: [] };
    if (method === 'providers.list') return { providers: [{ id: 'claude', enabled: true }] };
    if (method === 'chat.models') return { items: [{ id: 'sonnet' }] };
    if (method === 'chat.send') { chats[payload.nodeId].messages.push({ id: `${payload.nodeId}-u2`, role: 'user', parts: [{ type: 'text', text: payload.text }] }); chats[payload.nodeId].running = true; return { ok: true }; }
    throw new Error(`Método inesperado: ${method}`);
  };
  const server = net.createServer(socket => {
    peers.add(socket); socket.once('close', () => peers.delete(socket));
    let buffer = '';
    socket.on('data', data => {
      buffer += data; let at;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const message = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1);
        let reply; try { reply = { id: message.id, result: answer(message) }; } catch (error) { reply = { id: message.id, error: { message: error.message } }; }
        const send = () => socket.write(`${JSON.stringify(reply)}\n`);
        // `hold`: la respuesta de un `chat.get` se retiene para probar qué pasa si llega un evento entretanto.
        if (hold && message.method === 'chat.get') hold.push(send); else send();
      }
    });
  });
  await new Promise(resolve => server.listen(socketPath, resolve));
  const previous = process.env.PHANTOM_HOST_SOCKET; process.env.PHANTOM_HOST_SOCKET = socketPath;
  const photos = [];
  const controller = new WorkspaceController(next => photos.push(next), async () => {});
  t.after(async () => {
    controller.close(); if (previous === undefined) delete process.env.PHANTOM_HOST_SOCKET; else process.env.PHANTOM_HOST_SOCKET = previous;
    for (const peer of peers) peer.destroy(); await new Promise(resolve => server.close(resolve)); await rm(home, { recursive: true, force: true });
  });
  const emit = event => { for (const peer of peers) peer.write(`${JSON.stringify({ event: { workspaceId: 'w', ...event } })}\n`); };
  const settle = async () => { let seen = -1; while (seen !== calls.length + photos.length) { seen = calls.length + photos.length; await new Promise(resolve => setTimeout(resolve, 120)); } };
  await controller.open(project); await settle();
  return { controller, project, chats, nodes, calls, photos, emit, settle, state: () => photos.at(-1), holdChats: () => { hold = []; return () => { const sends = hold; hold = undefined; for (const send of sends) send(); }; } };
}
const only = (calls, name) => calls.filter(call => call.startsWith(name));
// Qué se pidió, sin el orden entre llamadas que van a la vez. `phantom.controllers` acompaña a cada lectura del estado.
const asked = calls => [...calls].sort();

test('un chat.update no cuesta llamadas al host y solo cambia su sesión; el delta del host añade texto', async t => {
  const h = await host(t);
  assert.equal(only(h.calls, 'chat.get').length, SESSIONS, 'al abrir, una lectura por conversación');
  assert.equal(only(h.calls, 'state.get').length, 1);
  const before = h.state(), from = h.calls.length, photos = h.photos.length;
  const reply = { id: 's3-r2', role: 'assistant', status: 'streaming', parts: [{ type: 'text', text: 'Empiezo' }] };
  h.emit({ type: 'chat.update', nodeId: 's3', provider: 'claude', running: true, meta: {}, revision: 1, messages: [{ id: 's3-u2', role: 'user', parts: [{ type: 'text', text: 'sigue' }] }, reply], queue: [] });
  await until(() => h.state().sessions[3].chat.messages.length === 4);
  for (let rev = 1; rev <= 5; rev++) h.emit({ type: 'chat.update', nodeId: 's3', provider: 'claude', running: true, meta: {}, messages: [], delta: { id: 's3-r2', from: rev, rev: rev + 1, fields: { role: 'assistant', status: 'streaming' }, length: 1, parts: [{ i: 0, append: ` ${rev}` }] } });
  await until(() => h.state().sessions[3].chat.messages.at(-1).parts[0].text === 'Empiezo 1 2 3 4 5');
  await h.settle();
  assert.deepEqual(h.calls.slice(from), [], '0 llamadas al host por evento de conversación');
  const after = h.state();
  assert.equal(after.sessions[3].chat.running, true);
  for (const index of after.sessions.keys()) if (index !== 3) assert.equal(after.sessions[index], before.sessions[index], 'las demás sesiones son el mismo documento');
  assert.equal(after.sessions[3].chat.messages[0], before.sessions[3].chat.messages[0], 'los mensajes anteriores también');
  assert.ok(h.photos.length - photos <= 6, 'las fotos se agrupan: no más de una por evento');
  // La conversación del coordinador y las de otro proyecto no son de esta foto.
  const quiet = h.photos.length;
  h.emit({ type: 'chat.update', nodeId: 'phantom:w', provider: 'claude', running: true, messages: [] });
  h.emit({ type: 'chat.update', workspaceId: 'otro', nodeId: 's3', provider: 'claude', running: false, messages: [] });
  await h.settle();
  assert.equal(h.photos.length, quiet); assert.deepEqual(h.calls.slice(from), []);
});

test('state.changed lee el estado una vez y solo la conversación cuyo nodo cambió; una orden, solo la suya', async t => {
  const h = await host(t);
  let from = h.calls.length;
  h.nodes[2].x += 40;
  h.emit({ type: 'state.changed' });
  await h.settle();
  assert.deepEqual(asked(h.calls.slice(from)), ['phantom.controllers', 'state.get'], 'mover un nodo no relee conversaciones ni trazas');
  assert.equal(h.state().layout.sessions.s2.x, h.nodes[2].x);

  from = h.calls.length;
  h.nodes[5].data = { chat: { provider: 'claude', models: { claude: 'opus' } } }; h.chats.s5.model = 'opus';
  h.nodes[7].title = 'Otro nombre';
  h.emit({ type: 'state.changed' });
  await until(() => h.state().sessions[5].chat.model === 'opus');
  await h.settle();
  assert.deepEqual(asked(h.calls.slice(from)), ['chat.get:s5', 'phantom.controllers', 'state.get']);
  assert.equal(h.state().sessions[7].title, 'Otro nombre');

  from = h.calls.length;
  h.emit({ type: 'agent.traces.changed' });
  await h.settle();
  assert.deepEqual(asked(h.calls.slice(from)), ['agent.traces.list', 'phantom.controllers', 'state.get']);

  from = h.calls.length;
  const before = h.state();
  await h.controller.command('s1', { type: 'send', text: 'hola' });
  assert.deepEqual(asked(h.calls.slice(from)), ['chat.get:s1', 'chat.send', 'phantom.controllers', 'state.get'], 'la orden se confirma releyendo su conversación, no todas');
  assert.equal(h.state().sessions[1].chat.messages.at(-1).parts[0].text, 'hola');
  assert.equal(h.state().sessions[0], before.sessions[0]);

  // Fin de un turno: el estado se lee una vez (encargos a Phantom). Cambio de operación: se lee esa conversación.
  from = h.calls.length;
  h.chats.s1.running = false;
  h.emit({ type: 'chat.update', nodeId: 's1', provider: 'claude', running: false, operation: null, meta: {}, messages: [] });
  await until(() => !h.state().sessions[1].chat.running);
  await h.settle();
  assert.deepEqual(asked(h.calls.slice(from)), ['phantom.controllers', 'state.get']);
  from = h.calls.length;
  h.chats.s1.operation = 'compact';
  h.emit({ type: 'chat.update', nodeId: 's1', provider: 'claude', running: false, operation: 'compact', meta: {}, messages: [] });
  await until(() => h.state().sessions[1].chat.operation === 'compact');
  await h.settle();
  assert.deepEqual(h.calls.slice(from), ['chat.get:s1']);

  // Una conversación reiniciada (o que cambia de proveedor) no se puede seguir por eventos: se lee esa.
  from = h.calls.length;
  h.chats.s4.messages = [];
  h.emit({ type: 'chat.update', nodeId: 's4', provider: 'claude', running: false, reset: true, meta: {}, messages: [] });
  await until(() => h.state().sessions[4].chat.messages.length === 0);
  await h.settle();
  assert.deepEqual(h.calls.slice(from), ['chat.get:s4']);
});

test('un evento que llega mientras se lee su conversación no se pierde: se vuelve a leer', async t => {
  const h = await host(t);
  const from = h.calls.length, release = h.holdChats();
  h.emit({ type: 'chat.update', nodeId: 's6', provider: 'claude', running: false, reset: true, meta: {}, messages: [] });
  await until(() => h.calls.length === from + 1);
  // El host ya contestó (con lo de antes) y después cambió: la respuesta en vuelo es más vieja que este evento.
  h.chats.s6.messages.push({ id: 's6-u9', role: 'user', parts: [{ type: 'text', text: 'tarde' }] });
  h.emit({ type: 'chat.update', nodeId: 's6', provider: 'claude', running: true, meta: {}, messages: [{ id: 's6-u9', role: 'user', parts: [{ type: 'text', text: 'tarde' }] }] });
  await new Promise(resolve => setTimeout(resolve, 30));
  release();
  await h.settle();
  assert.deepEqual(h.calls.slice(from), ['chat.get:s6', 'chat.get:s6']);
  assert.equal(h.state().sessions[6].chat.messages.at(-1).id, 's6-u9');
});

test('por IPC viaja solo lo que cambió y la mesa recibe las mismas sesiones salvo la que cambia', async t => {
  const h = await host(t);
  // El main manda incrementos; la ventana los recompone (con una copia, como hace el IPC) y los da a la fuente.
  let sent, window_, bytes = [];
  const wire = state => { const delta = snapshotDelta(sent, state); sent = state; const copy = structuredClone(delta); bytes.push(JSON.stringify(copy).length); return copy; };
  const first = wire(h.state());
  assert.equal(first.base, null); assert.equal(first.sessions.length, SESSIONS);
  let step, shown = [];
  const source = createWorkspaceSource({
    limits: { onUpdate: () => () => {}, snapshot: async () => null },
    harness: { onUpdate: () => () => {}, snapshot: async () => ({ protocol: 1, revision: 0, status: { state: 'connecting' }, tasks: [], replace: true }) },
    workspace: { onDelta: fn => { step = fn; return () => {}; }, snapshot: async () => structuredClone(h.state()) },
  });
  const off = source.connect({ tasks() {}, harness() {}, patchSession() {}, deliverReview() {}, reviewOf: () => undefined, workspace: (_project, sessions) => shown.push(sessions) });
  t.after(off);
  await until(() => shown.length === 1);
  window_ = applyWorkspaceDelta(undefined, first);
  assert.deepEqual(window_, h.state());

  h.emit({ type: 'chat.update', nodeId: 's9', provider: 'claude', running: true, meta: {}, revision: 1, messages: [{ id: 's9-r', role: 'assistant', status: 'streaming', parts: [...thread('s9')[1].parts, { type: 'text', text: ' y sigo' }] }], queue: [] });
  await until(() => h.state().sessions[9].chat.running);
  const delta = wire(h.state());
  assert.equal(delta.sessions.length, 1); assert.equal(delta.sessions[0].id, 's9'); assert.equal(delta.order, undefined);
  assert.equal(delta.sessions[0].keep, 1, 'el primer mensaje no viaja');
  assert.equal(delta.sessions[0].parts, 2, 'ni las partes del mensaje que siguen igual');
  assert.deepEqual(delta.sessions[0].messages[0].parts, [{ type: 'text', text: ' y sigo' }]);
  assert.ok(bytes.at(-1) < bytes[0] / 20, `el incremento (${bytes.at(-1)} B) es una fracción de la foto (${bytes[0]} B)`);
  const next = applyWorkspaceDelta(window_, delta);
  assert.deepEqual(next, h.state());
  for (const index of next.sessions.keys()) if (index !== 9) assert.equal(next.sessions[index], window_.sessions[index]);
  assert.equal(applyWorkspaceDelta(undefined, delta), null, 'sin la foto base no se inventa nada');
  assert.equal(applyWorkspaceDelta({ ...window_, revision: window_.revision - 1 }, delta), null);
  assert.equal(emptyDelta(snapshotDelta(sent, { ...sent, revision: sent.revision + 1 })), true);

  // La fuente: una foto antigua no pisa la nueva, y de las doce sesiones solo una llega como objeto nuevo.
  step(delta);
  assert.equal(shown.length, 2);
  const changed = shown[1].filter((session, index) => session !== shown[0][index]);
  assert.deepEqual(changed.map(session => session.id), ['s9']);
  assert.equal(shown[1][9].messages[0], shown[0][9].messages[0], 'los mensajes que no cambian son los mismos');
  assert.equal(shown[1][9].messages[1].parts[0], shown[0][9].messages[1].parts[0], 'y sus partes');
  step(first); step(delta);
  assert.equal(shown.length, 2, 'un incremento ya aplicado o más viejo se ignora');
  // Un incremento que no encaja (se perdió el anterior) hace pedir la foto entera, que ya trae lo último.
  h.emit({ type: 'chat.update', nodeId: 's9', provider: 'claude', running: false, meta: {}, revision: 2, messages: [{ id: 's9-r', role: 'assistant', status: 'done', parts: thread('s9')[1].parts }], queue: [] });
  await until(() => !h.state().sessions[9].chat.running);
  wire(h.state());
  h.emit({ type: 'chat.update', nodeId: 's2', provider: 'claude', running: true, meta: {}, messages: [], queue: [] });
  await until(() => h.state().sessions[2].chat.running);
  step(wire(h.state()));
  await until(() => shown.length === 3);
  assert.equal(shown[2][9].running, false); assert.equal(shown[2][2].running, true);
});
