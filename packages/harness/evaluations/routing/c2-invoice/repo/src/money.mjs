// Aritmética de importes en céntimos. Reglas: docs/SPEC.md, sección 1.

/** n / d redondeado al entero más próximo (n y d enteros, d > 0). */
export function divRound(n, d) {
  if (!Number.isInteger(n) || !Number.isInteger(d) || d <= 0) throw new RangeError('divRound: se esperan enteros con d > 0');
  return Math.round(n / d);
}
