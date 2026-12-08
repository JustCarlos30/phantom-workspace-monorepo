// Libro mayor de pagos: solo de añadir. Reglas: docs/REFUNDS.md.
export const createLedger = () => ({ entries: [] });

export function append(ledger, entry) {
  const stored = { seq: ledger.entries.length + 1, ...entry };
  ledger.entries.push(stored);
  return stored;
}

export const entriesOf = (ledger, paymentId, type) =>
  ledger.entries.filter(entry => entry.paymentId === paymentId && (type === undefined || entry.type === type));

const sum = entries => entries.reduce((total, entry) => total + entry.amountCents, 0);

export function totals(ledger, paymentId) {
  return {
    captured: sum(entriesOf(ledger, paymentId, 'capture')),
    refunded: sum(entriesOf(ledger, paymentId, 'refund')),
    chargedBack: sum(entriesOf(ledger, paymentId, 'chargeback')),
  };
}
