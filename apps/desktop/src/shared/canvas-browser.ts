/** Lo que comparten el main y el renderer sobre el navegador del lienzo. Módulo puro. */

/** Partición de sesión de las páginas del lienzo: separada de la de la app, sin permisos ni descargas. */
export const BROWSER_PARTITION = 'persist:phantom-lienzo';

/** Solo direcciones web: nada de `file:`, `javascript:`, `data:` ni esquemas propios. */
export function isWebUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 8192) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}
