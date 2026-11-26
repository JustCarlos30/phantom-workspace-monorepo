import { execFile, execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Store } from '../src/store.mjs';
import { ACTIVITY_EVENT_NAME, ActivityError, TaskActivityFeed } from '../src/task-events.mjs';
import { assertOutsideProject, mean } from './benchmark-delegation.mjs';

// Benchmark de actividad durable de tareas (phantom.task.activity). Mide entrega entre procesos y reconexión sobre un
// journal SQLite real con una carga SINTÉTICA determinista, y opcionalmente reproduce el journal de una ejecución de
// scripts/benchmark-delegation.mjs (OpenCode virgen frente a harness). No usa red ni proveedores; no escribe en el repo.

const SELF = fileURLToPath(import.meta.url);
const run = promisify(execFile);
export const MAX_EVENTS = 500;
export const DEFAULTS = Object.freeze({ events: 40, pollIntervalMs: 50 });
export const HARNESS_ARMS = Object.freeze(['harness-plain', 'harness-context', 'harness-retry']);
export const LIMITS = Object.freeze([
  'La carga de entrega/reconexión es SINTÉTICA: un escritor determinista confirma eventos de ciclo de vida en SQLite; no representa la cadencia, tamaño ni concurrencia de tareas reales.',
  'La latencia se mide en una sola máquina como (instante de recepción) − (marca `at` del journal, resolución de milisegundos). Está acotada por pollIntervalMs del observador interno de SQLite y no incluye red ni un cliente MCP real.',
  'Las pruebas usan un adaptador JSON-RPC sintético sobre TaskActivityFeed, no el servidor `phantom mcp`; no acreditan compatibilidad con clientes MCP ajenos (la extensión Events es Beta).',
  'OpenCode virgen no tiene journal durable ni Events: esa capacidad se informa como ausente (n/d), nunca como cero. Solo se comparan métricas que ambos brazos observan (las de benchmark-delegation).',
  'Pocas repeticiones y una tarea pequeña no permiten generalizar ni afirmar significancia estadística.',
  'Los tokens de benchmark-delegation son SINTÉTICOS del fixture; este benchmark no mide tokens ni ahorro monetario.',
  'Un dato no observado se informa como null/n/d, nunca como cero inferido.'
]);

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const fmt = value => value === null || value === undefined ? 'n/d' : Number.isInteger(value) ? String(value) : value.toFixed(1);

// ---------- Argumentos ----------
export function parseArgs(argv) {
  const options = { events: DEFAULTS.events, pollIntervalMs: DEFAULTS.pollIntervalMs, out: null, delegationDir: null, runDelegation: false };
  const seen = new Set(), numeric = { '--events': ['events', 3, MAX_EVENTS], '--poll-interval-ms': ['pollIntervalMs', 5, 1000] };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (!['--events', '--poll-interval-ms', '--out', '--delegation-dir', '--run-delegation'].includes(flag)) throw new Error(`Flag desconocido: ${flag}`);
    if (seen.has(flag)) throw new Error(`Flag repetido: ${flag}`);
    seen.add(flag);
    if (flag === '--run-delegation') { options.runDelegation = true; continue; }
    const value = argv[++i];
    if (value === undefined || value === '' || value.startsWith('--')) throw new Error(`Falta el valor de ${flag}`);
    if (numeric[flag]) {
      const [key, min, max] = numeric[flag], count = Number(value);
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(count) || count < min || count > max) throw new Error(`${flag} requiere un entero entre ${min} y ${max}`);
      options[key] = count;
    } else options[flag === '--out' ? 'out' : 'delegationDir'] = value;
  }
  if (options.runDelegation && options.delegationDir) throw new Error('--run-delegation y --delegation-dir son excluyentes');
  return options;
}

// ---------- Estadística y oracles puros ----------
export function percentile(sorted, p) {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))];
}
export function summarizeLatency(values) {
  if (!Array.isArray(values) || !values.length || !values.every(Number.isFinite)) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return { count: sorted.length, min: sorted[0], median: percentile(sorted, 0.5), p95: percentile(sorted, 0.95), max: sorted.at(-1), mean: mean(sorted) };
}
const seqOf = eventId => Number(String(eventId).split('-').at(-1));

export function evaluateDelivery({ expected, events, writerExit = 0 }) {
  const violations = [], ids = events.map(event => event.eventId);
  if (writerExit !== 0) violations.push(`el proceso escritor terminó con código ${writerExit}`);
  if (events.length !== expected) violations.push(`entregados ${events.length} de ${expected} eventos`);
  if (new Set(ids).size !== ids.length) violations.push('hay eventId duplicados');
  if (ids.some((id, i) => i && !(seqOf(id) > seqOf(ids[i - 1])))) violations.push('los eventos no llegaron en orden de seq');
  if (events[0]?.data.type !== 'task.created') violations.push('el primer evento no es task.created');
  const last = events.at(-1);
  if (last && (last.data.type !== 'task.completed' || last.data.payload.closure?.integration !== 'not_recorded')) violations.push('el último evento no es un task.completed con integration=not_recorded');
  return violations;
}

export function evaluateReconnect({ expected, before, after, replay, crossFilterRejected, forgedRejected }) {
  const violations = [], a = before.map(e => e.eventId), b = after.map(e => e.eventId);
  if (new Set([...a, ...b]).size !== a.length + b.length) violations.push('hay eventId duplicados entre la conexión original y la reconexión');
  if (a.length + b.length !== expected) violations.push(`entre ambas conexiones se recibieron ${a.length + b.length} de ${expected} eventos`);
  if (JSON.stringify(replay.map(e => e.eventId)) !== JSON.stringify(b)) violations.push('repetir el mismo cursor no reprodujo exactamente los mismos eventId');
  if (!crossFilterRejected) violations.push('un cursor con otro filtro no fue rechazado con invalid_cursor');
  if (!forgedRejected) violations.push('un cursor alterado no fue rechazado con invalid_cursor');
  return violations;
}

// ---------- Fixture ----------
const git = (cwd, ...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 'bench', GIT_AUTHOR_EMAIL: 'bench@example.invalid', GIT_COMMITTER_NAME: 'bench', GIT_COMMITTER_EMAIL: 'bench@example.invalid' } });
export async function makeRepo(dir) {
  await mkdir(dir, { recursive: true });
  git(dir, 'init', '-q'); await writeFile(path.join(dir, 'a.txt'), 'a'); git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'seed');
  return realpath(dir);
}
export const fixtureSpec = workspace => ({ goal: 'Tarea sintética de actividad', lane: 'direct', workspace, scope: ['a.txt'], checks: [{ name: 'c', argv: [process.execPath, '-e', '0'] }] });

// Ciclo de vida determinista: índice 0 = task.created (lo emite store.create), último = task.completed.
export function lifecycleEvent(index, total) {
  if (index === total - 1) return { type: 'task.completed', data: { reason: 'fixture' } };
  return index % 2 ? { type: 'task.running', data: {} } : { type: 'verification.recorded', data: { name: 'check', stage: 'acceptance', kind: 'acceptance', passed: true } };
}
const emit = (store, taskId, index, total) => { const { type, data } = lifecycleEvent(index, total); store.event(taskId, null, type, data); };

async function writerMain([db, repo, count, delay]) {
  const store = new Store(db), total = Number(count);
  try {
    const task = store.create(fixtureSpec(repo));
    for (let i = 1; i < total; i++) { await sleep(Number(delay)); emit(store, task.id, i, total); }
  } finally { store.close(); }
}

// ---------- Observación ----------
async function collectStream(feed, args, cursor, want, { timeoutMs = 20000 } = {}) {
  const controller = new AbortController(), received = [];
  let finish; const done = new Promise(resolve => { finish = resolve; });
  const stream = feed.stream({ name: ACTIVITY_EVENT_NAME, arguments: args, cursor, requestId: 1, heartbeatMs: 1000, signal: controller.signal,
    send: message => { if (message.method === 'notifications/events/event') { received.push({ at: Date.now(), event: message.params }); if (received.length >= want) finish(); } } });
  let failure = null;
  stream.catch(error => { failure = error; finish(); });
  const timer = setTimeout(finish, timeoutMs);
  await done; clearTimeout(timer); controller.abort();
  await stream.catch(() => {});
  if (failure) throw failure;
  return received;
}

// Cursor al inicio del journal de un almacén ya poblado: poll(null) sobre una vista cuyo head es 0 (mismo origen).
export function startCursor(store, args) {
  const view = Object.create(store, { eventHead: { value: () => 0 } });
  return new TaskActivityFeed(view).poll({ name: ACTIVITY_EVENT_NAME, arguments: args, cursor: null }).cursor;
}

const reasonOf = fn => { try { fn(); } catch (error) { return error instanceof ActivityError ? error.reason : error.message; } return null; };

// ---------- Escenarios sintéticos ----------
export async function runDelivery({ dir, events, pollIntervalMs }) {
  const repo = await makeRepo(path.join(dir, 'repo')), db = path.join(dir, 'state', 'phantom.sqlite');
  const store = new Store(db);
  try {
    const feed = new TaskActivityFeed(store, { pollIntervalMs }), args = { workspace: repo };
    const cursor = feed.poll({ name: ACTIVITY_EVENT_NAME, arguments: args, cursor: null }).cursor;
    const collecting = collectStream(feed, args, cursor, events);
    const child = spawn(process.execPath, [SELF, '--writer', db, repo, String(events), '5'], { stdio: ['ignore', 'ignore', 'inherit'] });
    const exit = new Promise(resolve => child.once('exit', code => resolve(code ?? -1)));
    const [received, writerExit] = await Promise.all([collecting, exit]);
    const delivered = received.map(item => item.event);
    const latencies = received.map(item => Math.max(0, item.at - Date.parse(item.event.timestamp)));
    return { scenario: 'delivery-cross-process', synthetic: true, expected: events, delivered: delivered.length, pollIntervalMs, latencyMs: summarizeLatency(latencies),
      violations: evaluateDelivery({ expected: events, events: delivered, writerExit }) };
  } finally { store.close(); }
}

export async function runReconnect({ dir, events, pollIntervalMs }) {
  const repo = await makeRepo(path.join(dir, 'repo')), store = new Store(path.join(dir, 'state', 'phantom.sqlite'));
  try {
    const feed = new TaskActivityFeed(store, { pollIntervalMs }), args = { workspace: repo }, name = ACTIVITY_EVENT_NAME;
    const cursor0 = feed.poll({ name, arguments: args, cursor: null }).cursor, first = Math.floor(events / 2);
    const task = store.create(fixtureSpec(repo));
    for (let i = 1; i < first; i++) emit(store, task.id, i, events);
    const before = (await collectStream(feed, args, cursor0, first)).map(item => item.event);
    const saved = before.at(-1)?.cursor;
    for (let i = first; i < events; i++) emit(store, task.id, i, events);   // se confirman con el suscriptor desconectado
    const started = Date.now();
    const afterRaw = await collectStream(feed, args, saved, events - first), after = afterRaw.map(item => item.event);
    const replayMs = afterRaw.length ? afterRaw.at(-1).at - started : null;
    const replay = (await collectStream(feed, args, saved, events - first)).map(item => item.event);
    const crossFilterRejected = reasonOf(() => feed.poll({ name, arguments: { ...args, taskId: task.id }, cursor: saved })) === 'invalid_cursor';
    const forgedRejected = reasonOf(() => feed.poll({ name, arguments: args, cursor: `${saved.slice(0, -2)}AA` })) === 'invalid_cursor';
    return { scenario: 'reconnect', synthetic: true, expected: events, beforeCount: before.length, afterCount: after.length, replayMs, pollIntervalMs,
      violations: evaluateReconnect({ expected: events, before, after, replay, crossFilterRejected, forgedRejected }) };
  } finally { store.close(); }
}

// ---------- Journal de una ejecución de benchmark-delegation ----------
function pollAll(feed, args, cursor, maxEvents = 500) {
  const events = [];
  for (let guard = 0; guard < 10000; guard++) {
    const result = feed.poll({ name: ACTIVITY_EVENT_NAME, arguments: args, cursor, maxEvents });
    events.push(...result.events); cursor = result.cursor;
    if (!result.hasMore) return { events, cursor };
  }
  throw new Error('poll no terminó');
}

export function replayJournal(file) {
  const store = new Store(file, { readOnly: true });
  try {
    const first = store.db.prepare("SELECT task_id AS taskId FROM events WHERE type='task.created' ORDER BY seq LIMIT 1").get();
    if (!first) return { events: 0, byType: {}, replayMs: null, resumeExact: null, integration: [] };
    const workspace = store.task(first.taskId).contract.workspace, args = { workspace };
    const feed = new TaskActivityFeed(store), start = startCursor(store, args), clock = performance.now();
    const { events } = pollAll(feed, args, start), replayMs = performance.now() - clock;
    const byType = {};
    for (const event of events) byType[event.data.type] = (byType[event.data.type] ?? 0) + 1;
    const mid = Math.floor(events.length / 2);
    const resumed = mid ? pollAll(feed, args, events[mid - 1].cursor).events : events;
    const resumeExact = JSON.stringify(resumed.map(e => e.eventId)) === JSON.stringify(events.slice(mid).map(e => e.eventId));
    return { events: events.length, byType, replayMs, resumeExact, integration: [...new Set(events.map(e => e.data.payload.closure?.integration).filter(Boolean))] };
  } finally { store.close(); }
}

export async function replayDelegation(outDir) {
  const rows = [], rawRoot = path.join(outDir, 'raw');
  let scenarios = [];
  try { scenarios = await readdir(rawRoot); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (const scenario of scenarios.sort()) {
    for (const entry of (await readdir(path.join(rawRoot, scenario))).sort()) {
      const match = /^rep-(\d+)-(.+)$/.exec(entry);
      if (!match) continue;
      const [, repetition, arm] = match, base = { scenario, arm, repetition: Number(repetition) };
      if (arm === 'native') rows.push({ ...base, events: null, reason: 'OpenCode virgen no tiene journal durable ni Events (capacidad ausente, no cero)' });
      else if (HARNESS_ARMS.includes(arm)) {
        try { rows.push({ ...base, ...replayJournal(path.join(rawRoot, scenario, entry, 'state', 'phantom.sqlite')) }); }
        catch (error) { rows.push({ ...base, events: null, reason: `no se pudo reproducir el journal: ${error.message}` }); }
      }
    }
  }
  let comparison = null;
  try { comparison = JSON.parse(await readFile(path.join(outDir, 'summary.json'), 'utf8')).scenarios ?? null; } catch (error) { if (error.code !== 'ENOENT') throw error; }
  return { rows, delegationMeans: comparison && Object.fromEntries(Object.entries(comparison).map(([name, data]) => [name, data.byArm])) };
}

// ---------- Informe ----------
export function renderReport(summary) {
  const out = ['# Benchmark de actividad de tareas (phantom.task.activity)', '',
    'Carga SINTÉTICA sobre un journal SQLite real. n/d = no observado o capacidad ausente; nunca cero inferido.', '',
    '## Configuración', '', '```json', JSON.stringify(summary.configuration ?? {}, null, 2), '```', ''];
  const delivery = summary.scenarios?.find(s => s.scenario === 'delivery-cross-process'), reconnect = summary.scenarios?.find(s => s.scenario === 'reconnect');
  if (delivery) {
    const l = delivery.latencyMs;
    out.push('## Entrega entre procesos (sintético)', '', '| Esperados | Entregados | pollIntervalMs | min ms | mediana ms | p95 ms | máx ms |', '| ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
      `| ${delivery.expected} | ${delivery.delivered} | ${delivery.pollIntervalMs} | ${fmt(l?.min)} | ${fmt(l?.median)} | ${fmt(l?.p95)} | ${fmt(l?.max)} |`, '');
  }
  if (reconnect) out.push('## Reconexión (sintético)', '', '| Esperados | Antes del corte | Tras reconectar | Reproducción ms |', '| ---: | ---: | ---: | ---: |',
    `| ${reconnect.expected} | ${reconnect.beforeCount} | ${reconnect.afterCount} | ${fmt(reconnect.replayMs)} |`, '');
  if (summary.delegation) {
    out.push('## Journal del harness frente a OpenCode virgen (ejecución de benchmark-delegation)', '', '| Escenario | Brazo | Rep. | Eventos | Reproducción ms | Reanudación exacta | Integración registrada |', '| --- | --- | ---: | ---: | ---: | --- | --- |');
    for (const row of summary.delegation.rows) out.push(`| ${row.scenario} | ${row.arm} | ${row.repetition} | ${row.events === null ? 'n/d (capacidad ausente)' : row.events} | ${fmt(row.replayMs)} | ${row.resumeExact === null || row.resumeExact === undefined ? 'n/d' : row.resumeExact} | ${row.integration?.length ? row.integration.join(', ') : 'n/d'} |`);
    out.push('', 'Las métricas de ejecución (wall, solicitudes, turnos…) de ambos brazos están en el summary.json de benchmark-delegation; aquí solo se añade la dimensión de actividad durable.', '');
  }
  const all = [...(summary.scenarios ?? [])];
  out.push('## Violaciones', '', ...(all.some(s => s.violations.length) ? all.flatMap(s => s.violations.map(v => `- ${s.scenario}: ${v}`)) : ['Ninguna.']), '', '## Límites', '', ...LIMITS.map(item => `- ${item}`), '');
  return out.join('\n');
}

// ---------- Adaptador JSON-RPC sintético (solo pruebas/benchmark; no es el servidor de producción) ----------
export function createFeedServer(feed, { input, output, events = true }) {
  const lines = createInterface({ input, crlfDelay: Infinity }), streams = new Map();
  const send = value => { if (!output.destroyed && !output.writableEnded) output.write(JSON.stringify({ jsonrpc: '2.0', ...value }) + '\n'); };
  const fail = (id, error) => send({ id, error: { code: error.code ?? -32603, message: error.message, data: { reason: error.reason } } });
  lines.on('line', line => {
    const { id, method, params } = JSON.parse(line);
    try {
      if (method === 'notifications/cancelled') streams.get(params.requestId)?.abort();
      else if (method === 'server/discover') send({ id, result: { protocolVersion: '2026-07-28', capabilities: { extensions: events ? { 'io.modelcontextprotocol/events': {} } : {} } } });
      else if (method === 'events/list') send({ id, result: { events: [feed.descriptor()] } });
      else if (method === 'events/poll') send({ id, result: feed.poll(params) });
      else if (method === 'events/stream') {
        const controller = new AbortController(); streams.set(id, controller);
        feed.stream({ ...params, requestId: id, signal: controller.signal, send: async message => send(message) })
          .then(result => send({ id, result }), error => fail(id, error)).finally(() => streams.delete(id));
      } else if (id !== undefined) send({ id, error: { code: -32601, message: `Método desconocido: ${method}` } });
    } catch (error) { if (id !== undefined) fail(id, error); }
  });
  return { close() { for (const controller of streams.values()) controller.abort(); lines.close(); } };
}

// ---------- Principal ----------
async function main() {
  if (process.argv[2] === '--writer') return writerMain(process.argv.slice(3));
  const options = parseArgs(process.argv.slice(2));
  const out = options.out ? path.resolve(options.out) : await mkdtemp(path.join(tmpdir(), 'phantom-task-events-benchmark-'));
  assertOutsideProject(out);
  await mkdir(out, { recursive: true });
  if ((await readdir(out)).length) throw new Error('--out debe ser un directorio vacío');
  const configuration = { mode: 'synthetic-fixture', node: process.version, events: options.events, pollIntervalMs: options.pollIntervalMs, out, delegation: options.runDelegation ? 'run' : options.delegationDir ? 'existing' : 'none' };
  const scenarios = [];
  for (const [name, fn] of [['delivery', runDelivery], ['reconnect', runReconnect]]) {
    const dir = await mkdtemp(path.join(out, `${name}-`));
    scenarios.push(await fn({ dir, events: options.events, pollIntervalMs: options.pollIntervalMs }));
  }
  let delegationDir = options.delegationDir ? path.resolve(options.delegationDir) : null;
  if (options.runDelegation) {
    delegationDir = path.join(out, 'delegation');
    await run(process.execPath, [path.join(path.dirname(SELF), 'benchmark-delegation.mjs'), '--scenarios', 'shared-context', '--repetitions', '1', '--out', delegationDir], { timeout: 1800000, maxBuffer: 64 * 1024 * 1024 });
  }
  const delegation = delegationDir ? await replayDelegation(delegationDir) : null;
  const summary = { configuration, scenarios, delegation };
  await writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', { mode: 0o600 });
  await writeFile(path.join(out, 'report.md'), renderReport(summary));
  console.log(JSON.stringify({ evidence: out, scenarios: scenarios.map(s => ({ scenario: s.scenario, violations: s.violations })) }, null, 2));
  if (scenarios.some(s => s.violations.length)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.stack); process.exitCode = 1; });
}
