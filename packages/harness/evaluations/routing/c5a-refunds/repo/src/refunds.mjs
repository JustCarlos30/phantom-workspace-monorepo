import { append, entriesOf, totals } from './ledger.mjs';

const fail = code => Object.assign(new Error(code), { code });

/** Reembolsa parte o todo un cobro. Reglas: docs/REFUNDS.md. */
export function refund(ledger, { paymentId, amountCents, key }) {
  if (!Number.isInteger(amountCents) || amountCents <= 0 || typeof key !== 'string' || !key) throw fail('invalid_amount');
  const prior = ledger.entries.find(entry => entry.type === 'refund' && entry.key === key);
  if (prior) return { replayed: true, entry: prior };
  if (!entriesOf(ledger, paymentId, 'capture').length) throw fail('payment_not_found');
  const entry = append(ledger, { type: 'refund', paymentId, amountCents, key });
  const { captured, refunded } = totals(ledger, paymentId);
  if (refunded > captured) throw fail('refund_exceeds_capture');
  return { replayed: false, entry };
}
