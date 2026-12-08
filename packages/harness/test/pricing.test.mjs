import test from 'node:test';
import assert from 'node:assert/strict';
import { priceTable, listCost } from '../src/pricing.mjs';

// Precios sintéticos de prueba, no son precios reales.
const doc = {
  models: { barato: { id: 'claude-code/barato', tier: 1, price: { inputPerMTok: 2, outputPerMTok: 10, cacheReadPerMTok: 0.2, cacheWritePerMTok: 2.5 } }, sinPrecio: { id: 'x/y' } },
  prices: { 'otro/modelo': { inputPerMTok: 4, outputPerMTok: 20 } },
};

test('priceTable devuelve Map vacío sin doc o sin precios', () => {
  for (const value of [null, undefined, {}, { models: {}, prices: {} }, { models: { a: { id: 'a' } } }]) {
    const table = priceTable(value);
    assert.ok(table instanceof Map);
    assert.equal(table.size, 0);
  }
});

test('priceTable une models.*.price por id y prices', () => {
  const table = priceTable(doc);
  assert.deepEqual([...table.keys()].sort(), ['claude-code/barato', 'otro/modelo']);
  assert.equal(table.get('claude-code/barato').cacheReadPerMTok, 0.2);
  assert.equal(table.get('otro/modelo').cacheReadPerMTok, undefined);
});

test('priceTable rechaza precios inválidos', () => {
  for (const price of [{ inputPerMTok: -1, outputPerMTok: 1 }, { inputPerMTok: '1', outputPerMTok: 1 }, { inputPerMTok: 1 },
    { inputPerMTok: 1, outputPerMTok: Infinity }, { inputPerMTok: 1, outputPerMTok: 1, cacheReadPerMTok: NaN }, [], 5]) {
    assert.throws(() => priceTable({ prices: { m: price } }), /precio de m/);
    assert.throws(() => priceTable({ models: { m: { id: 'm', price } } }), /precio de m/);
  }
  assert.throws(() => priceTable([]), /objeto/);
});

test('listCost calcula entrada y salida, y suma caché cuando hay precio', () => {
  const price = priceTable(doc).get('claude-code/barato');
  assert.equal(listCost({ input: 1e6, output: 1e6 }, price), 12);
  assert.ok(Math.abs(listCost({ input: 1e6, output: 1e6, cacheRead: 1e6, cacheWrite: 1e6 }, price) - 14.7) < 1e-9);
  assert.equal(listCost({ input: 500000, output: 0, reasoning: 99 }, price), 1);
});

test('listCost devuelve null sin precio, sin tokens medibles o con caché sin precio', () => {
  const price = priceTable(doc).get('otro/modelo');
  assert.equal(listCost({ input: 10, output: 10 }, undefined), null);
  assert.equal(listCost(null, price), null);
  assert.equal(listCost({}, price), null);
  assert.equal(listCost({ input: 0, output: 0, cacheRead: 0 }, price), null);
  assert.equal(listCost({ input: 1e6, cacheRead: 1 }, price), null);
  assert.equal(listCost({ cacheWrite: 1 }, price), null);
  assert.equal(listCost({ input: 1e6 }, price), 4);
});
