// Reparto proporcional de céntimos. Reglas: docs/SPEC.md, sección 2.

/** Reparte `total` entre las partes en proporción a `weights`; la suma de las partes es `total`. */
export function allocate(total, weights) {
  if (!Number.isInteger(total) || total < 0) throw new RangeError('allocate: total debe ser un entero >= 0');
  if (!Array.isArray(weights) || !weights.length || weights.some(w => !Number.isInteger(w) || w < 0)) throw new RangeError('allocate: pesos enteros >= 0');
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) throw new RangeError('allocate: la suma de pesos debe ser > 0');
  const parts = weights.map((weight, index) => {
    const quota = total * weight;
    return { index, weight, share: (quota - (quota % sum)) / sum, remainder: quota % sum };
  });
  let left = total - parts.reduce((a, part) => a + part.share, 0);
  for (const part of [...parts].sort((a, b) => b.remainder - a.remainder || b.weight - a.weight || a.index - b.index)) {
    if (left === 0) break;
    part.share++;
    left--;
  }
  return parts.map(part => part.share);
}
