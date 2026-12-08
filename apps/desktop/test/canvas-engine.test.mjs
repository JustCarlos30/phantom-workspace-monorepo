import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';

const camera = await loadModule('../../../packages/ui/src/patterns/canvas/engine/camera.ts');

/** Dónde queda en pantalla una caja del plano tras volar a `target` a la escala `z` (el vuelo centra `target`). */
const landed = (rect, target, z, width, height) => {
  const cam = camera.centerOn(target, width, height, z);
  return { left: cam.x + rect.x * z, top: cam.y + rect.y * z, right: cam.x + (rect.x + rect.width) * z, bottom: cam.y + (rect.y + rect.height) * z };
};

/* ---------- Volar a un nodo sin dejarlo bajo los instrumentos ---------- */

test('sin nada que tape, volar a un nodo lo centra como siempre', () => {
  const rect = { x: 100, y: -40, width: 520, height: 660 };
  assert.deepEqual(camera.focusTarget(rect, 1.25, 1440, 900), rect);
});

test('a una escala a la que no cabe, una sesión queda con el pie sobre el centro de mandos (1440×900)', () => {
  const rect = { x: 0, y: 0, width: 520, height: 660 };
  const occlusion = { left: 300, top: 64, bottom: 80 };
  const at = landed(rect, camera.focusTarget(rect, 1.25, 1440, 900, occlusion), 1.25, 1440, 900);
  assert.equal(Math.round(at.bottom), 820, 'el borde inferior, justo encima de la franja tapada');
  assert.ok(at.top < 64, 'lo que no cabe sale por arriba');
  assert.equal(Math.round((at.left + at.right) / 2), 300 + (1440 - 300) / 2, 'centrada en el ancho libre, no en la ventana');
});

test('una sesión con el alto por defecto cabe entera a 125 % entre la barra y el centro de mandos (1440×900)', () => {
  const rect = { x: 0, y: 0, width: 520, height: 600 };
  const occlusion = { top: 64, bottom: 80 };
  const z = camera.focusZoom(rect.height, 1.25, 900, occlusion);
  assert.equal(z, 1.25, 'cabe: no se toca la escala');
  const at = landed(rect, camera.focusTarget(rect, z, 1440, 900, occlusion), z, 1440, 900);
  assert.ok(at.top >= 64 && at.bottom <= 820, 'cabecera bajo la barra no, pie bajo el centro de mandos tampoco');
});

test('una sesión guardada más alta baja de escala hasta caber, sin salir de la banda cercana', () => {
  const rect = { x: 0, y: 0, width: 520, height: 660 };
  const occlusion = { top: 64, bottom: 80 };
  const z = camera.focusZoom(rect.height, 1.25, 900, occlusion);
  assert.ok(Math.abs(z - 756 / 660) < 1e-9, 'la escala que ajusta su alto al libre');
  assert.equal(camera.bandFor(z, 'near'), 'near', 'el vuelo llega en la cercana y esa escala la sostiene');
  const at = landed(rect, camera.focusTarget(rect, z, 1440, 900, occlusion), z, 1440, 900);
  assert.ok(Math.round(at.top) >= 64 && Math.round(at.bottom) <= 820, 'entera en lo libre');
  assert.equal(camera.focusZoom(rect.height, 2, 900, occlusion), z, 'también si se venía con más zoom');
});

test('si ni en el mínimo de la banda cercana cabe, se queda en ese mínimo con el pie sobre el centro de mandos', () => {
  const rect = { x: 0, y: 0, width: 520, height: 900 };
  const occlusion = { top: 64, bottom: 80 };
  const z = camera.focusZoom(rect.height, 1.25, 900, occlusion);
  assert.equal(z, camera.NEAR_FLOOR);
  assert.equal(camera.bandFor(z, 'near'), 'near', 'el mínimo sigue siendo banda cercana');
  assert.equal(camera.bandFor(z - 0.01, 'near'), 'mid');
  const at = landed(rect, camera.focusTarget(rect, z, 1440, 900, occlusion), z, 1440, 900);
  assert.equal(Math.round(at.bottom), 820);
  assert.ok(at.top < 64, 'lo que no cabe sale por arriba');
  assert.equal(camera.focusZoom(700, 1.25, 900), 1.25, 'sin nada que tape, el alto libre es la ventana');
});

test('un nodo que cabe queda centrado en el alto libre', () => {
  const rect = { x: 40, y: 40, width: 360, height: 420 };
  const at = landed(rect, camera.focusTarget(rect, 1.25, 1440, 900, { top: 64, bottom: 80 }), 1.25, 1440, 900);
  assert.equal(Math.round((at.top + at.bottom) / 2), 64 + (820 - 64) / 2);
  assert.ok(at.top >= 64 && at.bottom <= 820);
});

test('una conversación muy alta no echa el nodo de la vista: de la franja inferior cuenta hasta el 40 % del alto', () => {
  const rect = { x: 0, y: 0, width: 520, height: 660 };
  const at = landed(rect, camera.focusTarget(rect, 1.25, 1440, 900, { bottom: 700 }), 1.25, 1440, 900);
  assert.equal(Math.round(at.bottom), 900 - 900 * camera.OCCLUDE_BOTTOM_MAX);
});

/* ---------- Selección múltiple ---------- */

const selection = await loadModule('../../../packages/ui/src/patterns/canvas/selection.ts');
const BOXES = [
  { id: 'a', x: 0, y: 0, width: 100, height: 100 },
  { id: 'b', x: 200, y: 0, width: 100, height: 100 },
  { id: 'c', x: 0, y: 300, width: 100, height: 100 },
];

test('el marco coge lo que toca, se arrastre hacia donde se arrastre, y suma a lo que había', () => {
  const marquee = selection.rectBetween({ x: 250, y: 50 }, { x: 50, y: -20 });
  assert.deepEqual(marquee, { x: 50, y: -20, width: 200, height: 70 });
  assert.deepEqual(selection.nodesIn(marquee, BOXES), ['a', 'b'], 'basta con tocarlos; c queda fuera');
  assert.deepEqual(selection.nodesIn({ x: 100, y: 0, width: 100, height: 100 }, BOXES), [], 'rozar el borde no es tocar');
  assert.deepEqual(selection.mergeSelected(['c', 'a'], ['a', 'b']), ['c', 'a', 'b']);
});

test('Mayús + clic mete al que no estaba y saca al que estaba', () => {
  assert.deepEqual(selection.toggleSelected(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(selection.toggleSelected(['a', 'b'], 'a'), ['b']);
  assert.equal(selection.sameSelection(['a', 'b'], ['a', 'b']), true);
  assert.equal(selection.sameSelection(['a', 'b'], ['b', 'a']), false);
});

test('la caja del conjunto encierra a todos', () => {
  assert.deepEqual(selection.boundsOf(BOXES.slice(0, 2)), { x: 0, y: 0, width: 300, height: 100 });
  assert.equal(selection.boundsOf([]), undefined);
});

test('el imán pega el conjunto al vecino cuando queda cerca en pantalla, y no si queda lejos', () => {
  const group = selection.boundsOf(BOXES.slice(0, 2));
  const neighbour = [{ x: 0, y: 300, width: 100, height: 100 }];
  /* Bajar 196: el borde inferior del conjunto queda a 4 px del superior del vecino. */
  assert.deepEqual(selection.snapDelta(group, 0, 196, neighbour, 1), { dx: 0, dy: 200 });
  assert.deepEqual(selection.snapDelta(group, 0, 150, neighbour, 1), { dx: 0, dy: 150 }, 'a 50 px no hay imán');
  /* Alejado al 50 %, 4 px de pantalla son 8 del plano: 190 ya no llega (10 > 12 sí; 20 no). */
  assert.deepEqual(selection.snapDelta(group, 0, 190, neighbour, 0.5), { dx: 0, dy: 200 });
  assert.deepEqual(selection.snapDelta(group, 0, 180, neighbour, 0.5), { dx: 0, dy: 180 });
  assert.deepEqual(selection.snapDelta(group, 3, 0, neighbour, 1), { dx: 0, dy: 0 }, 'borde izquierdo con borde izquierdo');
});

test('las flechas mueven la selección 8 px, 48 con Mayús', () => {
  assert.deepEqual(selection.selectionNudge('ArrowLeft', false), { dx: -8, dy: 0 });
  assert.deepEqual(selection.selectionNudge('ArrowDown', true), { dx: 0, dy: 48 });
  assert.equal(selection.selectionNudge('Enter', false), undefined);
  assert.equal(selection.selectionLabel(1), '1 seleccionado');
  assert.equal(selection.selectionLabel(3), '3 seleccionados');
});
