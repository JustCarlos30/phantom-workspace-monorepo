// Aritmética de importes en céntimos. Reglas: docs/SPEC.md, sección 1.

/** n / d redondeado al entero más próximo, mitades al par y simétrico en negativos (n y d enteros, d > 0). */
export function divRound(n, d) {
  if (!Number.isInteger(n) || !Number.isInteger(d) || d <= 0) throw new RangeError('divRound: se esperan enteros con d > 0');
  const magnitude = Math.abs(n);
  const q = (magnitude - (magnitude % d)) / d;
  const twice = 2 * (magnitude % d);
  const rounded = q + (twice > d || (twice === d && q % 2 === 1) ? 1 : 0);
  return n < 0 && rounded !== 0 ? -rounded : rounded;
}
