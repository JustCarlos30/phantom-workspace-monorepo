import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, until } from './load.mjs';
const { createSessionReviews } = await loadModule('../src/renderer/data/review.ts');
const { createWorkspaceSource } = await loadModule('../src/renderer/data/workspace.ts');

const session = (id, turn, running = false) => ({ id, title: id, provider: 'claude', view: 'chat', running, project: { name: 'p', branch: 'main' }, messages: [{ id: `m${turn}`, role: 'assistant', status: running ? 'streaming' : 'done', parts: [] }] });
const file = (path, extra = {}) => ({ id: `file-${path}`, path, kind: 'modified', hunks: [{ id: `file-${path}-h1`, lines: [{ kind: 'add', new: 1, text: 'x' }] }], ...extra });
const document = (id, fields = {}) => ({
  sessionId: id, scope: 'worktree', branch: `phantom/terminal-${id}`, base: 'main', uncommitted: 1, integration: 'ready', queue: false, notes: [],
  changes: { files: 1, added: 1, removed: 0, list: [{ path: 'a.ts', added: 1, removed: 0 }] }, signatures: { 'a.ts': 'v1' },
  review: { sessionId: id, title: id, provider: 'claude', branch: `phantom/terminal-${id}`, base: 'main', files: [file('a.ts')], integration: 'ready' }, ...fields,
});
const empty = id => document(id, { changes: null, review: null, integration: undefined, uncommitted: 0, signatures: {} });

function setup(read) {
  const calls = [], delivered = [], dropped = [], shown = {};
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const bridge = { read: async id => { calls.push(id); return read(id); }, discard: async () => { throw new Error('sin guion'); }, commit: async id => empty(id), integrate: async () => ({ outcome: 'integrated', document: null }), requestChanges: async (id, text) => { calls.push(['changes', id, text]); }, resolve: async id => { calls.push(['resolve', id]); } };
  const reviews = createSessionReviews(bridge, storage);
  let published = 0;
  reviews.connect({ deliverReview: (id, review) => { delivered.push({ id, review }); shown[id] = review; }, dropReview: id => { dropped.push(id); delete shown[id]; }, reviewOf: id => shown[id] ? { review: shown[id], pass: { viewed: [], discardedFiles: [], discardedHunks: [] } } : undefined }, () => { published++; });
  return { reviews, bridge, calls, delivered, dropped, storage, published: () => published };
}

test('relee los cambios al terminar un turno, no mientras trabaja ni en cada foto', async () => {
  const s = setup(id => document(id));
  s.reviews.observe('p', true, [session('a', 1, true)]);
  assert.deepEqual(s.calls, [], 'una sesión trabajando no se lee');
  s.reviews.observe('p', true, [session('a', 1)]); s.reviews.observe('p', true, [session('a', 1)]);
  await until(() => s.delivered.length === 1);
  assert.deepEqual(s.calls, ['a'], 'la misma foto no repite la lectura');
  const shown = s.reviews.decorate(session('a', 1));
  assert.deepEqual([shown.integration, shown.changes.files, shown.project.branch, shown.project.ownWorktree, shown.chores[0].title], ['ready', 1, 'phantom/terminal-a', true, '1 archivo']);
  assert.equal(s.reviews.decorate(session('a', 1, true)).integration, undefined, 'trabajando no espera tu revisión');
  s.reviews.observe('p', true, [session('a', 2)]);
  await until(() => s.calls.length === 2);
  await until(() => s.published() === 2);
  assert.equal(s.delivered.length, 1, 'el mismo diff no abre otra vuelta');
  s.reviews.observe('p', false, [session('a', 3)]);
  assert.equal(s.calls.length, 2, 'sin host no se lee');
});

test('una vuelta nueva entrega otra revisión; lo visto se conserva solo si el archivo no cambió', async () => {
  let version = 'v1';
  const s = setup(id => document(id, { signatures: { 'a.ts': version, 'b.ts': 'fijo' }, review: { ...document(id).review, files: [file('a.ts'), file('b.ts')] } }));
  s.reviews.observe('p', true, [session('a', 1)]);
  await until(() => s.delivered.length === 1);
  assert.deepEqual(s.delivered[0].review.viewed, []);
  s.reviews.markViewed('a', ['file-a.ts', 'file-b.ts']);
  assert.deepEqual(JSON.parse(s.storage.getItem('phantom.review.viewed')), { a: { 'a.ts': 'v1', 'b.ts': 'fijo' } });
  version = 'v2';
  s.reviews.observe('p', true, [session('a', 2)]);
  await until(() => s.delivered.length === 2);
  const next = s.delivered[1].review;
  assert.deepEqual(next.viewed, ['file-b.ts']);
  assert.deepEqual(next.files.map(item => item.changedSinceViewed), [true, undefined]);
  // Otra ventana de la app (otro almacén en memoria, mismo guardado) recupera lo visto.
  const again = createSessionReviews({ read: async id => document(id, { signatures: { 'b.ts': 'fijo' }, review: { ...document(id).review, files: [file('b.ts')] } }) }, s.storage);
  const seen = [];
  again.connect({ deliverReview: (_id, review) => seen.push(review), reviewOf: () => undefined }, () => {});
  again.observe('p', true, [session('a', 2)]);
  await until(() => seen.length === 1);
  assert.deepEqual(seen[0].viewed, ['file-b.ts']);
});

test('sin cambios, al cerrar la sesión o al cambiar de proyecto la revisión se retira', async () => {
  let now = id => document(id);
  const s = setup(id => now(id));
  s.reviews.observe('p', true, [session('a', 1), session('b', 1)]);
  await until(() => s.delivered.length === 2);
  now = empty;
  s.reviews.observe('p', true, [session('a', 2), session('b', 1)]);
  await until(() => s.dropped.includes('a'));
  assert.deepEqual([s.reviews.decorate(session('a', 2)).changes, s.reviews.decorate(session('a', 2)).integration], [undefined, undefined]);
  s.reviews.observe('p', true, [session('a', 2)]);
  assert.ok(s.dropped.includes('b'));
  assert.equal(s.reviews.decorate(session('b', 1)).changes, undefined);
  s.reviews.observe('q', true, []);
  assert.equal(s.reviews.integrable('a'), false);
});

test('integrar cuenta lo que devolvió el host: en cola mientras tanto, integrada, o el motivo por el que no entró', async () => {
  const s = setup(id => document(id));
  s.reviews.observe('p', true, [session('a', 1)]);
  await until(() => s.delivered.length === 1);
  let finish;
  s.bridge.integrate = () => new Promise(resolve => { finish = resolve; });
  const pending = s.reviews.integrate('a');
  assert.equal(s.reviews.decorate(session('a', 1)).integration, 'queued');
  finish({ outcome: 'integrated', detail: 'ok', document: empty('a') }); await pending;
  assert.equal(s.reviews.decorate(session('a', 1)).integration, 'integrated');
  assert.deepEqual(s.dropped, ['a']);
  s.reviews.observe('p', true, [session('a', 2, true)]);
  assert.equal(s.reviews.decorate(session('a', 2)).integration, undefined, 'un turno nuevo deja atrás el resultado');
  s.bridge.integrate = async () => ({ outcome: 'failed', detail: 'Las pruebas fallaron', document: document('a') });
  await assert.rejects(s.reviews.integrate('a'), /Las pruebas fallaron/);
  assert.equal(s.reviews.decorate(session('a', 2)).integration, 'failed');
  s.bridge.integrate = async () => { throw new Error('host caído'); };
  await assert.rejects(s.reviews.integrate('a'), /host caído/);
  assert.equal(s.reviews.decorate(session('a', 2)).integration, 'ready', 'un fallo de la orden no deja un estado inventado');
});

test('pedir cambios lleva ruta y tramo; un descarte fallido se dice y fuerza releer', async () => {
  const s = setup(id => document(id));
  s.reviews.observe('p', true, [session('a', 1)]);
  await until(() => s.delivered.length === 1);
  await s.reviews.requestChanges('a', [{ id: 'c', fileId: 'file-a.ts', hunkId: 'h', at: 0, label: 'línea 1', text: 'renombra' }], 'respaldo');
  assert.match(s.calls.at(-1)[2], /- a\.ts, línea 1: renombra$/);
  await assert.rejects(s.reviews.discard('a', { fileId: 'file-a.ts' }), /sin guion/);
  await until(() => s.delivered.length === 2);
  s.bridge.discard = async id => empty(id);
  await s.reviews.discard('a', { fileId: 'file-a.ts' });
  assert.deepEqual(s.dropped, ['a']);
  assert.equal(await s.reviews.load('z'), true, 'review.open lee una sesión aún sin revisión');
});

test('la fuente real entrega las sesiones con sus cambios y rechaza integrar lo que no tiene rama', async () => {
  let receive;
  const chat = { provider: 'claude', running: false, queue: [], messages: [{ id: 'r', role: 'assistant', status: 'done', parts: [] }] };
  const source = createWorkspaceSource({
    limits: { onUpdate: () => () => {}, snapshot: async () => null },
    harness: { onUpdate: () => () => {}, snapshot: async () => ({ protocol: 1, revision: 0, status: { state: 'connecting' }, tasks: [], replace: true }) },
    workspace: { onUpdate: fn => { receive = fn; return () => {}; }, snapshot: () => new Promise(() => {}) },
    review: { read: async id => document(id, { scope: 'checkout', integration: undefined, branch: 'main' }) },
  });
  const observed = [], reviews = [];
  source.connect({ tasks() {}, harness() {}, patchSession() {}, deliverReview: (id, review) => reviews.push([id, review.files.length]), reviewOf: () => undefined, workspace: (_project, sessions) => observed.push(sessions) });
  receive({ revision: 1, status: { state: 'connected' }, project: { id: 'p', path: '/p', name: 'p', branch: 'main' }, sessions: [{ id: 's', title: 'S', chat }], models: {}, objects: [] });
  assert.equal(observed[0][0].changes, undefined);
  await until(() => observed.length === 2);
  assert.deepEqual([observed[1][0].changes.files, observed[1][0].integration, observed[1][0].chores[0].kind], [1, undefined, 'uncommitted']);
  assert.deepEqual(reviews, [['s', 1]]);
  assert.equal(source.integrable('s'), false);
});
