// Convierte un título en un slug para URLs.
export function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-');
}
