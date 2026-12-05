// Consumidor stdio de ejemplo para el evento MCP `phantom.task.activity` (ver EVENTS.md).
// Negocia, comprueba la capability Events, consume por stream o poll, persiste el cursor y deduplica por eventId.
// Es un ejemplo: no pretende ser compatible con otros servidores Events.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const EVENT_NAME = 'phantom.task.activity';
export const EVENTS_EXTENSION = 'io.modelcontextprotocol/events';
export const SUBSCRIPTION_META = 'io.modelcontextprotocol/subscriptionId';
export const SEEN_LIMIT = 2000;
const METHOD_NOT_FOUND = -32601;

// JSON-RPC por líneas sobre dos flujos (stdio del servidor o flujos en memoria).
export function createRpc({ input, output, onNotification }) {
  let nextId = 1, closed = false;
  const pending = new Map();
  const lines = createInterface({ input, crlfDelay: Infinity });
  lines.on('line', line => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message.method === undefined && message.id !== undefined) {
      const item = pending.get(message.id);
      if (!item) return;
      pending.delete(message.id);
      if (message.error) item.reject(Object.assign(new Error(message.error.message), { code: message.error.code, data: message.error.data }));
      else item.resolve(message.result);
    } else if (message.method && message.id === undefined) onNotification?.(message);
  });
  const fail = () => { closed = true; for (const item of pending.values()) item.reject(new Error('Conexión cerrada')); pending.clear(); };
  lines.on('close', fail);
  const write = value => { if (closed) throw new Error('Conexión cerrada'); output.write(JSON.stringify({ jsonrpc: '2.0', ...value }) + '\n'); };
  return {
    request(method, params = {}) {
      const id = nextId++;
      const result = new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); try { write({ id, method, params }); } catch (error) { pending.delete(id); reject(error); } });
      return { id, result };
    },
    call(method, params) { return this.request(method, params).result; },
    notify(method, params) { write({ method, params }); },
    close() { lines.close(); }
  };
}

// server/discover (MCP 2026); si el servidor solo habla 2025, respaldo con initialize.
export async function negotiate(rpc, clientInfo = { name: 'task-events-example', version: '0.1.0' }) {
  let info;
  try { info = await rpc.call('server/discover', {}); }
  catch (error) {
    if (error.code !== METHOD_NOT_FOUND) throw error;
    info = await rpc.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo });
    rpc.notify('notifications/initialized', {});
  }
  if (!info?.capabilities?.extensions?.[EVENTS_EXTENSION]) throw new Error(`El servidor no anuncia la capability ${EVENTS_EXTENSION}`);
  const listed = await rpc.call('events/list', {});
  if (!listed?.events?.some(event => event.name === EVENT_NAME)) throw new Error(`El servidor no ofrece el evento ${EVENT_NAME}`);
  return info;
}

const filterKey = (name, args) => createHash('sha256').update(JSON.stringify([name, args.workspace, args.taskId ?? null, args.includeChildren ?? true, args.types ? [...args.types].sort() : null])).digest('hex');

// Estado persistente: cursor + últimos eventId, ligado al filtro. Escritura atómica (tmp + rename).
export async function loadState(file, key, { reset = false } = {}) {
  if (reset) return { version: 1, filter: key, cursor: null, seen: [] };
  let text;
  try { text = await readFile(file, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return { version: 1, filter: key, cursor: null, seen: [] }; throw error; }
  let state;
  try { state = JSON.parse(text); } catch { throw new Error(`Estado corrupto en ${file}; usa --reset para descartarlo`); }
  if (state?.version !== 1 || !Array.isArray(state.seen) || (state.cursor !== null && typeof state.cursor !== 'string')) throw new Error(`Estado inválido en ${file}; usa --reset para descartarlo`);
  if (state.filter !== key) throw new Error(`El estado ${file} pertenece a otro filtro; usa otro archivo o --reset`);
  return state;
}
export async function saveState(file, state) {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(state), { mode: 0o600 });
  await rename(tmp, file);
}

// Consume eventos. Devuelve { delivered, duplicates, cursor, terminated, polls }.
export async function runClient({ input, output, args, stateFile, mode = 'stream', once = false, stopAfter, signal, heartbeatMs, reset = false, onEvent = () => {} }) {
  const key = filterKey(EVENT_NAME, args), state = await loadState(stateFile, key, { reset });
  const stats = { delivered: 0, duplicates: 0, cursor: state.cursor, terminated: null, polls: 0 };
  const seen = new Set(state.seen);
  let streamId = null, stop;
  const stopped = new Promise(resolve => { stop = resolve; });
  let chain = Promise.resolve();   // serializa el procesamiento: el cursor solo avanza tras entregar
  const accept = event => {
    chain = chain.then(async () => {
      if (seen.has(event.eventId)) { stats.duplicates++; return; }
      await onEvent(event);
      seen.add(event.eventId); state.seen = [...seen].slice(-SEEN_LIMIT);
      seen.clear(); for (const id of state.seen) seen.add(id);
      state.cursor = event.cursor; stats.cursor = event.cursor; stats.delivered++;
      await saveState(stateFile, state);
      if (stopAfter !== undefined && stats.delivered >= stopAfter) stop();
    });
    return chain;
  };
  const checkpoint = cursor => { chain = chain.then(async () => { if (cursor) { state.cursor = cursor; stats.cursor = cursor; await saveState(stateFile, state); } }); return chain; };
  const rpc = createRpc({ input, output, onNotification: message => {
    const params = message.params ?? {};
    if (streamId !== null && params._meta?.[SUBSCRIPTION_META] !== streamId) return;
    if (message.method === 'notifications/events/event') accept(params);
    else if (message.method === 'notifications/events/active' || message.method === 'notifications/events/heartbeat') checkpoint(params.cursor);
    else if (message.method === 'notifications/events/terminated') { stats.terminated = params.error ?? { message: 'terminated' }; stop(); }
  } });
  try {
    await negotiate(rpc);
    const base = { name: EVENT_NAME, arguments: args };
    if (mode === 'poll') {
      for (;;) {
        if (signal?.aborted) break;
        const result = await rpc.call('events/poll', { ...base, cursor: state.cursor });
        stats.polls++;
        for (const event of result.events) await accept(event);
        await checkpoint(result.cursor);
        if (stopAfter !== undefined && stats.delivered >= stopAfter) break;
        if (once && !result.hasMore) break;
        if (!result.hasMore) await new Promise(resolve => { const t = setTimeout(resolve, Math.max(result.nextPollMs ?? 1000, 10)); signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true }); });
      }
    } else {
      const request = rpc.request('events/stream', { ...base, cursor: state.cursor, ...(heartbeatMs ? { heartbeatMs } : {}) });
      streamId = request.id;
      const finished = request.result.then(() => 'result', error => { throw error; });
      signal?.addEventListener('abort', () => stop(), { once: true });
      if (signal?.aborted) stop();
      const outcome = await Promise.race([stopped.then(() => 'stopped'), finished]);
      if (outcome === 'stopped') {
        try { rpc.notify('notifications/cancelled', { requestId: streamId, reason: 'cliente detenido' }); } catch {}
        await Promise.race([finished.catch(() => {}), new Promise(resolve => setTimeout(resolve, 2000))]);
      }
    }
    await chain;
    return stats;
  } finally { rpc.close(); }
}

// ---------- CLI ----------
async function main() {
  const separator = process.argv.indexOf('--');
  const own = separator === -1 ? process.argv.slice(2) : process.argv.slice(2, separator), serverArgv = separator === -1 ? [] : process.argv.slice(separator + 1);
  const { values } = parseArgs({ args: own, options: { workspace: { type: 'string' }, state: { type: 'string' }, 'task-id': { type: 'string' }, 'no-children': { type: 'boolean' },
    types: { type: 'string' }, mode: { type: 'string', default: 'stream' }, once: { type: 'boolean' }, reset: { type: 'boolean' } }, strict: true });
  if (!values.workspace || !path.isAbsolute(values.workspace) || !values.state) throw new Error('Uso: task-events-client.mjs --workspace RUTA_ABSOLUTA --state ARCHIVO [--task-id ID] [--no-children] [--types a,b] [--mode stream|poll] [--once] [--reset] [-- COMANDO ARGS…]');
  if (!['stream', 'poll'].includes(values.mode)) throw new Error('--mode debe ser stream o poll');
  const args = { workspace: values.workspace, ...(values['task-id'] ? { taskId: values['task-id'] } : {}), ...(values['no-children'] ? { includeChildren: false } : {}), ...(values.types ? { types: values.types.split(',') } : {}) };
  const bin = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
  const [command, ...rest] = serverArgv.length ? serverArgv : [process.execPath, bin, 'mcp', '--workspace', values.workspace];
  const server = spawn(command, rest, { stdio: ['pipe', 'pipe', 'inherit'] });
  const controller = new AbortController();
  for (const name of ['SIGINT', 'SIGTERM']) process.once(name, () => controller.abort());
  try {
    const stats = await runClient({ input: server.stdout, output: server.stdin, args, stateFile: path.resolve(values.state), mode: values.mode, once: values.once, reset: values.reset,
      signal: controller.signal, onEvent: event => { process.stdout.write(JSON.stringify(event) + '\n'); } });
    if (stats.terminated) throw new Error(`Suscripción terminada por el servidor: ${stats.terminated.message}`);
    console.error(JSON.stringify({ delivered: stats.delivered, duplicates: stats.duplicates, cursor: stats.cursor }));
  } finally { server.stdin.end(); server.kill(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
