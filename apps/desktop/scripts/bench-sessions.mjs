// Medición de la lectura de sesiones: qué le cuesta al main seguir un proyecto (RPC, bytes del host, lo que
// cruza por IPC) y a la fuente del renderer convertirlo. No arranca Electron ni gasta modelos.
//
//   node scripts/bench-sessions.mjs real [índice|id]     host real de quien lo corre, SOLO LECTURA
//   PHANTOM_E2E_HOST_ROOT=<checkout del host> node scripts/bench-sessions.mjs synthetic 50
//
// «real»: un proxy local deja pasar únicamente lecturas (`state.get`, `chat.get`, `agent.traces.list`,
// `reference.list`) y contesta él mismo `workspace.open` con lo que ya publica `state.get`: nada se escribe.
// «synthetic»: un host aislado en una carpeta temporal con N sesiones largas sembradas en `chats.json`.
// El streaming se inyecta en el proxy con el mismo formato del host (`chat.update` completo y con `delta`).
import net from 'node:net';
import v8 from 'node:v8';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';

const [mode = 'real', arg] = process.argv.slice(2);
const READS = new Set(['state.get', 'chat.get', 'agent.traces.list', 'reference.list']);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const kb = bytes => +(bytes / 1024).toFixed(1);

import { syntheticHost } from './bench-host.mjs';

/* ---------- Proxy que cuenta, y que en modo real solo deja leer ---------- */
function upstream(socketPath, onEvent) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(socketPath), pending = new Map(); let buffer = '';
    socket.setEncoding('utf8'); socket.once('error', reject);
    socket.on('data', chunk => {
      buffer += chunk; let at;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, at); buffer = buffer.slice(at + 1);
        const message = JSON.parse(line);
        if (message.event) onEvent(message.event); else pending.get(message.id)?.(message, Buffer.byteLength(line)); pending.delete(message.id);
      }
    });
    socket.once('connect', () => resolve({ request: (method, payload) => new Promise(done => { const id = randomUUID(); pending.set(id, (message, bytes) => done({ message, bytes })); socket.write(`${JSON.stringify({ id, method, payload })}\n`); }), close: () => socket.destroy() }));
  });
}

async function proxy(target, readOnly) {
  const stats = { rpc: {}, bytes: 0, pending: 0, last: performance.now() };
  const peers = new Set();
  const up = await upstream(target, event => { for (const peer of peers) peer.write(`${JSON.stringify({ event })}\n`); });
  const local = async (method, payload) => {
    if (!readOnly || READS.has(method)) return undefined;
    if (method === 'workspace.open') {
      const { message } = await up.request('state.get', {});
      const found = message.result.workspaces.find(item => item.canonicalPath === payload.path);
      return found ? { result: found } : { error: { message: 'El proyecto no está en el host (el banco no lo abre: solo lee)' } };
    }
    if (method === 'providers.list') return { result: { providers: [] } };
    return { error: { message: `El banco solo lee: ${method} no se envía al host` } };
  };
  const dir = await mkdtemp(path.join(tmpdir(), 'phantom-bench-proxy-')), socketPath = path.join(dir, 'host.sock');
  const server = net.createServer(socket => {
    peers.add(socket); socket.once('close', () => peers.delete(socket)); socket.on('error', () => {});
    let buffer = '';
    socket.on('data', chunk => {
      buffer += chunk; let at;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const request = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1);
        stats.rpc[request.method] = (stats.rpc[request.method] ?? 0) + 1; stats.pending += 1;
        void (async () => {
          const own = await local(request.method, request.payload ?? {});
          const reply = own ?? (await up.request(request.method, request.payload ?? {})).message;
          const line = `${JSON.stringify({ id: request.id, ...(reply.error ? { error: reply.error } : { result: reply.result }) })}\n`;
          stats.bytes += Buffer.byteLength(line); stats.pending -= 1; stats.last = performance.now();
          if (!socket.destroyed) socket.write(line);
        })();
      }
    });
  });
  await new Promise(resolve => server.listen(socketPath, resolve));
  return {
    socketPath, stats,
    emit(event) { stats.last = performance.now(); for (const peer of peers) peer.write(`${JSON.stringify({ event })}\n`); },
    read: (method, payload) => up.request(method, payload).then(reply => reply.message.result),
    async close() { up.close(); for (const peer of peers) peer.destroy(); await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }); },
  };
}

/* ---------- La medición ---------- */
const { loadModule } = await import('../test/load.mjs');
const env = mode === 'synthetic' ? await syntheticHost(Number(arg ?? 50)) : { socket: process.env.PHANTOM_HOST_SOCKET || path.join(process.env.XDG_STATE_HOME || path.join(homedir(), '.local', 'state'), 'phantom-workspace', 'host.sock'), readOnly: true, close: async () => {} };
const link = await proxy(env.socket, env.readOnly);
let projectPath = env.project;
if (mode === 'real') {
  const state = await link.read('state.get', {});
  const chats = workspace => workspace.nodes.filter(node => node.data?.chat?.provider).length;
  const chosen = arg === undefined ? [...state.workspaces].sort((a, b) => chats(b) - chats(a) || b.nodes.length - a.nodes.length)[0] : state.workspaces[Number(arg)] ?? state.workspaces.find(item => item.id === arg);
  if (!chosen) throw new Error('Ese proyecto no está en el host');
  projectPath = chosen.canonicalPath;
  console.log(`Host real (solo lectura): ${state.workspaces.length} proyectos; se mide el de ${chosen.nodes.length} nodos y ${chats(chosen)} conversaciones`);
}
process.env.PHANTOM_HOST_SOCKET = link.socketPath;
// `PHANTOM_BENCH_SRC`: la carpeta `apps/desktop` de otro checkout, para comparar versiones con el mismo banco.
const SRC = process.env.PHANTOM_BENCH_SRC ? path.resolve(process.env.PHANTOM_BENCH_SRC) : fileURLToPath(new URL('..', import.meta.url));
const { WorkspaceController } = await loadModule(path.join(SRC, 'src/main/workspace.ts'));
const delta = existsSync(path.join(SRC, 'src/shared/workspace-delta.ts')) ? await loadModule(path.join(SRC, 'src/shared/workspace-delta.ts')) : undefined;
const { createWorkspaceSource } = await loadModule(path.join(SRC, 'src/renderer/data/workspace.ts'));
const hostRoot = process.env.PHANTOM_E2E_HOST_ROOT;
const codec = hostRoot ? await import(pathToFileURL(path.join(hostRoot, 'shared/chat-delta.mjs'))) : undefined;

// Lo que cruza por IPC es lo que el main le manda a la ventana; su tamaño se mide con el mismo algoritmo
// (clonado estructurado de V8). La ventana lo recibe ya copiado: aquí se copia igual antes de dárselo a la fuente.
const ipc = { publishes: 0, bytes: 0, serializeMs: 0, sourceMs: 0, changed: 0 };
let deliver, deliverDelta, sent, controller, state, lastSessions = new Map();
const source = createWorkspaceSource({
  limits: { onUpdate: () => () => {}, snapshot: async () => null },
  harness: { onUpdate: () => () => {}, snapshot: async () => ({ protocol: 1, revision: 0, status: { state: 'connecting' }, tasks: [], replace: true }) },
  workspace: { onUpdate: fn => { deliver = fn; return () => {}; }, ...(delta ? { onDelta: fn => { deliverDelta = fn; return () => {}; } } : {}), snapshot: async () => { await null; return v8.deserialize(v8.serialize(controller.snapshot())); } },
});
source.connect({ tasks() {}, harness() {}, patchSession() {}, deliverReview() {}, reviewOf: () => undefined, workspace: (_project, sessions) => {
  const next = new Map(sessions.map(session => [session.id, session]));
  for (const [id, session] of next) if (lastSessions.get(id) !== session) ipc.changed += 1;
  lastSessions = next;
} });
controller = new WorkspaceController(next => {
  state = next;
  const payload = delta ? delta.snapshotDelta(sent, next) : next;
  sent = next;
  const t0 = performance.now(); const wire = v8.serialize(payload); const t1 = performance.now();
  const arrived = v8.deserialize(wire);
  const t2 = performance.now(); (delta ? deliverDelta : deliver)(arrived); const t3 = performance.now();
  ipc.publishes += 1; ipc.bytes += wire.byteLength; ipc.serializeMs += t1 - t0; ipc.sourceMs += t3 - t2;
}, async () => {});

let lag = 0, tick = performance.now();
const lagTimer = setInterval(() => { const now = performance.now(); lag = Math.max(lag, now - tick - 10); tick = now; }, 10);
const reset = () => { link.stats.rpc = {}; link.stats.bytes = 0; Object.assign(ipc, { publishes: 0, bytes: 0, serializeMs: 0, sourceMs: 0, changed: 0 }); lag = 0; tick = performance.now(); };
const quiet = async (ms = 250) => { for (;;) { await wait(20); if (link.stats.pending === 0 && performance.now() - link.stats.last > ms) return; } };
const rpcTotal = () => Object.values(link.stats.rpc).reduce((sum, value) => sum + value, 0);
const report = (name, ms, events = 1) => {
  const row = { fase: name, ms: +ms.toFixed(1), rpc: rpcTotal(), 'chat.get': link.stats.rpc['chat.get'] ?? 0, hostKB: kb(link.stats.bytes), fotos: ipc.publishes, ipcKB: kb(ipc.bytes), serializarMs: +ipc.serializeMs.toFixed(1), fuenteMs: +ipc.sourceMs.toFixed(1), sesionesCambiadas: ipc.changed, retrasoMainMs: +lag.toFixed(1) };
  if (events > 1) Object.assign(row, { rpcPorEvento: +(row.rpc / events).toFixed(2), ipcKBPorEvento: +(row.ipcKB / events).toFixed(1) });
  return row;
};
const rows = [];
try {
  let t = performance.now();
  // `open()` termina con la primera foto de sesiones; el catálogo de modelos (`chat.models`) llega después y no cuenta en el tiempo.
  await controller.open(projectPath);
  const openMs = performance.now() - t;
  await quiet();
  rows.push(report('abrir proyecto', openMs));
  const sessions = state.sessions.length, messages = state.sessions.reduce((sum, session) => sum + session.chat.messages.length, 0);
  console.log(`${sessions} conversaciones, ${messages} mensajes, foto completa ${kb(v8.serialize(state).byteLength)} KB`);

  reset(); t = performance.now();
  for (let i = 0; i < 3; i++) await controller.refresh();
  const refreshMs = (performance.now() - t) / 3;
  rows.push({ ...report('refresh() ×3 (media por llamada)', refreshMs), rpc: +(rpcTotal() / 3).toFixed(1), 'chat.get': (link.stats.rpc['chat.get'] ?? 0) / 3, hostKB: kb(link.stats.bytes / 3), ipcKB: kb(ipc.bytes / 3) });
  await quiet();

  const target = state.sessions.find(session => session.chat.messages.length > 0) ?? state.sessions[0];
  if (target) {
    const base = { type: 'chat.update', workspaceId: state.project.id, nodeId: target.id, provider: target.chat.provider };
    // Un evento suelto: el host repite el último mensaje tal cual (no cambia nada, pero cuesta lo que un cambio).
    reset(); t = performance.now();
    link.emit({ ...base, running: target.chat.running, meta: target.chat.meta ?? {}, messages: target.chat.messages.slice(-1), queue: target.chat.queue });
    await quiet();
    rows.push(report('un chat.update', performance.now() - t - 250));

    // Streaming: 100 eventos cada 40 ms (la cadencia del host), un mensaje completo por segundo y deltas entre medias.
    if (codec) {
      reset();
      const reply = { id: `bench-${randomUUID()}`, role: 'assistant', provider: target.chat.provider, status: 'streaming', parts: [{ type: 'text', text: '' }], createdAt: new Date().toISOString() };
      let sentMessage, rev = 0; const events = 100;
      t = performance.now();
      for (let i = 0; i < events; i++) {
        reply.parts.at(-1).text += 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod. ';
        // Como un turno real de agente: cada pocos eventos termina una herramienta con su salida y sigue el texto.
        if (i % 6 === 5) reply.parts.push({ type: 'tool', id: `bt-${i}`, name: 'Bash', detail: 'npm test', status: 'done', output: 'x'.repeat(3000) }, { type: 'text', text: '' });
        const message = codec.cloneMessage(sentMessage, reply);
        if (i % 25 === 0) { rev += 1; link.emit({ ...base, running: true, meta: target.chat.meta ?? {}, revision: rev, messages: [message] }); }
        else { const from = rev; rev += 1; link.emit({ ...base, running: true, meta: target.chat.meta ?? {}, messages: [], delta: codec.encodeDelta(sentMessage, message, from, rev) }); }
        sentMessage = message;
        await wait(40);
      }
      link.emit({ ...base, running: false, meta: target.chat.meta ?? {}, revision: rev + 1, messages: [{ ...structuredClone(reply), status: 'done' }] });
      const emitted = performance.now() - t;
      await quiet();
      rows.push(report(`streaming: ${events + 1} eventos en ${(emitted / 1000).toFixed(1)} s`, performance.now() - t - 250, events + 1));
      const seen = state.sessions.find(session => session.id === target.id)?.chat.messages.find(message => message.id === reply.id);
      console.log(seen ? `El mensaje transmitido quedó en la foto: ${JSON.stringify(seen.parts).length} de ${JSON.stringify(reply.parts).length} caracteres en sus partes` : 'El mensaje transmitido no está en la foto: esta versión relee chat.get y descarta el contenido de los eventos');
    }
  }
} finally {
  clearInterval(lagTimer); controller.close(); await link.close(); await env.close();
}
console.table(rows);
console.log(JSON.stringify({ fecha: new Date().toISOString(), modo: mode, incremental: Boolean(delta), filas: rows }));
process.exit(0);
