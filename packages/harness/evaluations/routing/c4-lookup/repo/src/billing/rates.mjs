// Parámetros del recargo por demora. Los tramos se aplican por día natural de demora computable.
export const DEFAULT_GRACE_DAYS = 3;
export const LATE_TIERS = Object.freeze([
  { upToDays: 30, bpsPerDay: 4 },
  { upToDays: Infinity, bpsPerDay: 6 },
]);
export const MAX_FEE_BPS = 300;
export const MIN_FEE_CENTS = 1000;
