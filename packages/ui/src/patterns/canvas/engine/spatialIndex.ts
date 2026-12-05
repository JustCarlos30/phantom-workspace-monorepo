import type { Rect } from './camera';

export interface SpatialItem extends Rect {
  id: string;
}

export interface SpatialIndex<T extends SpatialItem> {
  readonly cellSize: number;
  /**
   * Elementos de las celdas que cubren `rect`, en orden de inserción y sin duplicados.
   * Mismo `cellKey`, mismo resultado: el culling no cambia hasta cruzar una celda.
   */
  query(rect: Rect): T[];
  /** Clave del rango de celdas que cubre `rect`; cambia solo al cruzar una celda. */
  cellKey(rect: Rect): string;
}

/** Celda base del índice, en unidades del plano. */
export const CELL_SIZE = 512;

/**
 * Celda de culling para la escala `z`: crece en potencias de 2 al alejar, para que en pantalla mida
 * siempre entre ~500 y ~1000 px. Así el pan en far no cruza una celda (ni hace commit) en cada fotograma.
 */
export function cullCell(z: number, base = CELL_SIZE): number {
  return base * 2 ** Math.max(0, Math.ceil(Math.log2(1 / z) - 1e-9));
}

/** `rect` ampliado hacia fuera hasta el borde de las celdas de `cell` que toca. */
export function snapToCells(rect: Rect, cell: number): Rect {
  const x = Math.floor(rect.x / cell) * cell;
  const y = Math.floor(rect.y / cell) * cell;
  return {
    x,
    y,
    width: (Math.floor((rect.x + rect.width) / cell) + 1) * cell - x,
    height: (Math.floor((rect.y + rect.height) / cell) + 1) * cell - y,
  };
}

/** Índice espacial por rejilla hash. */
export function createSpatialIndex<T extends SpatialItem>(items: readonly T[], cellSize = CELL_SIZE): SpatialIndex<T> {
  const cells = new Map<string, number[]>();
  const range = (rect: Rect) => ({
    c0: Math.floor(rect.x / cellSize),
    r0: Math.floor(rect.y / cellSize),
    c1: Math.floor((rect.x + rect.width) / cellSize),
    r1: Math.floor((rect.y + rect.height) / cellSize),
  });

  items.forEach((item, index) => {
    const { c0, r0, c1, r1 } = range(item);
    for (let c = c0; c <= c1; c++) {
      for (let r = r0; r <= r1; r++) {
        const key = `${c}:${r}`;
        const bucket = cells.get(key);
        if (bucket) bucket.push(index);
        else cells.set(key, [index]);
      }
    }
  });

  return {
    cellSize,
    query(rect) {
      const { c0, r0, c1, r1 } = range(rect);
      const found = new Set<number>();
      for (let c = c0; c <= c1; c++) {
        for (let r = r0; r <= r1; r++) {
          for (const index of cells.get(`${c}:${r}`) ?? []) found.add(index);
        }
      }
      const result: T[] = [];
      for (const index of [...found].sort((a, b) => a - b)) {
        const item = items[index];
        if (item) result.push(item);
      }
      return result;
    },
    cellKey(rect) {
      const { c0, r0, c1, r1 } = range(rect);
      return `${c0},${r0},${c1},${r1}`;
    },
  };
}
