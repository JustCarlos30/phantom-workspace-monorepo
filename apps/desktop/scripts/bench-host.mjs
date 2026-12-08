// Host aislado para los bancos de medida (`bench-sessions.mjs`, `e2e/bench-canvas.mjs`): el host real del
// checkout `PHANTOM_E2E_HOST_ROOT` en una carpeta temporal, con N sesiones largas sembradas en su `chats.json`.
// Corre en un proceso hijo: su trabajo no ensucia los tiempos de quien mide. Nunca toca el host de quien lo corre.
import path from 'node:path';
import { fork, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

/* ---------- Host aislado (proceso hijo: su trabajo no ensucia los tiempos del controlador) ---------- */
if (process.argv[2] === '--host') {
  const { createHost } = await import(pathToFileURL(path.join(process.env.PHANTOM_E2E_HOST_ROOT, 'host/server.mjs')));
  const limits = { start() {}, stop() {}, subscribe() { return () => {}; }, list: async () => [], poke: async () => {} };
  const start = () => createHost({ dataDir: process.env.PHANTOM_WORKSPACE_HOME, providerOptions: { limits }, hooksOptions: { enabled: false }, activityOptions: { launch: async () => null } });
  let host = await start();
  process.on('message', async message => {
    try {
      if (message.type === 'invoke') process.send({ id: message.id, result: await host.invoke(message.method, message.payload) });
      else if (message.type === 'restart') { await host.close(); host = await start(); process.send({ id: message.id, result: host.socketPath }); }
      else if (message.type === 'close') { await host.close(); process.send({ id: message.id }); process.exit(0); }
    } catch (error) { process.send({ id: message.id, error: error.message }); }
  });
  process.send({ type: 'ready', socket: host.socketPath });
  await new Promise(() => {});
}

/** Una conversación larga como las reales (medido el 2026-12-07: la mayor del host, 42 mensajes y 697 KB, casi todo salida de herramientas). */
export function longThread(seed) {
  const messages = [], filler = 'x'.repeat(2400), prose = 'Texto de la respuesta con `código` y una lista.\n- uno\n- dos\n'.repeat(12);
  for (let turn = 0; turn < 20; turn++) {
    messages.push({ id: `u-${seed}-${turn}`, role: 'user', parts: [{ type: 'text', text: `Pedido ${turn} de la sesión ${seed}` }], status: 'done', createdAt: new Date(Date.UTC(2026, 10, 1, 10, turn)).toISOString() });
    const parts = [];
    for (let i = 0; i < 12; i++) {
      parts.push({ type: 'tool', id: `t-${seed}-${turn}-${i}`, name: i % 3 ? 'Bash' : 'Read', detail: `src/modulo-${i}.ts`, status: 'done', output: filler });
      if (i % 4 === 3) parts.push({ type: 'text', text: prose });
    }
    messages.push({ id: `a-${seed}-${turn}`, role: 'assistant', provider: 'claude', parts, status: 'done', createdAt: new Date(Date.UTC(2026, 10, 1, 10, turn, 30)).toISOString(), usage: { durationMs: 42000, costUsd: 0.12 } });
  }
  return { sessionId: `sesion-${seed}`, messages, queue: [], meta: { model: 'sonnet', contextTokens: 90000, contextSource: 'claude:request-v1', contextWindow: 200000, costUsd: 2.4 } };
}

/**
 * Doble del CLI del agente para medir el streaming: un turno de `chunks` trozos, uno cada 40 ms, con una
 * herramienta y su salida cada cinco. Determinista y sin red: no hay ningún modelo detrás.
 */
const STREAM_CLI = `
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
if (process.argv.includes('--version')) { console.log('9.9.9 (banco)'); process.exit(0); }
let prompt = ''; for await (const chunk of process.stdin) prompt += chunk;
const chunks = Number(/banco:flujo (\\d+)/.exec(prompt)?.[1] ?? 20);
const emit = value => process.stdout.write(JSON.stringify(value) + '\\n');
emit({ type: 'system', subtype: 'init', session_id: 'banco', model: 'sonnet' });
for (let i = 0; i < chunks; i++) {
  if (i % 5 === 4) {
    emit({ type: 'assistant', message: { id: 'm' + i, role: 'assistant', model: 'sonnet', content: [{ type: 'tool_use', id: 'tool' + i, name: 'Bash', input: { command: 'npm test -- paso ' + i } }] } });
    emit({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tool' + i, content: 'x'.repeat(2000) }] } });
  } else emit({ type: 'assistant', message: { id: 'm' + i, role: 'assistant', model: 'sonnet', content: [{ type: 'text', text: 'Trozo ' + i + ' de la respuesta: lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt.' }] } });
  await wait(40);
}
emit({ type: 'result', subtype: 'success', is_error: false, session_id: 'banco', result: 'fin', duration_ms: chunks * 40, total_cost_usd: 0, modelUsage: { sonnet: { contextWindow: 200000 } } });
`;

/**
 * Arranca el host aislado con `count` sesiones largas. Devuelve su socket, la carpeta del proyecto, los ids de
 * las sesiones y `invoke` para pedirle cosas (es un host de usar y tirar: aquí sí se puede escribir).
 */
export async function syntheticHost(count) {
  if (!process.env.PHANTOM_E2E_HOST_ROOT) throw new Error('Falta PHANTOM_E2E_HOST_ROOT (checkout del host)');
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-bench-')), data = path.join(home, 'host'), project = path.join(home, 'proyecto'), user = path.join(home, 'user'), cli = path.join(home, 'claude');
  for (const directory of [data, project, user]) await mkdir(directory);
  await writeFile(cli, `#!${process.execPath}\n${STREAM_CLI}`); await chmod(cli, 0o700);
  execFileSync('git', ['init', '-q', '-b', 'main', project]);
  execFileSync('git', ['-C', project, '-c', 'user.name=bench', '-c', 'user.email=bench@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'base']);
  const env = { PATH: process.env.PATH, HOME: user, XDG_STATE_HOME: path.join(user, 'state'), XDG_CONFIG_HOME: path.join(user, 'config'), XDG_CACHE_HOME: path.join(user, 'cache'), PHANTOM_WORKSPACE_HOME: data, PHANTOM_E2E_HOST_ROOT: process.env.PHANTOM_E2E_HOST_ROOT };
  const start = async () => {
    const child = fork(fileURLToPath(import.meta.url), ['--host'], { env, execArgv: [], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    const socket = await new Promise((resolve, reject) => { child.once('message', message => resolve(message.socket)); child.once('exit', code => reject(new Error(`El host aislado terminó (${code})`))); });
    const call = (type, extra = {}) => new Promise((resolve, reject) => {
      const id = randomUUID(), received = message => { if (message.id !== id) return; child.off('message', received); message.error ? reject(new Error(message.error)) : resolve(message.result); };
      child.on('message', received); child.send({ id, type, ...extra });
    });
    const stop = async () => { const done = new Promise(resolve => child.once('exit', resolve)); await call('close'); await done; };
    return { socket, stop, invoke: (method, payload = {}) => call('invoke', { method, payload }) };
  };
  let host = await start();
  const workspace = await host.invoke('workspace.open', { path: project });
  const ids = [];
  for (let i = 0; i < count; i++) {
    const node = await host.invoke('node.create', { workspaceId: workspace.id, type: 'terminal', title: `Sesión ${i + 1}`, x: (i % 10) * 620, y: Math.floor(i / 10) * 560, width: 560, height: 520, data: { chat: { provider: 'claude' } } });
    ids.push(node.id);
  }
  // Los hilos se siembran en el archivo del host con él parado (lo reescribe al cerrar): no hace falta ningún modelo.
  await host.stop();
  const file = path.join(data, 'chats.json');
  let chats = {}; try { chats = JSON.parse(await readFile(file, 'utf8')); } catch { /* aún no existe */ }
  ids.forEach((id, index) => { chats[id] = { ...chats[id], threads: { claude: longThread(index) } }; });
  await writeFile(file, JSON.stringify(chats));
  host = await start();
  await host.invoke('settings.update', { patch: { claudePath: cli } });
  return {
    socket: host.socket, home, data, project, workspaceId: workspace.id, ids, readOnly: false, env, invoke: host.invoke,
    async close() { await host.stop().catch(() => {}); await rm(home, { recursive: true, force: true, maxRetries: 5 }); },
  };
}
