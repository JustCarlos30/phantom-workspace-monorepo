const DAY = 86400000;

/** Días naturales entre dos fechas ISO (YYYY-MM-DD); negativo si `to` es anterior a `from`. */
export function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}
