import { append, entriesOf, totals } from './ledger.mjs';

/** Registra el cobro de un pago (una sola vez por pago). */
export function capture(ledger, { paymentId, amountCents }) {
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw Object.assign(new Error('invalid_amount'), { code: 'invalid_amount' });
  if (entriesOf(ledger, paymentId, 'capture').length) throw Object.assign(new Error('already_captured'), { code: 'already_captured' });
  return append(ledger, { type: 'capture', paymentId, amountCents });
}

export function statusOf(ledger, paymentId) {
  const { captured, refunded } = totals(ledger, paymentId);
  if (captured === 0) return 'unknown';
  if (refunded === 0) return 'captured';
  return refunded < captured ? 'partially_refunded' : 'refunded';
}
