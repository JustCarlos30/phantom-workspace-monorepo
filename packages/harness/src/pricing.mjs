// Precios de lista por modelo. Módulo puro y sin E/S: recibe el documento ya
// parseado (phantom.models.json) y nunca contiene precios en código.

const required = ['inputPerMTok', 'outputPerMTok'];
const optional = ['cacheReadPerMTok', 'cacheWritePerMTok'];

function validPrice(id, price) {
  if (!price || typeof price !== 'object' || Array.isArray(price)) throw new Error(`precio de ${id} debe ser un objeto`);
  const result = {};
  for (const field of [...required, ...optional]) {
    const value = price[field];
    if (value == null && optional.includes(field)) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error(`precio de ${id}: ${field} debe ser un número finito no negativo`);
    result[field] = value;
  }
  return result;
}

/** Une `models.*.{id,price}` y `prices` en un Map id de modelo -> precio (USD por millón de tokens). */
export function priceTable(doc) {
  const table = new Map();
  const add = (id, price) => {
    if (typeof id !== 'string' || !id.trim()) throw new Error('id de modelo con precio debe ser una cadena no vacía');
    table.set(id, validPrice(id, price));
  };
  if (doc == null) return table;
  if (typeof doc !== 'object' || Array.isArray(doc)) throw new Error('doc de modelos debe ser un objeto');
  for (const [name, model] of Object.entries(doc.models ?? {})) {
    if (model?.price == null) continue;
    add(model.id ?? name, model.price);
  }
  for (const [id, price] of Object.entries(doc.prices ?? {})) add(id, price);
  return table;
}

/**
 * Costo a precio de lista en USD. `tokens` usa los nombres del ledger:
 * `{ input, output, cacheRead, cacheWrite }` (los ausentes cuentan 0; `reasoning` se ignora).
 * Devuelve null si no hay precio o no hay tokens medibles. Si hay tokens de caché
 * y el precio no declara esa clase, devuelve null en vez de subestimar.
 */
export function listCost(tokens, price) {
  if (!price || !tokens) return null;
  const amount = key => Number.isFinite(tokens[key]) && tokens[key] > 0 ? tokens[key] : 0;
  const parts = [['input', 'inputPerMTok'], ['output', 'outputPerMTok'], ['cacheRead', 'cacheReadPerMTok'], ['cacheWrite', 'cacheWritePerMTok']];
  let total = 0, measurable = false;
  for (const [key, rate] of parts) {
    const count = amount(key);
    if (!count) continue;
    if (!Number.isFinite(price[rate])) return null;
    measurable = true;
    total += count * price[rate] / 1e6;
  }
  return measurable ? total : null;
}
