import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRow } from '../src/normalize.mjs';

const header = ['Fecha', 'Concepto', 'Importe', 'Cuenta'];
const row = (fecha, concepto, importe, cuenta) => [fecha, concepto, importe, cuenta];

test('normaliza una fila correcta', () => {
  assert.deepEqual(normalizeRow(row('3/1/2026', '  Pago   luz ', '-1.234,56', 'es12-3456'), header),
    { date: '2026-01-03', concept: 'Pago luz', cents: -123456, account: 'ES12-3456' });
});

test('acepta fecha ISO e importes con punto decimal', () => {
  assert.deepEqual(normalizeRow(row('2026-02-28', 'x', '12.5', 'ES00-0001'), header),
    { date: '2026-02-28', concept: 'x', cents: 1250, account: 'ES00-0001' });
});

test('un solo separador con tres dígitos detrás es de millares', () => {
  assert.equal(normalizeRow(row('2026-02-01', 'x', '1.234', 'ES00-0001'), header).cents, 123400);
});

test('fechas inexistentes y errores en orden', () => {
  assert.deepEqual(normalizeRow(row('29/02/2025', 'x', '1', 'ES00-0001'), header), { error: 'fecha' });
  assert.deepEqual(normalizeRow(row('01/01/2026', 'x', '1,234,5', 'mala'), header), { error: 'importe' });
  assert.deepEqual(normalizeRow(row('01/01/2026', 'x', '1', 'mala'), header), { error: 'cuenta' });
  assert.deepEqual(normalizeRow(row('01/01/2026', '  ', '1', 'ES00-0001'), header), { error: 'concepto' });
  assert.deepEqual(normalizeRow(['solo'], header), { error: 'columnas' });
});

test('el orden de columnas es libre y falta de columna lanza', () => {
  assert.equal(normalizeRow(['ES00-0001', '5', 'x', '2026-01-01'], ['cuenta', 'importe', 'concepto', 'fecha']).cents, 500);
  assert.throws(() => normalizeRow(['1'], ['fecha']), /falta la columna/);
});
