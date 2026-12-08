// Oráculo oculto de K-B (lienzo: dueño cerrado, un grupo por objeto y un solo reloj).
// Uso: ADR_WORKSPACE=<raíz del workspace> node --test <esta ruta>. Solo prueba la interfaz declarada en el objetivo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const W = process.env.ADR_WORKSPACE;
if (!W) throw new Error('falta ADR_WORKSPACE');
const { loadModule } = await import(pathToFileURL(join(W, 'apps/desktop/test/load.mjs')).href);
const load = (rel) => loadModule(join(W, rel));
const MODEL = 'apps/desktop/src/renderer/mesa/objects/model.ts';
const UI_OBJECTS = 'packages/ui/src/patterns/canvas/objects.ts';
const CLOCK = 'apps/desktop/src/renderer/mesa/clock.ts';

const group = (id, box, fields = {}) => ({ id, kind: 'group', title: id, tone: 'blue', collapsed: false, ...box, ...fields });
const note = (id, x, y, fields = {}) => ({ id, kind: 'note', x, y, width: 100, height: 100, markdown: `# ${id}`, version: 1, ...fields });
const session = (id) => ({ id, title: id, messages: [], queue: [] });
const ids = (members) => members.map((member) => member.id).sort();
const BIG = { x: 0, y: 0, width: 1000, height: 1000 };
const SMALL = { x: 0, y: 0, width: 400, height: 400 };

/* ---------- members: membersOf ---------- */

test('membersOf: un objeto o una sesión pertenece solo al grupo más pequeño por área que lo contiene', async () => {
  const model = await load(MODEL);
  const big = group('grande', BIG);
  const small = group('pequeño', SMALL);
  const docs = [big, small, note('dentro', 100, 100), note('fuera', 600, 600)];
  const sessions = [session('s-dentro'), session('s-fuera')];
  const boxes = new Map([['s-dentro', { x: 50, y: 50, width: 100, height: 100 }], ['s-fuera', { x: 700, y: 700, width: 100, height: 100 }]]);
  assert.deepEqual(ids(model.membersOf(small, docs, sessions, boxes)), ['dentro', 's-dentro']);
  assert.deepEqual(ids(model.membersOf(big, docs, sessions, boxes)), ['fuera', 's-fuera']);
  /* El orden en docs no decide cuál es el más pequeño. */
  const reversed = [small, big, note('dentro', 100, 100)];
  assert.deepEqual(ids(model.membersOf(big, reversed, [], new Map())), []);
  assert.deepEqual(ids(model.membersOf(small, reversed, [], new Map())), ['dentro']);
});

test('membersOf: un grupo oculto no cuenta como grupo más pequeño', async () => {
  const model = await load(MODEL);
  const big = group('grande', BIG);
  const hidden = group('oculto', SMALL, { hidden: true });
  const sessions = [session('s')];
  const boxes = new Map([['s', { x: 50, y: 50, width: 100, height: 100 }]]);
  assert.deepEqual(ids(model.membersOf(big, [big, hidden, note('n', 100, 100)], sessions, boxes)), ['n', 's']);
});

test('membersOf: un grupo de otro espacio no cuenta como grupo más pequeño', async () => {
  const model = await load(MODEL);
  const big = group('grande', BIG, { spaceId: 'a' });
  const other = group('otro', SMALL, { spaceId: 'b' });
  const sessions = [session('s')];
  const boxes = new Map([['s', { x: 50, y: 50, width: 100, height: 100 }]]);
  assert.deepEqual(ids(model.membersOf(big, [big, other, note('n', 100, 100, { spaceId: 'a' })], sessions, boxes)), ['n', 's']);
});

test('membersOf: si empatan en área, gana el primero en docs', async () => {
  const model = await load(MODEL);
  const first = group('primero', BIG);
  const second = group('segundo', BIG);
  const docs = [first, second, note('n', 100, 100)];
  const sessions = [session('s')];
  const boxes = new Map([['s', { x: 50, y: 50, width: 100, height: 100 }]]);
  assert.deepEqual(ids(model.membersOf(first, docs, sessions, boxes)), ['n', 's']);
  assert.deepEqual(ids(model.membersOf(second, docs, sessions, boxes)), []);
});

/* ---------- members: dueño cerrado ---------- */

const CLOSED = (id) => ({ id, title: 'Sesión cerrada', tone: 'paused', word: 'Cerrada', closed: true });

test('si la sesión dueña ya no está, toNote, toImage y toBrowser llevan el dueño cerrado', async () => {
  const model = await load(MODEL);
  assert.deepEqual(model.toNote(note('n', 0, 0, { owner: 'ida' }), [session('otra')], 0).owner, CLOSED('ida'));
  const image = { id: 'i', kind: 'image', x: 0, y: 0, width: 100, height: 100, title: 'Captura', mime: 'image/png', origin: 'pasted', version: 1, owner: 'ida' };
  assert.deepEqual(model.toImage(image, 'blob:x', [], 0).owner, CLOSED('ida'));
  assert.deepEqual(model.toBrowser({ id: 'b', title: 'B', url: 'https://a.test', owner: 'ida' }, undefined, 0, []).owner, CLOSED('ida'));
});

test('si la sesión dueña sigue, el dueño no está cerrado', async () => {
  const model = await load(MODEL);
  const owner = model.toNote(note('n', 0, 0, { owner: 's1' }), [session('s1')], 0).owner;
  assert.equal(owner.id, 's1');
  assert.notEqual(owner.closed, true);
});

/* ---------- ownerview ---------- */

test('ownerChipOf: cerrado → sin punto vivo ni navegación; vivo → ambos', async () => {
  const { ownerChipOf } = await load(UI_OBJECTS);
  assert.deepEqual(ownerChipOf(CLOSED('x')), { live: false, navigable: false });
  assert.deepEqual(ownerChipOf({ id: 'x', title: 'Sesión', tone: 'working', word: 'Trabajando' }), { live: true, navigable: true });
  assert.deepEqual(ownerChipOf({ id: 'x', title: 'Sesión', tone: 'working', word: 'Trabajando', closed: false }), { live: true, navigable: true });
});

/* ---------- clock ---------- */

function fakeTimers(start = 1_000) {
  const state = { t: start, started: [], cleared: [], live: new Map(), next: 1 };
  return {
    state,
    setInterval(fn, ms) { const handle = { n: state.next++ }; state.started.push({ handle, ms }); state.live.set(handle, fn); return handle; },
    clearInterval(handle) { state.cleared.push(handle); state.live.delete(handle); },
    now: () => state.t,
    fire(t) { state.t = t; for (const fn of [...state.live.values()]) fn(); },
  };
}

test('createClock: un solo setInterval con tres suscriptores, y clearInterval al quedar cero', async () => {
  const { createClock } = await load(CLOCK);
  const timers = fakeTimers();
  const clock = createClock(60_000, timers);
  assert.equal(clock.active(), false);
  assert.equal(timers.state.started.length, 0, 'sin suscriptores no hay intervalo');
  const calls = { a: 0, b: 0, c: 0 };
  const offs = Object.keys(calls).map((name) => clock.subscribe(() => { calls[name] += 1; }));
  assert.equal(timers.state.started.length, 1);
  assert.equal(timers.state.started[0].ms, 60_000);
  assert.equal(clock.active(), true);
  timers.fire(61_000);
  assert.deepEqual(calls, { a: 1, b: 1, c: 1 });
  offs[0]();
  offs[1]();
  assert.equal(timers.state.cleared.length, 0, 'aún queda un suscriptor');
  assert.equal(clock.active(), true);
  timers.fire(121_000);
  assert.deepEqual(calls, { a: 1, b: 1, c: 2 });
  offs[2]();
  assert.deepEqual(timers.state.cleared, [timers.state.started[0].handle]);
  assert.equal(clock.active(), false);
  clock.subscribe(() => {});
  assert.equal(timers.state.started.length, 2, 'con un suscriptor nuevo vuelve a haber un intervalo');
  assert.equal(clock.active(), true);
});

test('createClock: now() da el instante de la última marca y no cambia entre marcas', async () => {
  const { createClock } = await load(CLOCK);
  const timers = fakeTimers(5_000);
  const clock = createClock(1_000, timers);
  clock.subscribe(() => {});
  timers.fire(6_000);
  assert.equal(clock.now(), 6_000);
  timers.state.t = 6_500;
  assert.equal(clock.now(), 6_000);
  timers.fire(7_000);
  assert.equal(clock.now(), 7_000);
});

test('minuteClock y useNow existen; minuteClock no tiene intervalo sin suscriptores', async () => {
  const mod = await load(CLOCK);
  assert.equal(typeof mod.useNow, 'function');
  assert.equal(typeof mod.minuteClock?.subscribe, 'function');
  assert.equal(mod.minuteClock.active(), false);
});

test('los dos hooks del lienzo ya no tienen su propio setInterval', async () => {
  for (const rel of ['apps/desktop/src/renderer/mesa/objects/useCanvasObjects.tsx', 'apps/desktop/src/renderer/mesa/comments/useCanvasComments.tsx']) {
    const text = await readFile(join(W, rel), 'utf8');
    assert.doesNotMatch(text, /setInterval\s*\(/, rel);
  }
});
