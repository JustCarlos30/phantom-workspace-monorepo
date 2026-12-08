import test from 'node:test';
import assert from 'node:assert/strict';
import { priceTable, listCost } from '../src/pricing.mjs';
import { readFileSync } from 'node:fs';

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
  assert.equal(listCost({ input: 500000, output: 0, reasoning: 0 }, price), 1);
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

// Tramo por tamaño de prompt (sintético): por encima de 1000 tokens de prompt rigen las tarifas de `above`.
const tiered = { inputPerMTok: 1, outputPerMTok: 5, cacheReadPerMTok: 0.1, cacheWritePerMTok: 1.25,
  above: { promptTokens: 1000, inputPerMTok: 5, outputPerMTok: 25, cacheReadPerMTok: 0.5, cacheWritePerMTok: 6.25 } };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} != ${b}`);

test('priceTable conserva above y lo valida', () => {
  const table = priceTable({ prices: { m: tiered } });
  assert.deepEqual(table.get('m').above, tiered.above);
  for (const above of [{ inputPerMTok: 1, outputPerMTok: 1 }, { promptTokens: 0, inputPerMTok: 1, outputPerMTok: 1 },
    { promptTokens: 1.5, inputPerMTok: 1, outputPerMTok: 1 }, { promptTokens: 10, inputPerMTok: 1 },
    { promptTokens: 10, inputPerMTok: -1, outputPerMTok: 1 }, { promptTokens: 10, inputPerMTok: 1, outputPerMTok: 1, cacheReadPerMTok: NaN }, [], 5]) {
    assert.throws(() => priceTable({ prices: { m: { inputPerMTok: 1, outputPerMTok: 1, above } } }), /precio de m/);
  }
});

test('listCost aplica el tramo solo por encima del umbral, a toda la petición', () => {
  const price = priceTable({ prices: { m: tiered } }).get('m');
  // Prompt = input + cacheRead + cacheWrite.
  near(listCost({ input: 900, cacheRead: 99, output: 100 }, price), (900 * 1 + 99 * 0.1 + 100 * 5) / 1e6);
  near(listCost({ input: 900, cacheRead: 100, output: 100 }, price), (900 * 1 + 100 * 0.1 + 100 * 5) / 1e6); // justo en el umbral: tarifa base
  near(listCost({ input: 900, cacheRead: 101, output: 100 }, price), (900 * 5 + 101 * 0.5 + 100 * 25) / 1e6); // por encima: todo a tarifa alta
  near(listCost({ input: 1, cacheWrite: 1000, output: 10 }, price), (1 * 5 + 1000 * 6.25 + 10 * 25) / 1e6);
  // La salida no cuenta para el tamaño del prompt.
  near(listCost({ input: 10, output: 5000 }, price), (10 * 1 + 5000 * 5) / 1e6);
});

test('listCost con above sin tarifas de caché y tokens de caché devuelve null', () => {
  const price = priceTable({ prices: { m: { ...tiered, above: { promptTokens: 1000, inputPerMTok: 5, outputPerMTok: 25 } } } }).get('m');
  assert.equal(listCost({ input: 2000, cacheRead: 1 }, price), null);
  near(listCost({ input: 2000, output: 1 }, price), (2000 * 5 + 25) / 1e6);
  near(listCost({ input: 10, cacheRead: 10 }, price), (10 * 1 + 10 * 0.1) / 1e6); // bajo el umbral usa la caché base
});

test('listCost cobra razonamiento a la tarifa de salida y suma', () => {
  const price = priceTable(doc).get('claude-code/barato');
  assert.equal(listCost({ input: 1e6, output: 1e6, reasoning: 1e6 }, price), 22);
  assert.equal(listCost({ reasoning: 1e5 }, price), 1);
  assert.equal(listCost({ reasoning: 0 }, price), null);
});

test('el ejemplo phantom.models.example.json se carga con priceTable y conserva el above de haiku', () => {
  const example = JSON.parse(readFileSync(new URL('../examples/phantom.models.example.json', import.meta.url), 'utf8'));
  const table = priceTable(example);
  assert.deepEqual(table.get('claude-code/haiku').above, { promptTokens: 100000, inputPerMTok: 0.5, outputPerMTok: 2.5, cacheReadPerMTok: 0.05, cacheWritePerMTok: 0.625 });
  assert.deepEqual(table.get('claude-code/claude-haiku-5-5').above.promptTokens, 100000);
  assert.equal(table.get('claude-code/sonnet').above, undefined);
});
