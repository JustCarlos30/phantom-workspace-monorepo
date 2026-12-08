import { LOCALES } from './locale-data.mjs';

/** Da formato a un importe en céntimos según los datos del locale. */
export function formatMoney(cents, locale) {
  const data = LOCALES[locale];
  if (!data) throw new RangeError(`formatMoney: locale no soportado: ${locale}`);
  const negative = cents < 0, abs = Math.abs(cents);
  const whole = String(Math.floor(abs / 100)), fraction = String(abs % 100).padStart(2, '0');
  const grouped = whole.length >= data.minGroupDigits ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, data.group) : whole;
  const number = `${grouped}${data.decimal}${fraction}`;
  const text = data.symbolPosition === 'prefix' ? `${data.symbol}${number}` : `${number} ${data.symbol}`;
  return negative ? `-${text}` : text;
}
