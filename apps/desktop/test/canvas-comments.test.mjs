import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';

const shared = await loadModule('../src/shared/canvas-comments.ts');
const host = await loadModule('../src/main/canvas-comments.ts');
const view = await loadModule('../src/renderer/mesa/comments/model.ts');

const message = (id, author, text, createdAt = '2026-12-07T10:00:00.000Z') => ({ id, author, text, createdAt });
const comment = (extra = {}) => ({ id: 'c1', number: 1, nodeId: null, x: 120, y: 80, resolved: false, messages: [message('m1', 'Tú', 'Revisa este borde')], ...extra });

/* ---------- Lo que llega del host ---------- */

test('los hilos del host se leen numerados por su posición, y lo que no es un hilo se salta sin romper', () => {
  const raw = [
    { id: 'a', nodeId: 'n1', x: 0.25, y: 0.5, resolved: false, messages: [message('m1', 'Tú', 'Hola')], handoff: { status: 'queued', updatedAt: 'x' }, createdAt: 'x' },
    { id: 'roto', x: 'no', y: 0, resolved: false, messages: [] },
    { id: 'b', nodeId: null, x: 10, y: 20, spaceId: 'esp', resolved: true, messages: [message('m2', 'Tú', 'Listo')] },
  ];
  const read = host.readComments(raw);
  assert.deepEqual(read.map(item => [item.id, item.number]), [['a', 1], ['b', 3]], 'el número es el del host aunque falte el de en medio');
  assert.deepEqual(read[0].handoff, { status: 'queued' });
  assert.equal(read[1].spaceId, 'esp');
  assert.deepEqual(host.readComments(undefined), []);
});

test('las órdenes del renderer se validan enteras: texto vacío, campos de más y coordenadas absurdas no pasan', () => {
  const ok = host.commentCommandSchema.parse({ type: 'add', x: 10, y: 20, text: '  Mira esto  ' });
  assert.equal(ok.text, 'Mira esto');
  assert.throws(() => host.commentCommandSchema.parse({ type: 'add', x: 10, y: 20, text: '   ' }));
  assert.throws(() => host.commentCommandSchema.parse({ type: 'add', x: Infinity, y: 0, text: 'a' }));
  assert.throws(() => host.commentCommandSchema.parse({ type: 'reply', id: 'c1', text: 'a', author: 'Otro' }));
  assert.throws(() => host.commentCommandSchema.parse({ type: 'assign', id: 'c1', sessionId: '../x' }));
});

/* ---------- Órdenes contra el host ---------- */

function link(comments = [comment()]) {
  const calls = [];
  return {
    calls,
    request: async (method, payload) => { calls.push([method, payload]); if (method === 'chat.send' && payload.nodeId === 'rota') throw new Error('sin motor'); return {}; },
    project: () => ({ id: 'p1' }),
    node: id => ({ n1: { id: 'n1', type: 'note', title: 'Plan' }, s1: { id: 's1', type: 'terminal', title: 'Login' } })[id],
    session: id => ({ s1: { id: 's1', title: 'Arreglar «login»' }, rota: { id: 'rota', title: 'Rota' } })[id],
    comments: () => comments,
  };
}

test('clavar un comentario: sobre un nodo va su id y no el espacio; en el lienzo, el espacio', async () => {
  const on = link();
  await host.runComment(on, { type: 'add', nodeId: 'n1', x: 0.5, y: 0.25, spaceId: 'esp', text: 'Aquí' });
  assert.deepEqual(on.calls, [['comment.add', { workspaceId: 'p1', nodeId: 'n1', x: 0.5, y: 0.25, text: 'Aquí' }]]);
  const loose = link();
  await host.runComment(loose, { type: 'add', x: 300, y: -40, spaceId: 'esp', text: 'Aquí' });
  assert.deepEqual(loose.calls[0][1], { workspaceId: 'p1', x: 300, y: -40, spaceId: 'esp', text: 'Aquí' });
  await assert.rejects(host.runComment(link(), { type: 'add', nodeId: 'ido', x: 0, y: 0, text: 'a' }), /ya no está/);
});

test('responder, resolver y borrar van al hilo que existe; uno que ya no está se dice', async () => {
  const on = link();
  await host.runComment(on, { type: 'reply', id: 'c1', text: 'Hecho' });
  await host.runComment(on, { type: 'resolve', id: 'c1', resolved: true });
  await host.runComment(on, { type: 'remove', id: 'c1' });
  assert.deepEqual(on.calls, [
    ['comment.reply', { workspaceId: 'p1', id: 'c1', text: 'Hecho' }],
    ['comment.update', { workspaceId: 'p1', id: 'c1', patch: { resolved: true } }],
    ['comment.remove', { workspaceId: 'p1', id: 'c1' }],
  ]);
  await assert.rejects(host.runComment(on, { type: 'reply', id: 'otro', text: 'a' }), /ya no existe/);
});

test('enviar a una sesión: primero el encargo por el chat y después la anotación en el hilo', async () => {
  const on = link([comment({ nodeId: 'n1', x: 0.5, y: 0.25, number: 3 })]);
  await host.runComment(on, { type: 'assign', id: 'c1', sessionId: 's1' });
  assert.deepEqual(on.calls.map(call => call[0]), ['chat.send', 'comment.reply']);
  const [, sent] = on.calls[0];
  assert.equal(sent.nodeId, 's1');
  assert.match(sent.text, /^\[phantom:comentario c1\]/);
  assert.match(sent.text, /comentario #3 del lienzo, clavado sobre la nota «Plan», al 50 % desde la izquierda y al 25 % desde arriba/);
  assert.match(sent.text, /- Tú: Revisa este borde/);
  assert.deepEqual(on.calls[1][1], { workspaceId: 'p1', id: 'c1', text: 'Encargado a «Arreglar login» · sesión s1', author: 'Encargo' });
});

test('si la sesión no recibe el encargo, el hilo no dice que se encargó', async () => {
  const on = link();
  await assert.rejects(host.runComment(on, { type: 'assign', id: 'c1', sessionId: 'rota' }), /sin motor/);
  assert.deepEqual(on.calls.map(call => call[0]), ['chat.send']);
  await assert.rejects(host.runComment(link(), { type: 'assign', id: 'c1', sessionId: 'ajena' }), /no pertenece/);
});

/* ---------- Modelo ---------- */

test('el encargado sale de la última anotación del hilo, y las anotaciones no cuentan como respuestas', () => {
  const thread = comment({ messages: [message('m1', 'Tú', 'Mira'), message('m2', 'Encargo', shared.assignNote('s1', 'Login')), message('m3', 'Tú', 'Gracias'), message('m4', 'Encargo', shared.assignNote('s2', 'Otra «cosa»'), '2026-12-07T11:00:00.000Z')] });
  assert.deepEqual(shared.assigneeOf(thread), { sessionId: 's2', title: 'Otra cosa', at: '2026-12-07T11:00:00.000Z' });
  assert.deepEqual(shared.repliesOf(thread).map(item => item.id), ['m3']);
  assert.equal(shared.assigneeOf(comment()), undefined);
  assert.equal(shared.assigneeOf(comment({ messages: [message('m1', 'Encargo', shared.assignNote('s1', 'x'))] })), undefined, 'el primer mensaje es el comentario, no un encargo');
  assert.equal(shared.assigneeOf(comment({ messages: [message('m1', 'Tú', 'a'), message('m2', 'Tú', shared.assignNote('s1', 'x'))] })), undefined, 'escribirlo a mano no encarga nada');
});

test('la edad se dice corta', () => {
  const now = Date.parse('2026-12-07T12:00:00.000Z');
  assert.equal(shared.commentAge('2026-12-07T11:59:30.000Z', now), 'ahora');
  assert.equal(shared.commentAge('2026-12-07T11:48:00.000Z', now), '12 min');
  assert.equal(shared.commentAge('2026-12-07T09:00:00.000Z', now), '3 h');
  assert.equal(shared.commentAge('2026-12-05T09:00:00.000Z', now), '2 d');
  assert.equal(shared.commentAge('nada', now), 'ahora');
});

test('se pintan los hilos del espacio en pantalla: el de un nodo va con su nodo y el de un espacio borrado vuelve al principal', () => {
  const nodes = { n1: { box: { x: 100, y: 200, width: 400, height: 300 }, spaceId: 'esp' } };
  const all = [
    comment({ id: 'suelto', x: 10, y: 20 }),
    comment({ id: 'en-esp', x: 5, y: 6, spaceId: 'esp' }),
    comment({ id: 'huerfano', x: 7, y: 8, spaceId: 'borrado' }),
    comment({ id: 'en-nodo', nodeId: 'n1', x: 0.5, y: 0.25, spaceId: 'mentira' }),
    comment({ id: 'sin-nodo', nodeId: 'cerrado', x: 0.5, y: 0.5 }),
  ];
  const exists = id => id === 'esp';
  const placed = (space) => view.placedComments(all, space, id => nodes[id], exists).map(item => [item.comment.id, item.x, item.y]);
  assert.deepEqual(placed(''), [['suelto', 10, 20], ['huerfano', 7, 8]]);
  assert.deepEqual(placed('esp'), [['en-esp', 5, 6], ['en-nodo', 300, 275]]);
});

test('el hilo se cuenta con quien lo tiene: la sesión encargada y cómo va, o Phantom y el estado de la entrega', () => {
  const now = Date.parse('2026-12-07T10:05:00.000Z');
  const none = () => undefined;
  assert.deepEqual(view.toThread(comment(), now, none), { id: 'c1', author: 'Tú', text: 'Revisa este borde', age: '5 min' });
  const assigned = comment({ messages: [message('m1', 'Tú', 'Mira'), message('m2', 'Encargo', shared.assignNote('s1', 'Login')), message('m3', 'Tú', 'Va')] });
  assert.deepEqual(view.toThread(assigned, now, id => (id === 's1' ? { title: 'Login nuevo', tone: 'working', word: 'Trabajando' } : undefined)), {
    id: 'c1', author: 'Tú', text: 'Mira', age: '5 min', replies: 1, assignee: { kind: 'session', title: 'Login nuevo' }, outcome: { tone: 'working', word: 'Trabajando' },
  });
  assert.deepEqual(view.toThread(assigned, now, none).assignee, { kind: 'session', title: 'Login' }, 'la sesión ya no está: queda el nombre con el que se encargó');
  const handed = view.toThread(comment({ handoff: { status: 'failed', error: 'x' }, resolved: true }), now, none);
  assert.deepEqual([handed.assignee, handed.outcome, handed.resolved], [{ kind: 'titi', title: 'Phantom' }, { tone: 'error', word: 'No se envió' }, true]);
});
