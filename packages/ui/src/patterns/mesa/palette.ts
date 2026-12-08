/**
 * El campo de Phantom como paleta: mientras escribes, sugiere a dónde ir (una sesión, un objeto del lienzo, una
 * tarea, otro proyecto). Elegir una sugerencia navega; no envía nada a Phantom ni gasta un turno. Puro.
 */
import type { IconName } from '../../components/Icon/icons';

export type PaletteKind = 'session' | 'object' | 'task' | 'project';

export interface PaletteItem {
  /** Único entre todas las sugerencias (la mesa lo prefija con su clase). */
  id: string;
  kind: PaletteKind;
  label: string;
  /** Lo que distingue a dos con el mismo nombre: la rama, el estado, el tipo de objeto. También se busca en él. */
  detail?: string;
  icon?: IconName;
}

export const PALETTE_KIND_WORD: Record<PaletteKind, string> = { session: 'Sesión', object: 'Objeto', task: 'Tarea', project: 'Proyecto' };

/** Cuántas se enseñan: la lista es para elegir de un vistazo, no para recorrerla. */
export const PALETTE_LIMIT = 6;
/** Con menos letras casi todo coincide: no se sugiere. */
export const PALETTE_MIN_QUERY = 2;

/** Minúsculas y sin acentos: «sesion» encuentra «Sesión». */
export const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const KIND_ORDER: Record<PaletteKind, number> = { session: 0, object: 1, task: 2, project: 3 };

/**
 * Las sugerencias para lo escrito. Todas las palabras deben estar en el nombre o en el detalle. Primero las que
 * empiezan por lo escrito, luego las que tienen una palabra que empieza así, luego el resto; a igualdad,
 * sesiones, objetos, tareas y proyectos, en el orden en que llegaron.
 */
export function paletteMatches(text: string, items: readonly PaletteItem[], limit = PALETTE_LIMIT): PaletteItem[] {
  const query = fold(text.trim());
  if (query.length < PALETTE_MIN_QUERY || query.startsWith('/')) return [];
  const words = query.split(/\s+/);
  const ranked: { item: PaletteItem; rank: number; index: number }[] = [];
  items.forEach((item, index) => {
    const label = fold(item.label), all = `${label} ${fold(item.detail ?? '')}`;
    if (!words.every((word) => all.includes(word))) return;
    const rank = label.startsWith(query) ? 0 : label.split(/[^\p{L}\p{N}]+/u).some((part) => part.startsWith(words[0]!)) ? 1 : label.includes(words[0]!) ? 2 : 3;
    ranked.push({ item, rank, index });
  });
  return ranked.sort((a, b) => a.rank - b.rank || KIND_ORDER[a.item.kind] - KIND_ORDER[b.item.kind] || a.index - b.index).slice(0, limit).map((entry) => entry.item);
}
