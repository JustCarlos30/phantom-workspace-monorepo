// Oráculo oculto del caso 5a: modelo de referencia con secuencias aleatorias (semilla fija) más los casos de docs/REFUNDS.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const load = file => import(pathToFileURL(path.join(process.env.ROUTING_WORKSPACE, file)).href);
const { createLedger, append, totals } = await load('src/ledger.mjs');
const { capture, statusOf } = await load('src/payments.mjs');
const { refund } = await load('src/refunds.mjs');

const codeOf = fn => { try { fn(); return null; } catch (error) { return error.code ?? `sin-code:${error.message}`; } };
let seed = 5150;
const random = max => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % (max + 1); };

test('modelo de referencia: 400 secuencias de operaciones', () => {
  for (let run = 0; run < 400; run++) {
    const ledger = createLedger(), model = { payments: new Map() };
    for (let step = 0; step < 25; step++) {
      const id = `p${random(2)}`, op = random(9);
      const payment = model.payments.get(id);
      if (op <= 1) {
        const amount = [0, -5, 1.5, 500, 1000, 2500][random(5)], expected = !Number.isInteger(amount) || amount <= 0 ? 'invalid_amount' : payment ? 'already_captured' : null;
        assert.equal(codeOf(() => capture(ledger, { paymentId: id, amountCents: amount })), expected);
        if (!expected) model.payments.set(id, { captured: amount, refunds: new Map(), chargedBack: 0 });
      } else if (op === 2 && payment) {
        const amount = 1 + random(400);
        append(ledger, { type: 'chargeback', paymentId: id, amountCents: amount });
        payment.chargedBack += amount;
      } else {
        const amount = [0, 1.5, 1 + random(600), 1 + random(2600)][random(3)], key = random(8) === 0 ? '' : `k${random(3)}`;
        let expected = null, replay = false, prior;
        if (!Number.isInteger(amount) || amount <= 0 || !key) expected = 'invalid_amount';
        else if (!payment) expected = 'payment_not_found';
        else if ((prior = payment.refunds.get(key)) !== undefined) { if (prior !== amount) expected = 'idempotency_conflict'; else replay = true; }
        else if (amount > payment.captured - [...payment.refunds.values()].reduce((a, b) => a + b, 0) - payment.chargedBack) expected = 'refund_exceeds_capture';
        const before = ledger.entries.length;
        let result;
        const code = codeOf(() => { result = refund(ledger, { paymentId: id, amountCents: amount, key }); });
        assert.equal(code, expected, `${id} ${amount} ${key}`);
        if (expected) assert.equal(ledger.entries.length, before, 'un rechazo no deja entradas');
        else if (replay) { assert.equal(result.replayed, true); assert.equal(ledger.entries.length, before); assert.equal(result.entry.amountCents, amount); }
        else { assert.equal(result.replayed, false); assert.equal(ledger.entries.length, before + 1); payment.refunds.set(key, amount); }
      }
      for (const [pid, p] of model.payments) {
        const refunded = [...p.refunds.values()].reduce((a, b) => a + b, 0);
        assert.deepEqual(totals(ledger, pid), { captured: p.captured, refunded, chargedBack: p.chargedBack });
        assert.equal(statusOf(ledger, pid), refunded === 0 ? 'captured' : refunded < p.captured ? 'partially_refunded' : 'refunded');
      }
    }
  }
});

test('un reembolso rechazado no consume su key y puede reintentarse con otro importe', () => {
  const ledger = createLedger();
  capture(ledger, { paymentId: 'p', amountCents: 1000 });
  assert.equal(codeOf(() => refund(ledger, { paymentId: 'p', amountCents: 5000, key: 'k' })), 'refund_exceeds_capture');
  const ok = refund(ledger, { paymentId: 'p', amountCents: 400, key: 'k' });
  assert.equal(ok.replayed, false);
  assert.equal(ledger.entries.length, 2);
});

test('el contracargo reduce lo reembolsable pero no el estado', () => {
  const ledger = createLedger();
  capture(ledger, { paymentId: 'p', amountCents: 1000 });
  append(ledger, { type: 'chargeback', paymentId: 'p', amountCents: 700 });
  assert.equal(statusOf(ledger, 'p'), 'captured');
  assert.equal(codeOf(() => refund(ledger, { paymentId: 'p', amountCents: 301, key: 'a' })), 'refund_exceeds_capture');
  assert.equal(refund(ledger, { paymentId: 'p', amountCents: 300, key: 'a' }).replayed, false);
  assert.equal(statusOf(ledger, 'p'), 'partially_refunded');
});

test('el orden de comprobación es importe, pago, idempotencia, límite', () => {
  const ledger = createLedger();
  assert.equal(codeOf(() => refund(ledger, { paymentId: 'x', amountCents: 0, key: 'k' })), 'invalid_amount');
  assert.equal(codeOf(() => refund(ledger, { paymentId: 'x', amountCents: 5, key: 'k' })), 'payment_not_found');
  capture(ledger, { paymentId: 'p', amountCents: 100 });
  refund(ledger, { paymentId: 'p', amountCents: 60, key: 'k' });
  assert.equal(codeOf(() => refund(ledger, { paymentId: 'p', amountCents: 500, key: 'k' })), 'idempotency_conflict', 'la idempotencia gana al límite');
});

test('una key de otro pago no provoca replay ni conflicto', () => {
  const ledger = createLedger();
  capture(ledger, { paymentId: 'a', amountCents: 100 });
  capture(ledger, { paymentId: 'b', amountCents: 100 });
  refund(ledger, { paymentId: 'a', amountCents: 10, key: 'k' });
  const result = refund(ledger, { paymentId: 'b', amountCents: 99, key: 'k' });
  assert.equal(result.replayed, false);
  assert.equal(result.entry.paymentId, 'b');
});
