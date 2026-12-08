import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from './load.mjs';

const model = await loadModule('../src/renderer/mesa/canvas/model.ts');
const layout = await loadModule('../src/shared/layout.ts');

test('el menú de un nodo actúa sobre toda la selección solo si el nodo pulsado es parte de una de varios', () => {
  assert.deepEqual(model.menuTargets('a', ['a', 'b']), ['a', 'b']);
  assert.deepEqual(model.menuTargets('c', ['a', 'b']), ['c']);
  assert.deepEqual(model.menuTargets('a', ['a']), ['a']);
});

test('algo se puede mover a todos los espacios menos al suyo', () => {
  const spaces = [{ id: '', name: 'Principal' }, { id: 'a', name: 'Dev' }];
  assert.deepEqual(model.otherSpaces(spaces, 'a').map(space => space.id), ['']);
  assert.deepEqual(model.otherSpaces(spaces, undefined).map(space => space.id), ['a']);
});

test('cerrar un conjunto: las sesiones se cierran, los navegadores se ocultan y lo demás se borra, y se dice antes', () => {
  const targets = [
    { id: 's1', kind: 'session', title: 'A' }, { id: 's2', kind: 'session', title: 'B' },
    { id: 'w', kind: 'browser', title: 'Web' }, { id: 'n', kind: 'note', title: 'Nota' }, { id: 'g', kind: 'group', title: 'G' }, { id: 'i', kind: 'image', title: 'I' },
  ];
  assert.deepEqual(model.dismissPlan(targets), { sessions: ['s1', 's2'], closed: ['w'], removed: ['n', 'g', 'i'] });
  assert.equal(model.dismissSummary(targets), '2 sesiones se cierran y dejan el lienzo, 1 navegador se cierra y sigue en la barra y 3 objetos se borran (se puede deshacer justo después).');
  assert.equal(model.dismissSummary(targets.slice(0, 1)), '1 sesión se cierra y deja el lienzo.');
  assert.equal(model.dismissSummary([]), 'No hay nada que cerrar.');
});

test('borrar un espacio dice qué pasa con lo de dentro', () => {
  assert.equal(model.removeSpaceSummary('Dev', 0), '«Dev» está vacío.');
  assert.equal(model.removeSpaceSummary('Dev', 1), '1 cosa pasa a Principal, donde estaba. No se cierra ni se borra nada.');
  assert.match(model.removeSpaceSummary('Dev', 4), /^4 cosas pasan a Principal, donde estaban\./);
});

/* ---------- Espacios en el layout ---------- */

const cam = { x: 0, y: 0, zoom: 1 };
const view = { camera: cam, spaces: [{ id: 'a', name: 'Dev', camera: cam }, { id: 'b', name: 'Docs', camera: cam }, { id: 'c', name: 'QA', camera: cam }] };
const id = () => 'nuevo';

test('borrar un espacio lo quita de la lista y deja los demás como estaban; uno que no existe se dice', () => {
  const removed = layout.layoutPatch(view, { type: 'space-remove', id: 'b' }, id);
  assert.deepEqual(removed.patch, { spaces: [view.spaces[0], view.spaces[2]] });
  assert.throws(() => layout.layoutPatch(view, { type: 'space-remove', id: 'x' }, id), /ya no existe/);
});

test('reordenar un espacio lo pone en su puesto nuevo, sin salirse de la lista', () => {
  const order = (spaceId, to) => layout.layoutPatch(view, { type: 'space-order', id: spaceId, to }, id).patch.spaces.map(space => space.id);
  assert.deepEqual(order('c', 0), ['c', 'a', 'b']);
  assert.deepEqual(order('a', 1), ['b', 'a', 'c']);
  assert.deepEqual(order('a', 99), ['b', 'c', 'a']);
  assert.throws(() => layout.layoutPatch(view, { type: 'space-order', id: 'x', to: 0 }, id), /ya no existe/);
});

test('mover nodos de espacio no toca el proyecto y exige que el destino exista', () => {
  assert.deepEqual(layout.layoutPatch(view, { type: 'nodes-space', ids: ['n'], spaceId: 'a' }, id), { patch: {} });
  assert.deepEqual(layout.layoutPatch(view, { type: 'nodes-space', ids: ['n'], spaceId: '' }, id), { patch: {} });
  assert.throws(() => layout.layoutPatch(view, { type: 'nodes-space', ids: ['n'], spaceId: 'x' }, id), /ya no existe/);
});

test('cambiar el espacio de un nodo conserva el resto de su data; al principal es quitar el campo', () => {
  const data = { markdown: '# Plan', spaceId: 'a', owner: 's1' };
  assert.deepEqual(layout.spacePatch(data, 'b'), { markdown: '# Plan', owner: 's1', spaceId: 'b' });
  assert.deepEqual(layout.spacePatch(data, ''), { markdown: '# Plan', owner: 's1' });
  assert.equal(layout.spacePatch(data, 'a'), undefined, 'ya está ahí: no hay nada que escribir');
  assert.equal(layout.spacePatch({ markdown: 'x' }, ''), undefined);
  assert.deepEqual(layout.spacePatch({ markdown: 'x' }, 'b'), { markdown: 'x', spaceId: 'b' });
});
