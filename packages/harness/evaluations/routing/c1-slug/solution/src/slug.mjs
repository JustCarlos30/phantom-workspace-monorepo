// Convierte un título en un slug para URLs.
export function slugify(text) {
  if (typeof text !== 'string') throw new TypeError('slugify espera un string');
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
