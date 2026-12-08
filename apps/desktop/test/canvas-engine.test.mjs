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

test('una sesión que no cabe entre la barra y el centro de mandos queda con el pie sobre el centro de mandos (1440×900)', () => {
  const rect = { x: 0, y: 0, width: 520, height: 660 };
  const occlusion = { left: 300, top: 64, bottom: 80 };
  const at = landed(rect, camera.focusTarget(rect, 1.25, 1440, 900, occlusion), 1.25, 1440, 900);
  assert.equal(Math.round(at.bottom), 820, 'el borde inferior, justo encima de la franja tapada');
  assert.ok(at.top < 64, 'lo que no cabe sale por arriba');
  assert.equal(Math.round((at.left + at.right) / 2), 300 + (1440 - 300) / 2, 'centrada en el ancho libre, no en la ventana');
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
