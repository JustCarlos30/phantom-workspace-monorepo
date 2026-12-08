import test from 'node:test';
import assert from 'node:assert/strict';
import { createLedger } from '../src/ledger.mjs';
import { capture, statusOf } from '../src/payments.mjs';
import { refund } from '../src/refunds.mjs';

const setup = () => {
  const ledger = createLedger();
  capture(ledger, { paymentId: 'p1', amountCents: 10000 });
  return ledger;
};

test('un reembolso parcial cambia el estado y se registra una vez', () => {
  const ledger = setup();
  const result = refund(ledger, { paymentId: 'p1', amountCents: 4000, key: 'k1' });
  assert.equal(result.replayed, false);
  assert.equal(statusOf(ledger, 'p1'), 'partially_refunded');
  assert.equal(ledger.entries.filter(entry => entry.type === 'refund').length, 1);
});

test('reembolsar todo deja el pago como refunded', () => {
  const ledger = setup();
  refund(ledger, { paymentId: 'p1', amountCents: 6000, key: 'a' });
  refund(ledger, { paymentId: 'p1', amountCents: 4000, key: 'b' });
  assert.equal(statusOf(ledger, 'p1'), 'refunded');
});

test('pasarse del cobro lanza refund_exceeds_capture y no cambia el libro', () => {
  const ledger = setup();
  refund(ledger, { paymentId: 'p1', amountCents: 9000, key: 'a' });
  assert.throws(() => refund(ledger, { paymentId: 'p1', amountCents: 2000, key: 'b' }), { code: 'refund_exceeds_capture' });
  assert.equal(statusOf(ledger, 'p1'), 'partially_refunded');
  assert.equal(ledger.entries.length, 2);
});

test('repetir la misma key no duplica el reembolso', () => {
  const ledger = setup();
  const first = refund(ledger, { paymentId: 'p1', amountCents: 3000, key: 'k' });
  const again = refund(ledger, { paymentId: 'p1', amountCents: 3000, key: 'k' });
  assert.equal(again.replayed, true);
  assert.deepEqual(again.entry, first.entry);
  assert.equal(ledger.entries.length, 2);
});

test('la misma key en otro pago es independiente', () => {
  const ledger = setup();
  capture(ledger, { paymentId: 'p2', amountCents: 500 });
  refund(ledger, { paymentId: 'p1', amountCents: 100, key: 'k' });
  const result = refund(ledger, { paymentId: 'p2', amountCents: 500, key: 'k' });
  assert.equal(result.replayed, false);
  assert.equal(statusOf(ledger, 'p2'), 'refunded');
});

test('un pago desconocido lanza payment_not_found', () => {
  assert.throws(() => refund(createLedger(), { paymentId: 'nope', amountCents: 1, key: 'k' }), { code: 'payment_not_found' });
});
