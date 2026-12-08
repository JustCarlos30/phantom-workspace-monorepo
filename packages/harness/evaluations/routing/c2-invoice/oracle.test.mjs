// Oráculo oculto del caso 2: referencia independiente con BigInt, exhaustiva en dominios pequeños y aleatoria con semilla fija.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const load = async file => import(pathToFileURL(path.join(process.env.ROUTING_WORKSPACE, file)).href);
const { divRound } = await load('src/money.mjs');
const { allocate } = await load('src/allocate.mjs');
const { buildInvoice } = await load('src/invoice.mjs');

// ---- referencia ----
function refDiv(n, d) {
  const N = BigInt(n), D = BigInt(d), a = N < 0n ? -N : N;
  let q = a / D;
  const twice = 2n * (a % D);
  if (twice > D || (twice === D && q % 2n === 1n)) q += 1n;
  return Number(N < 0n ? -q : q);
}
function refAllocate(total, weights) {
  const T = BigInt(total), W = weights.reduce((a, b) => a + BigInt(b), 0n);
  const parts = weights.map((w, i) => ({ i, w, share: (T * BigInt(w)) / W, rem: (T * BigInt(w)) % W }));
  let left = T - parts.reduce((a, p) => a + p.share, 0n);
  const order = [...parts].sort((a, b) => (a.rem === b.rem ? 0 : a.rem > b.rem ? -1 : 1) || (b.w - a.w) || (a.i - b.i));
  for (const p of order) { if (left === 0n) break; p.share += 1n; left -= 1n; }
  return parts.map(p => Number(p.share));
}
function refInvoice({ lines, discountBps = 0 }) {
  const nets = lines.map(l => l.units * l.unitCents), subtotal = nets.reduce((a, b) => a + b, 0);
  const discount = refDiv(subtotal * discountBps, 10000);
  const discounts = subtotal === 0 ? nets.map(() => 0) : refAllocate(discount, nets);
  const out = lines.map((l, i) => { const base = nets[i] - discounts[i]; return { sku: l.sku, net: nets[i], discount: discounts[i], base, tax: refDiv(base * l.taxBps, 10000) }; });
  const tax = out.reduce((a, l) => a + l.tax, 0);
  return { lines: out, subtotal, discount, tax, total: subtotal - discount + tax };
}
let seed = 20261208;
const random = max => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % (max + 1); };

// ---- divRound ----
test('divRound: exhaustivo en [-300, 300] x [1, 14] frente a la referencia, sin -0', () => {
  for (let d = 1; d <= 14; d++) for (let n = -300; n <= 300; n++) {
    const got = divRound(n, d);
    assert.equal(got, refDiv(n, d), `divRound(${n}, ${d}) = ${got}`);
    assert.ok(!Object.is(got, -0), `divRound(${n}, ${d}) devolvió -0`);
  }
});
test('divRound: valores grandes sin pérdida por coma flotante', () => {
  for (const [n, d] of [[9007199254740, 10], [123456789012345, 10000], [1000000000005, 10], [999999999995, 10], [-999999999995, 10]]) assert.equal(divRound(n, d), refDiv(n, d), `${n}/${d}`);
});
test('divRound: argumentos inválidos', () => {
  for (const args of [[1.5, 2], [1, 0], [1, -3], [NaN, 1], ['3', 1]]) assert.throws(() => divRound(...args), RangeError);
});

// ---- allocate ----
test('allocate: exhaustivo (longitud 1-4, pesos 0-4, total 0-17)', () => {
  const weightsList = [];
  const build = (prefix, size) => { if (prefix.length === size) { if (prefix.some(w => w > 0)) weightsList.push(prefix); return; } for (let w = 0; w <= 4; w++) build([...prefix, w], size); };
  for (let size = 1; size <= 4; size++) build([], size);
  for (const weights of weightsList) for (let total = 0; total <= 17; total++) assert.deepEqual(allocate(total, weights), refAllocate(total, weights), `allocate(${total}, ${JSON.stringify(weights)})`);
});
test('allocate: aleatorio con totales y pesos grandes; suma exacta y desviación < 1 céntimo', () => {
  for (let k = 0; k < 400; k++) {
    const weights = Array.from({ length: 1 + random(6) }, () => random(100000));
    if (!weights.some(w => w > 0)) weights[0] = 1;
    const total = random(5000000), got = allocate(total, weights);
    assert.deepEqual(got, refAllocate(total, weights));
    assert.equal(got.reduce((a, b) => a + b, 0), total);
    got.forEach((part, i) => { if (weights[i] === 0) assert.equal(part, 0); });
  }
});
test('allocate: argumentos inválidos', () => {
  for (const args of [[-1, [1]], [1.5, [1]], [5, [0, 0]], [5, []], [5, [1, -1]], [5, [1.5]], [5, 'ab']]) assert.throws(() => allocate(...args), RangeError);
});
test('allocate: total 0 y peso único', () => {
  assert.deepEqual(allocate(0, [3, 4]), [0, 0]);
  assert.deepEqual(allocate(9, [0, 5]), [0, 9]);
});

// ---- buildInvoice ----
test('buildInvoice: aleatorio frente a la referencia, con invariantes', () => {
  for (let k = 0; k < 300; k++) {
    const lines = Array.from({ length: 1 + random(5) }, (_, i) => ({ sku: `S${i}`, units: random(9), unitCents: random(30000), taxBps: [0, 400, 1000, 2100][random(3)] }));
    const discountBps = random(10) === 0 ? 0 : random(10000);
    const got = buildInvoice({ lines, discountBps }), expected = refInvoice({ lines, discountBps });
    assert.deepEqual(got, expected);
    assert.equal(got.lines.reduce((a, l) => a + l.discount, 0), got.discount);
    assert.equal(got.total, got.lines.reduce((a, l) => a + l.base + l.tax, 0));
  }
});
test('buildInvoice: subtotal cero, descuento total y mitades exactas', () => {
  assert.equal(buildInvoice({ lines: [{ sku: 'Z', units: 0, unitCents: 500, taxBps: 2100 }], discountBps: 5000 }).total, 0);
  const half = buildInvoice({ lines: [{ sku: 'H', units: 1, unitCents: 25, taxBps: 0 }], discountBps: 1000 });
  assert.equal(half.discount, 2, '2,5 céntimos de descuento se redondean al par (2)');
  assert.equal(buildInvoice({ lines: [{ sku: 'F', units: 3, unitCents: 3333, taxBps: 1000 }], discountBps: 10000 }).total, 0);
});
test('buildInvoice: entradas inválidas', () => {
  const line = { sku: 'A', units: 1, unitCents: 100, taxBps: 0 };
  for (const bad of [{ lines: [] }, { lines: [line], discountBps: -1 }, { lines: [line], discountBps: 10001 }, { lines: [line], discountBps: 1.5 }]) assert.throws(() => buildInvoice(bad), RangeError);
});
