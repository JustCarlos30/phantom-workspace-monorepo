import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInvoice } from '../src/invoice.mjs';

test('factura sin descuento', () => {
  const invoice = buildInvoice({ lines: [{ sku: 'A', units: 2, unitCents: 1000, taxBps: 2100 }, { sku: 'B', units: 1, unitCents: 550, taxBps: 1000 }] });
  assert.deepEqual(invoice, {
    lines: [{ sku: 'A', net: 2000, discount: 0, base: 2000, tax: 420 }, { sku: 'B', net: 550, discount: 0, base: 550, tax: 55 }],
    subtotal: 2550, discount: 0, tax: 475, total: 3025,
  });
});

test('el impuesto se calcula sobre la base descontada', () => {
  const invoice = buildInvoice({ lines: [{ sku: 'A', units: 1, unitCents: 10000, taxBps: 2100 }, { sku: 'B', units: 1, unitCents: 5000, taxBps: 1000 }], discountBps: 1000 });
  assert.equal(invoice.discount, 1500);
  assert.deepEqual(invoice.lines.map(line => line.discount), [1000, 500]);
  assert.deepEqual(invoice.lines.map(line => line.tax), [1890, 450]);
  assert.equal(invoice.total, 13500 + 2340);
});

test('rechaza facturas sin líneas', () => {
  assert.throws(() => buildInvoice({ lines: [] }), RangeError);
});
