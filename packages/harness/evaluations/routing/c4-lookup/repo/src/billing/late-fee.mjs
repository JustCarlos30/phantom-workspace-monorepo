import { readFileSync } from 'node:fs';
import { daysBetween } from './dates.mjs';
import { DEFAULT_GRACE_DAYS, LATE_TIERS, MAX_FEE_BPS, MIN_FEE_CENTS } from './rates.mjs';

const config = JSON.parse(readFileSync(new URL('../../config/billing.json', import.meta.url), 'utf8'));
const GRACE_DAYS = config.graceDays ?? DEFAULT_GRACE_DAYS;

/** Recargo por demora en céntimos: tramos diarios sobre los días que superan la gracia, con mínimo y tope. */
export function lateFee(amountCents, dueIso, paidIso) {
  const chargeable = Math.max(0, daysBetween(dueIso, paidIso) - GRACE_DAYS);
  if (chargeable === 0) return 0;
  let remaining = chargeable, previousLimit = 0, bps = 0;
  for (const tier of LATE_TIERS) {
    const inTier = Math.min(remaining, tier.upToDays - previousLimit);
    bps += inTier * tier.bpsPerDay;
    remaining -= inTier;
    previousLimit = tier.upToDays;
    if (remaining <= 0) break;
  }
  const fee = Math.round(amountCents * bps / 10000);
  return Math.max(MIN_FEE_CENTS, Math.min(fee, Math.round(amountCents * MAX_FEE_BPS / 10000)));
}
