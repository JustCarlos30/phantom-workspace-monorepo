import test from 'node:test';
import assert from 'node:assert/strict';
import { allocate } from '../src/allocate.mjs';

test('reparto exacto sin restos', () => {
  assert.deepEqual(allocate(100, [1, 1, 2]), [25, 25, 50]);
});

test('el céntimo sobrante va a la parte con mayor resto', () => {
  assert.deepEqual(allocate(10, [1, 2]), [3, 7]);
});

test('la suma de las partes es siempre el total', () => {
  const parts = allocate(1001, [3, 5, 7, 11]);
  assert.equal(parts.reduce((a, b) => a + b, 0), 1001);
});

test('rechaza pesos inválidos', () => {
  assert.throws(() => allocate(10, [0, 0]), RangeError);
  assert.throws(() => allocate(10, []), RangeError);
});
