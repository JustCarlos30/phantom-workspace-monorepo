// Construcción de facturas. Reglas: docs/SPEC.md, sección 3.
import { divRound } from './money.mjs';
import { allocate } from './allocate.mjs';

export function buildInvoice({ lines, discountBps = 0 }) {
  if (!Array.isArray(lines) || !lines.length) throw new RangeError('buildInvoice: se requiere al menos una línea');
  if (!Number.isInteger(discountBps) || discountBps < 0 || discountBps > 10000) throw new RangeError('buildInvoice: discountBps fuera de rango');
  const nets = lines.map(line => line.units * line.unitCents);
  const subtotal = nets.reduce((a, b) => a + b, 0);
  const discount = divRound(subtotal * discountBps, 10000);
  const discounts = subtotal === 0 ? nets.map(() => 0) : allocate(discount, nets);
  const out = lines.map((line, i) => {
    const base = nets[i] - discounts[i];
    return { sku: line.sku, net: nets[i], discount: discounts[i], base, tax: divRound(base * line.taxBps, 10000) };
  });
  const tax = out.reduce((a, line) => a + line.tax, 0);
  return { lines: out, subtotal, discount, tax, total: subtotal - discount + tax };
}
