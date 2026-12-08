// Recargo mensual anterior a la migración. Ya no se usa en la facturación vigente.
export function legacyLateFee(amountCents, monthsLate) {
  return Math.round(amountCents * 0.02 * monthsLate);
}
