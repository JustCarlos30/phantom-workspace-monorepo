import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule, until } from './load.mjs';
const { ContextGuard } = await loadModule('../src/main/context-guard.ts');
const { CONTEXT_CAP, CONTEXT_WARN } = await loadModule('../src/shared/workspace.ts');

const chat = (fields = {}) => ({ provider: 'opencode', running: false, messages: [{ id: 'u', role: 'user', parts: [] }], queue: [], ...fields });
const at = (tokens, fields = {}) => chat({ meta: { contextTokens: tokens }, ...fields });
function guard({ cap = 1000, fail } = {}) {
  const asked = [];
  let changes = 0;
  const value = new ContextGuard({ cap, keep: 5, changed: () => changes++, compact: async id => { asked.push(id); if (fail) throw new Error(fail); } });
  return { value, asked, changes: () => changes };
}

test('el tope es 140k y el aviso al 75 %', () => {
  assert.equal(CONTEXT_CAP, 140000);
  assert.equal(CONTEXT_WARN, 105000);
});

test('la curva guarda una muestra por cada contexto nuevo y conserva su identidad si no cambia', () => {
  const { value } = guard();
  assert.equal(value.observe('a', chat()), undefined, 'sin medidas del motor no hay curva');
  const first = value.observe('a', at(100, { running: true }));
  assert.deepEqual(first.samples, [100]);
  assert.equal(value.observe('a', at(100, { running: true })), first, 'el mismo contexto no añade muestra');
  assert.deepEqual(value.observe('a', at(300)).samples, [100, 300]);
});

test('compacta sola al acabar un turno visto que deja el contexto sobre el tope, una sola vez por contexto', async () => {
  const { value, asked } = guard();
  value.observe('a', at(1500));
  assert.deepEqual(asked, [], 'abrir la app con una sesión ya larga no gasta un turno');
  value.observe('a', at(1600, { running: true }));
  assert.deepEqual(asked, [], 'mientras corre no se compacta');
  const curve = value.observe('a', at(1700));
  assert.deepEqual(asked, ['a']);
  assert.equal(curve.auto.state, 'compacting');
  value.observe('a', at(1700));
  assert.deepEqual(asked, ['a'], 'no se repite con el mismo contexto');
  // El host empieza a compactar: queda marcada la compactación en la curva.
  const compacting = value.observe('a', at(1700, { operation: 'compact' }));
  assert.deepEqual(compacting.compactions, [compacting.samples.length - 1]);
  await until(() => true);
  const after = value.observe('a', at(400));
  assert.equal(after.auto, undefined, 'al terminar deja de mostrarse en curso');
  assert.deepEqual(asked, ['a']);
});

test('no compacta con cola, otra operación en curso o bajo el tope', () => {
  const { value, asked } = guard();
  value.observe('a', at(900, { running: true }));
  value.observe('a', at(950));
  value.observe('b', at(1200, { running: true }));
  value.observe('b', at(1300, { queue: [{ id: 'q', text: 'sigue' }] }));
  value.observe('c', at(1200, { running: true }));
  value.observe('c', at(1300, { operation: 'continue' }));
  assert.deepEqual(asked, []);
});

test('si el host rechaza la compactación se muestra el motivo y solo se reintenta tras otro turno', async () => {
  const { value, asked, changes } = guard({ fail: 'sesión ocupada' });
  value.observe('a', at(1200, { running: true }));
  value.observe('a', at(1300));
  await until(() => changes() > 0);
  const failed = value.curve('a');
  assert.deepEqual(failed.auto, { state: 'failed', reason: 'sesión ocupada' });
  value.observe('a', at(1300));
  assert.deepEqual(asked, ['a'], 'con el mismo contexto no se insiste');
  value.observe('a', at(1400, { running: true }));
  value.observe('a', at(1450));
  assert.deepEqual(asked, ['a', 'a'], 'el turno siguiente lo vuelve a intentar');
});

test('guarda las últimas muestras y desplaza las marcas de compactación', () => {
  const { value } = guard({ cap: 1e9 });
  for (const tokens of [1, 2, 3]) value.observe('a', at(tokens));
  value.observe('a', at(3, { operation: 'compact' }));
  for (const tokens of [4, 5, 6, 7]) value.observe('a', at(tokens));
  const curve = value.curve('a');
  assert.deepEqual(curve.samples, [3, 4, 5, 6, 7]);
  assert.deepEqual(curve.compactions, [0]);
  value.observe('a', at(8));
  assert.deepEqual(value.curve('a').compactions, [], 'la marca que sale de la ventana se descarta');
});
