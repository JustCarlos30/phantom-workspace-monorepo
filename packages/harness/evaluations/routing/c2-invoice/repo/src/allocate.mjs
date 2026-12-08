// Reparto proporcional de céntimos. Reglas: docs/SPEC.md, sección 2.

/** Reparte `total` entre las partes en proporción a `weights`; la suma de las partes es `total`. */
export function allocate(total, weights) {
  if (!Number.isInteger(total) || total < 0) throw new RangeError('allocate: total debe ser un entero >= 0');
  if (!Array.isArray(weights) || !weights.length || weights.some(w => !Number.isInteger(w) || w < 0)) throw new RangeError('allocate: pesos enteros >= 0');
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) throw new RangeError('allocate: la suma de pesos debe ser > 0');
  const shares = weights.map(w => Math.floor(total * w / sum));
  let left = total - shares.reduce((a, b) => a + b, 0);
  for (let i = 0; left > 0; i = (i + 1) % shares.length) {
    shares[i]++;
    left--;
  }
  return shares;
}
