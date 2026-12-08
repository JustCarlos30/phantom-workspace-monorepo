import { lateFee } from './late-fee.mjs';

/** Total a cobrar de una factura pagada en `paidIso`: principal más recargo por demora. */
export function amountDue({ amountCents, dueIso }, paidIso) {
  return amountCents + lateFee(amountCents, dueIso, paidIso);
}
