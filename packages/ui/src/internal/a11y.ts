/**
 * Nombre accesible de un elemento gráfico: con `label` es una imagen con nombre; sin él, decoración
 * que el lector de pantalla salta. Lo usan Icon, Spinner, Badge, ProjectMark, Kbd y Titi.
 */
export function graphicLabel(label?: string) {
  return label ? ({ role: 'img', 'aria-label': label } as const) : ({ 'aria-hidden': true } as const);
}
