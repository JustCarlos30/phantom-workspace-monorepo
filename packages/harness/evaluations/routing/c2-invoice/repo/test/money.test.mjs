import test from 'node:test';
import assert from 'node:assert/strict';
import { divRound } from '../src/money.mjs';

test('redondea al entero más próximo', () => {
  assert.equal(divRound(7, 2), 4);
  assert.equal(divRound(10, 3), 3);
  assert.equal(divRound(11, 3), 4);
});

test('las mitades exactas van al entero par', () => {
  assert.equal(divRound(10, 4), 2);
  assert.equal(divRound(30, 4), 8);
});

test('rechaza argumentos que no son enteros o d <= 0', () => {
  assert.throws(() => divRound(1.5, 2), RangeError);
  assert.throws(() => divRound(1, 0), RangeError);
});
