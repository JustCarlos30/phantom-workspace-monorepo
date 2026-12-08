import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney } from '../src/format.mjs';

test('es-ES y en-US siguen formateando igual', () => {
  assert.equal(formatMoney(1234567, 'es-ES'), '12.345,67 €');
  assert.equal(formatMoney(123456, 'es-ES'), '1234,56 €');
  assert.equal(formatMoney(-123456789, 'en-US'), '-$1,234,567.89');
});

test('de-CH usa CHF delante, apóstrofo tipográfico como millares y punto decimal', () => {
  assert.equal(formatMoney(123456, 'de-CH'), 'CHF 1’234.56');
  assert.equal(formatMoney(-5, 'de-CH'), '-CHF 0.05');
});
