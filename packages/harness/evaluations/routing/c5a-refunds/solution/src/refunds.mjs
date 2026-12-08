import { append, entriesOf, totals } from './ledger.mjs';

const fail = code => Object.assign(new Error(code), { code });

/** Reembolsa parte o todo un cobro. Reglas: docs/REFUNDS.md. */
export function refund(ledger, { paymentId, amountCents, key }) {
  if (!Number.isInteger(amountCents) || amountCents <= 0 || typeof key !== 'string' || !key) throw fail('invalid_amount');
  if (!entriesOf(ledger, paymentId, 'capture').length) throw fail('payment_not_found');
  const prior = entriesOf(ledger, paymentId, 'refund').find(entry => entry.key === key);
  if (prior) {
    if (prior.amountCents !== amountCents) throw fail('idempotency_conflict');
    return { replayed: true, entry: prior };
  }
  const { captured, refunded, chargedBack } = totals(ledger, paymentId);
  if (amountCents > captured - refunded - chargedBack) throw fail('refund_exceeds_capture');
  return { replayed: false, entry: append(ledger, { type: 'refund', paymentId, amountCents, key }) };
}
