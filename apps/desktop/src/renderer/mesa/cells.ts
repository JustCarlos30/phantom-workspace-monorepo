/**
 * Lo pintado de cada nodo de sesión, guardado mientras no cambie nada de lo que usa. `renderNode` de la mesa se
 * vuelve a crear con cada foto (depende de la lista de sesiones) y el lienzo lo llama para todos los nodos
 * montados; devolver el mismo elemento le dice a React que ese nodo sigue igual y no lo recorre. Con una sesión
 * transmitiendo, las demás no se vuelven a pintar.
 *
 * Quien lo usa enumera en `deps` todo lo que su `build` lee y puede cambiar: si falta algo, el nodo se queda
 * con lo viejo.
 */
import type { ReactNode } from 'react';

/**
 * Cuántos nodos se construyeron y cuántos se reutilizaron, por sesión, y qué posición de `deps` obligó a
 * construir: lo leen la prueba de rendimiento y el banco del lienzo (`e2e/bench-canvas.mjs`).
 */
export const cellStats = { built: 0, reused: 0, byId: {} as Record<string, number>, changed: [] as number[] };
(globalThis as { __phantomCells?: typeof cellStats }).__phantomCells = cellStats;

export interface Cells {
  (id: string, deps: readonly unknown[], build: () => ReactNode): ReactNode;
  /** Olvida los nodos que ya no están: no retiene la conversación de una sesión cerrada. */
  keep(ids: ReadonlySet<string>): void;
}

export function createCells(): Cells {
  const cells = new Map<string, { deps: readonly unknown[]; node: ReactNode }>();
  const cell = (id: string, deps: readonly unknown[], build: () => ReactNode) => {
    const known = cells.get(id);
    const moved = known && known.deps.length === deps.length ? deps.findIndex((dep, index) => !Object.is(dep, known.deps[index])) : 0;
    if (known && moved < 0) { cellStats.reused += 1; return known.node; }
    const node = build();
    cells.set(id, { deps, node });
    cellStats.built += 1; cellStats.byId[id] = (cellStats.byId[id] ?? 0) + 1; if (known) cellStats.changed[moved] = (cellStats.changed[moved] ?? 0) + 1;
    return node;
  };
  cell.keep = (ids: ReadonlySet<string>) => { for (const id of cells.keys()) if (!ids.has(id)) { cells.delete(id); delete cellStats.byId[id]; } };
  return cell;
}
