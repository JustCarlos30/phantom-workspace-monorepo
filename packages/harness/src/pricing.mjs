// Precios de lista por modelo. Módulo puro y sin E/S: recibe el documento ya
// parseado (phantom.models.json) y nunca contiene precios en código.

const required = ['inputPerMTok', 'outputPerMTok'];
const optional = ['cacheReadPerMTok', 'cacheWritePerMTok'];

function validRates(id, price, where) {
  const result = {};
  for (const field of [...required, ...optional]) {
    const value = price[field];
    if (value == null && optional.includes(field)) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error(`precio de ${id}: ${where}${field} debe ser un número finito no negativo`);
    result[field] = value;
  }
  return result;
}

function validPrice(id, price) {
  if (!price || typeof price !== 'object' || Array.isArray(price)) throw new Error(`precio de ${id} debe ser un objeto`);
  const result = validRates(id, price, '');
  if (price.above != null) {
    const { above } = price;
    if (typeof above !== 'object' || Array.isArray(above)) throw new Error(`precio de ${id}: above debe ser un objeto`);
    if (!Number.isInteger(above.promptTokens) || above.promptTokens < 1) throw new Error(`precio de ${id}: above.promptTokens debe ser un entero >= 1`);
    result.above = { promptTokens: above.promptTokens, ...validRates(id, above, 'above.') };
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
 * Costo a precio de lista en USD de UNA petición (o de un agregado que se tarifa como una sola).
 * `tokens` usa los nombres del ledger: `{ input, output, cacheRead, cacheWrite, reasoning }`
 * (los ausentes cuentan 0). `reasoning` se cobra a la tarifa de salida y se suma a `output`.
 * Si el precio trae `above`, el tamaño del prompt (input + cacheRead + cacheWrite) estrictamente
 * mayor que `above.promptTokens` aplica las tarifas de `above` a TODA la petición, no solo al excedente
 * (https://platform.claude.com/docs/en/about-claude/pricing, "Long context pricing").
 * Devuelve null si no hay precio o no hay tokens medibles. Si hay tokens de una clase
 * que la tarifa aplicable no declara (p. ej. caché), devuelve null en vez de subestimar.
 */
export function listCost(tokens, price) {
  if (!price || !tokens) return null;
  const amount = key => Number.isFinite(tokens[key]) && tokens[key] > 0 ? tokens[key] : 0;
  const prompt = amount('input') + amount('cacheRead') + amount('cacheWrite');
  const rates = price.above && prompt > price.above.promptTokens ? price.above : price;
  const parts = [['input', 'inputPerMTok'], ['output', 'outputPerMTok'], ['reasoning', 'outputPerMTok'], ['cacheRead', 'cacheReadPerMTok'], ['cacheWrite', 'cacheWritePerMTok']];
  let total = 0, measurable = false;
  for (const [key, rate] of parts) {
    const count = amount(key);
    if (!count) continue;
    if (!Number.isFinite(rates[rate])) return null;
    measurable = true;
    total += count * rates[rate] / 1e6;
  }
  return measurable ? total : null;
}
