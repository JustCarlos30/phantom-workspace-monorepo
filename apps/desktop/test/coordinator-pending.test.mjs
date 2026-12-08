import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadModule, until } from './load.mjs';
const { CoordinatorController, preamble, carriedSummary, CONSOLIDATE_PROMPT } = await loadModule('../src/main/coordinator.ts');
const { PendingSummaryFile } = await loadModule('../src/main/coordinator-pending.ts');
const { parseChat } = await loadModule('../src/main/workspace.ts');
const { stripProtocol } = await loadModule('../src/shared/coordinator.ts');

const project = { id: 'p1', name: 'Proyecto', path: '/repos/proyecto', branch: 'main' };
const FULL = { contextTokens: 170_000, contextWindow: 200_000 };
const SUMMARY = 'Carlos pidió el despliegue; sesión s1 abierta.';
const text = message => message.parts.map(part => part.text ?? '').join('');

/** El host sobrevive a la app: guarda el hilo entre un controlador y el siguiente. `fail` rechaza un RPC concreto. */
function fakeHost() {
  const host = { messages: [], queue: [], running: false, meta: {}, seq: 0, sent: [], fail: undefined, controller: undefined };
  const start = message => { host.running = true; host.messages.push({ id: `u${++host.seq}`, role: 'user', status: 'done', parts: [{ type: 'text', text: message }] }, { id: `a${host.seq}`, role: 'assistant', status: 'streaming', parts: [] }); };
  host.finish = (said, usage) => {
    const reply = host.messages.at(-1); reply.parts = [{ type: 'text', text: said }]; reply.status = 'done'; host.running = false;
    if (usage) host.meta = usage;
    host.controller?.event({ type: 'chat.update', workspaceId: 'p1', nodeId: 'phantom:p1' });
  };
  host.request = async (method, payload = {}) => {
    if (host.fail?.(method, payload)) throw new Error('La app murió aquí');
    if (method === 'chat.get') return structuredClone({ provider: 'claude', running: host.running, mode: 'ask', meta: host.meta, messages: host.messages, queue: host.queue });
    if (method === 'chat.send') { host.sent.push(payload.text); start(payload.text); return { ok: true }; }
    if (method === 'chat.clear') { host.messages = []; host.queue = []; host.meta = {}; return { ok: true }; }
    if (method === 'chat.configure') return { ok: true };
    throw new Error(`RPC inesperado ${method}`);
  };
  return host;
}
function boot(host, pending) {
  const published = [];
  const controller = new CoordinatorController(host, snapshot => published.push(snapshot), { parseChat, pollMs: 5, turnTimeoutMs: 400, pending });
  host.controller = controller; controller.setProject(project); controller.connection(true);
  return { controller, published };
}
async function home(run) {
  const directory = await mkdtemp(path.join(tmpdir(), 'phantom-pending-'));
  try { await run(path.join(directory, 'perfil', 'coordinator-pending.json')); } finally { await rm(directory, { recursive: true, force: true }); }
}
/** Lleva el hilo al umbral y compacta; `dieAt` decide en qué RPC «muere la app». */
async function compactUntil(host, file, dieAt) {
  const first = boot(host, new PendingSummaryFile(file));
  await first.controller.send('Prepara el despliegue');
  host.finish('Abro la sesión.', FULL);
  await until(() => host.sent.includes(CONSOLIDATE_PROMPT));
  host.fail = dieAt;
  host.finish(`<resumen-hilo>\n${SUMMARY}\n</resumen-hilo>`);
  await until(() => first.published.at(-1).compactionError || first.published.at(-1).compactions === 1);
  first.controller.close(); host.fail = undefined; host.controller = undefined;
  return first;
}

test('el archivo de pendientes guarda por proyecto, de forma atómica, y un archivo dañado cuenta como vacío', async () => home(async file => {
  const store = new PendingSummaryFile(file, () => new Date('2026-12-07T10:00:00Z'));
  assert.equal(await store.get('p1'), undefined);
  await Promise.all([store.set('p1', 'uno'), store.set('p2', 'dos')]);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { version: 1, pending: { p1: { summary: 'uno', savedAt: '2026-12-07T10:00:00.000Z' }, p2: { summary: 'dos', savedAt: '2026-12-07T10:00:00.000Z' } } });
  assert.equal(await new PendingSummaryFile(file).get('p2'), 'dos', 'otra instancia (otro arranque) lo lee');
  await store.clear('p1');
  assert.deepEqual([await store.get('p1'), await store.get('p2')], [undefined, 'dos']);
  await writeFile(file, '{roto');
  assert.equal(await store.get('p2'), undefined);
  await store.set('p3', 'tres');
  assert.equal(await store.get('p3'), 'tres');
}));

test('una compactación completa no deja pendiente', async () => home(async file => {
  const host = fakeHost();
  const first = await compactUntil(host, file, undefined);
  assert.equal(first.published.at(-1).compactions, 1);
  assert.equal(await new PendingSummaryFile(file).get('p1'), undefined);
}));

test('si la app muere entre chat.clear y el arranque del hilo, el siguiente arranque entrega el resumen con el primer mensaje', async () => home(async file => {
  const host = fakeHost();
  await compactUntil(host, file, (method, payload) => method === 'chat.send' && payload.text.includes('el hilo anterior se reinició'));
  assert.deepEqual(host.messages, [], 'el hilo quedó borrado y sin resumen');
  assert.equal(await new PendingSummaryFile(file).get('p1'), SUMMARY, 'pero el resumen está apuntado en el perfil');

  // Otro arranque de la app: controlador y almacén nuevos sobre el mismo archivo.
  const second = boot(host, new PendingSummaryFile(file));
  await until(() => second.published.at(-1)?.phase === 'idle');
  assert.equal(host.sent.length, 2, 'abrir la app no gasta un turno por su cuenta');
  await second.controller.send('¿Cómo íbamos?');
  const sent = host.sent.at(-1);
  assert.ok(sent.startsWith(preamble(project)) && sent.includes(carriedSummary(SUMMARY)) && sent.endsWith('\n\n¿Cómo íbamos?'));
  assert.equal(stripProtocol(sent), '¿Cómo íbamos?', 'en la isla solo se ve lo que escribió Carlos');
  assert.equal(await new PendingSummaryFile(file).get('p1'), undefined, 'entregado: el pendiente se quita');
  host.finish('Seguimos con el despliegue.');
  await second.controller.send('Sigue');
  assert.equal(host.sent.at(-1), 'Sigue', 'no se entrega dos veces');
  second.controller.close();
}));

test('si el envío con el resumen falla, el pendiente sigue ahí para el siguiente intento', async () => home(async file => {
  const host = fakeHost();
  await compactUntil(host, file, (method, payload) => method === 'chat.send' && payload.text.includes('el hilo anterior se reinició'));
  const second = boot(host, new PendingSummaryFile(file));
  await until(() => second.published.at(-1)?.phase === 'idle');
  host.fail = method => method === 'chat.send';
  await assert.rejects(second.controller.send('uno'), /murió/);
  host.fail = undefined;
  await second.controller.send('dos');
  assert.ok(host.sent.at(-1).includes(carriedSummary(SUMMARY)));
  second.controller.close();
}));

test('si la app muere antes de chat.clear el hilo sigue entero y el pendiente se descarta', async () => home(async file => {
  const host = fakeHost();
  await compactUntil(host, file, method => method === 'chat.clear');
  assert.equal(host.messages.length, 4, 'nada se borró');
  assert.equal(await new PendingSummaryFile(file).get('p1'), SUMMARY);
  const second = boot(host, new PendingSummaryFile(file));
  await until(() => second.published.at(-1)?.phase === 'idle');
  host.meta = {};
  await second.controller.send('Sigue');
  assert.equal(host.sent.at(-1), 'Sigue', 'el hilo ya contiene todo: no se repite el resumen');
  assert.equal(await new PendingSummaryFile(file).get('p1'), undefined);
  second.controller.close();
}));

test('si el arranque sí llegó al host pero no dio tiempo a quitar el pendiente, no se entrega dos veces', async () => home(async file => {
  const host = fakeHost();
  const store = new PendingSummaryFile(file);
  const failing = { get: id => store.get(id), set: (id, summary) => store.set(id, summary), clear: async () => { throw new Error('disco lleno'); } };
  const first = boot(host, failing);
  await first.controller.send('Prepara el despliegue'); host.finish('Abro la sesión.', FULL);
  await until(() => host.sent.includes(CONSOLIDATE_PROMPT));
  host.finish(`<resumen-hilo>\n${SUMMARY}\n</resumen-hilo>`);
  await until(() => first.published.at(-1).compactions === 1);
  first.controller.close();
  assert.equal(await store.get('p1'), SUMMARY);
  host.finish('Listo', { contextTokens: 2000, contextWindow: 200_000 });
  const second = boot(host, new PendingSummaryFile(file));
  await until(() => second.published.at(-1)?.phase === 'idle');
  await second.controller.send('Sigue');
  assert.equal(host.sent.at(-1), 'Sigue');
  assert.equal(await store.get('p1'), undefined);
  second.controller.close();
}));
