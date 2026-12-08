import test from 'node:test';
import assert from 'node:assert/strict';
import { LOCALES } from '../src/locale-data.mjs';

test('el catálogo declara de-CH con sus separadores', () => {
  assert.deepEqual(LOCALES['de-CH'], { group: '’', decimal: '.', symbol: 'CHF', symbolPosition: 'prefix-spaced', minGroupDigits: 4 });
});
