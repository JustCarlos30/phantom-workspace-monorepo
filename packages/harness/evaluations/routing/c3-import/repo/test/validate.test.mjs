import test from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../src/validate.mjs';

const rec = (date, concept, cents, account = 'ES00-0001') => ({ date, concept, cents, account });
const today = '2026-06-30';

test('acepta registros válidos conservando el orden y numerando las filas', () => {
  const { accepted, rejected } = validate([rec('2026-01-01', 'a', 100), rec('2026-01-02', 'b', -50)], { today });
  assert.deepEqual(accepted.map(item => [item.row, item.concept]), [[1, 'a'], [2, 'b']]);
  assert.deepEqual(rejected, []);
});

test('rechaza errores, ceros, fechas futuras y duplicados con su motivo', () => {
  const { accepted, rejected } = validate([
    rec('2026-01-01', 'Café', 100), { error: 'fecha' }, rec('2026-01-02', 'x', 0), rec('2026-07-01', 'y', 5), rec('2026-01-01', 'CAFÉ', 100),
  ], { today });
  assert.equal(accepted.length, 1);
  assert.deepEqual(rejected, [{ row: 2, reason: 'fecha' }, { row: 3, reason: 'cero' }, { row: 4, reason: 'futura' }, { row: 5, reason: 'duplicado' }]);
});

test('un duplicado de una fila rechazada no es duplicado', () => {
  const { accepted, rejected } = validate([rec('2026-07-10', 'z', 9), rec('2026-07-10', 'z', 9)], { today: '2026-07-01' });
  assert.deepEqual(accepted, []);
  assert.deepEqual(rejected.map(item => item.reason), ['futura', 'futura']);
});
