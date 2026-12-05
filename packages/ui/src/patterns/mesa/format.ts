/** Formato de texto compartido por los patrones de la mesa. */

/**
 * «1 sesión», «3 sesiones». Un solo sitio para el plural (antes había una copia en ContextSheet y otra en
 * Minimap; canvas/group.ts conserva la suya, `count`, que es de otro dueño).
 */
export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
