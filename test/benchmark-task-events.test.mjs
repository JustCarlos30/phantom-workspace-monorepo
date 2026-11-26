import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { Store } from '../src/store.mjs';
import { TaskActivityFeed } from '../src/task-events.mjs';
import { runClient, EVENT_NAME } from '../examples/task-events-client.mjs';
import { parseArgs, percentile, summarizeLatency, evaluateDelivery, evaluateReconnect, runDelivery, runReconnect, replayDelegation, replayJournal, startCursor,
  renderReport, createFeedServer, makeRepo, fixtureSpec, lifecycleEvent, LIMITS, MAX_EVENTS } from '../scripts/benchmark-task-events.mjs';
import { assertOutsideProject } from '../scripts/benchmark-delegation.mjs';

const project = fileURLToPath(new URL('..', import.meta.url));
const tempDir = async t => { const dir = await mkdtemp(path.join(tmpdir(), 'phantom-task-events-test-')); t.after(() => rm(dir, { recursive: true, force: true })); return dir; };
const write = (store, taskId, index, total) => { const { type, data } = lifecycleEvent(index, total); store.event(taskId, null, type, data); };

async function fixture(t, feedOptions = {}) {
  const dir = await tempDir(t), repo = await makeRepo(path.join(dir, 'repo')), store = new Store(path.join(dir, 'state', 'phantom.sqlite'));
  t.after(() => store.close());
  const feed = new TaskActivityFeed(store, { pollIntervalMs: 10, ...feedOptions });
  return { dir, repo, store, feed, args: { workspace: repo }, state: path.join(dir, 'client', 'state.json') };
}
function connect(t, feed, options) {
  const toServer = new PassThrough(), toClient = new PassThrough(), server = createFeedServer(feed, { input: toServer, output: toClient, ...options });
  t.after(() => { server.close(); toServer.destroy(); toClient.destroy(); });
  return { input: toClient, output: toServer };
}
const consume = (t, f, options = {}) => { const ids = options.ids ?? []; return runClient({ ...connect(t, f.feed), args: f.args, stateFile: f.state, onEvent: e => { ids.push(e.eventId); }, ...options }).then(stats => ({ stats, ids })); };

test('parseArgs aplica valores por defecto y rechaza flags, rangos y combinaciones inválidos', () => {
  assert.deepEqual(parseArgs([]), { events: 40, pollIntervalMs: 50, out: null, delegationDir: null, runDelegation: false });
  assert.deepEqual(parseArgs(['--events', String(MAX_EVENTS), '--poll-interval-ms', '5', '--out', '/tmp/x', '--run-delegation']),
    { events: MAX_EVENTS, pollIntervalMs: 5, out: '/tmp/x', delegationDir: null, runDelegation: true });
  for (const bad of ['2', '501', '1.5', 'abc', '']) assert.throws(() => parseArgs(['--events', bad]), /events|valor/, bad);
  assert.throws(() => parseArgs(['--poll-interval-ms', '4']), /poll-interval-ms/);
  assert.throws(() => parseArgs(['--writer']), /Flag desconocido/);
  assert.throws(() => parseArgs(['--events', '5', '--events', '6']), /repetido/);
  assert.throws(() => parseArgs(['--out']), /Falta el valor/);
  assert.throws(() => parseArgs(['--run-delegation', '--delegation-dir', '/tmp/d']), /excluyentes/);
  assert.throws(() => assertOutsideProject(path.join(project, 'reports', 'salida')), /fuera del repositorio/);
  assert.doesNotThrow(() => assertOutsideProject(path.join(tmpdir(), 'phantom-task-events-x')));
});

test('las estadísticas devuelven null sin datos y los oracles detectan pérdida, duplicados y desorden', () => {
  assert.equal(summarizeLatency([]), null);
  assert.equal(summarizeLatency([1, NaN]), null);
  assert.equal(percentile([], 0.5), null);
  assert.deepEqual(summarizeLatency([4, 1, 3, 2]), { count: 4, min: 1, median: 2, p95: 4, max: 4, mean: 2.5 });
  const ev = (seq, type = 'task.running', extra = {}) => ({ eventId: `o-${seq}`, data: { type, payload: extra } });
  const done = seq => ev(seq, 'task.completed', { closure: { integration: 'not_recorded' } });
  assert.deepEqual(evaluateDelivery({ expected: 3, events: [ev(1, 'task.created'), ev(2), done(3)] }), []);
  const bad = evaluateDelivery({ expected: 4, events: [ev(2, 'task.created'), ev(2), ev(1)], writerExit: 1 }).join('|');
  for (const part of [/código 1/, /3 de 4/, /duplicados/, /orden de seq/, /task\.completed/]) assert.match(bad, part);
  const reconnect = (over = {}) => evaluateReconnect({ expected: 3, before: [ev(1)], after: [ev(2), ev(3)], replay: [ev(2), ev(3)], crossFilterRejected: true, forgedRejected: true, ...over });
  assert.deepEqual(reconnect(), []);
  assert.match(reconnect({ after: [ev(1), ev(3)] }).join('|'), /duplicados/);
  assert.match(reconnect({ after: [ev(3)], replay: [ev(3)] }).join('|'), /2 de 3/);
  assert.match(reconnect({ crossFilterRejected: false, forgedRejected: false }).join('|'), /otro filtro.*alterado/);
});

test('entrega entre procesos: un escritor separado se observa sin polling del LLM, en orden y sin duplicados', async t => {
  const dir = await tempDir(t);
  const result = await runDelivery({ dir, events: 12, pollIntervalMs: 20 });
  assert.deepEqual(result.violations, []);
  assert.equal(result.synthetic, true);
  assert.equal(result.delivered, 12);
  assert.equal(result.latencyMs.count, 12);
  assert.ok(result.latencyMs.min >= 0 && result.latencyMs.max >= result.latencyMs.median);
});

test('reconexión: el cursor guardado reanuda sin huecos ni duplicados y rechaza otro filtro o un cursor alterado', async t => {
  const dir = await tempDir(t);
  const result = await runReconnect({ dir, events: 9, pollIntervalMs: 10 });
  assert.deepEqual(result.violations, []);
  assert.equal(result.beforeCount + result.afterCount, 9);
  assert.ok(result.beforeCount > 0 && result.afterCount > 0);
});

test('cliente de ejemplo: persiste el cursor, reanuda tras cancelar y deduplica un replay forzado', async t => {
  const f = await fixture(t), ids = [];
  const start = await consume(t, f, { mode: 'poll', once: true, ids });           // cursor nulo: empieza ahora y guarda el cursor
  assert.equal(start.stats.delivered, 0);
  const saved = JSON.parse(await readFile(f.state, 'utf8'));
  assert.equal((await stat(f.state)).mode & 0o777, 0o600);
  const task = f.store.create(fixtureSpec(f.repo));
  for (let i = 1; i < 6; i++) write(f.store, task.id, i, 6);
  const first = await consume(t, f, { stopAfter: 3, heartbeatMs: 100, ids });   // stream y cancelación notifications/cancelled
  assert.ok(first.stats.delivered >= 3);
  const rest = await consume(t, f, { mode: 'poll', once: true, ids });
  assert.equal(first.stats.delivered + rest.stats.delivered, 6);
  assert.equal(ids.length, 6);
  assert.equal(new Set(ids).size, 6);
  // Simula pérdida del cursor persistido: el estado vuelve atrás pero conserva los eventId vistos.
  const state = JSON.parse(await readFile(f.state, 'utf8'));
  await writeFile(f.state, JSON.stringify({ ...state, cursor: saved.cursor }));
  const replay = await consume(t, f, { mode: 'poll', once: true, ids });
  assert.equal(replay.stats.delivered, 0);
  assert.equal(replay.stats.duplicates, 6);
  assert.equal(ids.length, 6);
});

test('cliente de ejemplo: rechaza estado de otro filtro o corrupto, servidores sin Events y avisa de la terminación', async t => {
  const f = await fixture(t);
  await consume(t, f, { mode: 'poll', once: true });
  await assert.rejects(runClient({ ...connect(t, f.feed), args: { ...f.args, includeChildren: false }, stateFile: f.state, mode: 'poll', once: true }), /otro filtro/);
  await writeFile(f.state, '{no es json');
  await assert.rejects(consume(t, f, { mode: 'poll', once: true }), /corrupto/);
  assert.equal((await consume(t, f, { mode: 'poll', once: true, reset: true })).stats.delivered, 0);
  await assert.rejects(runClient({ ...connect(t, f.feed, { events: false }), args: f.args, stateFile: f.state, mode: 'poll', once: true }), /capability/);
  // Acceso revocado durante la suscripción: el servidor envía terminated y el cliente lo informa.
  let allowed = true;
  const guarded = await fixture(t, { authorize: () => allowed });
  const running = consume(t, guarded, { heartbeatMs: 50 });
  await new Promise(resolve => setTimeout(resolve, 150));
  allowed = false;
  const { stats } = await running;
  assert.equal(stats.terminated.code, -32602);
  assert.match(stats.terminated.message, /no autorizado/);
});

test('reproduce el journal del harness y marca OpenCode virgen como capacidad ausente (n/d), nunca cero', async t => {
  const dir = await tempDir(t), arms = path.join(dir, 'raw', 'shared-context');
  const repo = await makeRepo(path.join(arms, 'rep-1-harness-plain', 'workspace'));
  const file = path.join(arms, 'rep-1-harness-plain', 'state', 'phantom.sqlite'), store = new Store(file);
  const task = store.create(fixtureSpec(repo));
  for (let i = 1; i < 7; i++) write(store, task.id, i, 7);
  assert.equal(typeof startCursor(store, { workspace: repo }), 'string');
  store.close();
  await mkdir(path.join(arms, 'rep-1-native'), { recursive: true });
  const journal = replayJournal(file);
  assert.equal(journal.events, 7);
  assert.equal(journal.byType['task.created'], 1);
  assert.equal(journal.resumeExact, true);
  assert.deepEqual(journal.integration, ['not_recorded']);
  const delegation = await replayDelegation(dir);
  const harness = delegation.rows.find(row => row.arm === 'harness-plain'), native = delegation.rows.find(row => row.arm === 'native');
  assert.equal(harness.events, 7);
  assert.equal(native.events, null);
  assert.match(native.reason, /capacidad ausente/);
  const report = renderReport({ configuration: {}, scenarios: [], delegation });
  assert.match(report, /n\/d \(capacidad ausente\)/);
  assert.doesNotMatch(report, /\| native \| 1 \| 0 \|/);
  for (const limit of LIMITS) assert.ok(report.includes(limit));
});

test('el informe del repositorio documenta el protocolo y no contiene resultados inventados', async () => {
  const text = await readFile(path.join(project, 'reports', 'task-events-benchmark.md'), 'utf8');
  for (const part of [/benchmark-task-events\.mjs/, /benchmark-delegation\.mjs/, /SINTÉTIC/, /Resultados observados/, /Límites/, /webhook/i]) assert.match(text, part);
  assert.match(text, /no se registran resultados|ninguna medición registrada/i);
  assert.doesNotMatch(text, /\|\s*\d+(?:[.,]\d+)?\s*\|\s*\d+(?:[.,]\d+)?\s*\|\s*\d+(?:[.,]\d+)?\s*\|/);   // sin filas numéricas de resultados
});
