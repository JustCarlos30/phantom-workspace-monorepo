// Datos de formato por locale. Archivo generado desde el catálogo central de i18n: NO se edita a mano en este
// repositorio (lo mantiene otro equipo y las peticiones de nuevos locales se hacen allí).
const freeze = value => Object.freeze(value);

export const LOCALES = freeze({
  'es-ES': freeze({ group: '.', decimal: ',', symbol: '€', symbolPosition: 'suffix', minGroupDigits: 5 }),
  'en-US': freeze({ group: ',', decimal: '.', symbol: '$', symbolPosition: 'prefix', minGroupDigits: 4 }),
  'de-CH': freeze({ group: '’', decimal: '.', symbol: 'CHF', symbolPosition: 'prefix-spaced', minGroupDigits: 4 }),
});
