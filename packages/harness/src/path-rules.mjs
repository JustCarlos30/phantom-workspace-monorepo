import path from 'node:path';

/** Sintaxis de una ruta exacta; no hace I/O ni consulta políticas o contratos. */
export function relativeFile(value) {
  if (typeof value !== 'string' || !value || value.includes('\0') || value.includes('\\') || path.isAbsolute(value)) {
    throw new Error(`Ruta relativa inválida: ${value}`);
  }
  const parts = value.split('/');
  if (parts.some(p => !p || ['.', '..', '.git', '.phantom'].includes(p)) || /[*?\[\]]/.test(value)) {
    throw new Error(`Se requiere una ruta exacta dentro del workspace: ${value}`);
  }
  return value;
}
