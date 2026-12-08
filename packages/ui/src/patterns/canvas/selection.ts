/**
 * Selección múltiple del lienzo, sin React ni DOM: qué cae dentro de un marco, cómo se suma y se quita un
 * nodo, la caja del conjunto y el imán al moverlo en bloque. Lo usan `engine/useSelection.ts` y quien monta la mesa.
 */
import type { Rect } from './engine/camera';

export type SelectionBox = Rect & { id: string };

/** Imán: distancia en píxeles de pantalla a la que un borde del conjunto se pega al de un vecino. */
export const SELECTION_SNAP_PX = 6;
/** Paso de las flechas sobre la selección, y con Mayús. */
export const SELECTION_NUDGE = { step: 8, big: 48 } as const;

/** El rectángulo entre dos puntos, se arrastre hacia donde se arrastre. */
export function rectBetween(a: { x: number; y: number }, b: { x: number; y: number }): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

/** Los nodos que el marco toca (no hace falta encerrarlos enteros), en el orden en que se pintan. */
export function nodesIn(marquee: Rect, nodes: readonly SelectionBox[]): string[] {
  return nodes
    .filter((node) => node.x < marquee.x + marquee.width && marquee.x < node.x + node.width && node.y < marquee.y + marquee.height && marquee.y < node.y + node.height)
    .map((node) => node.id);
}

/** Mayús + clic: entra si no estaba, sale si estaba. */
export function toggleSelected(selection: readonly string[], id: string): string[] {
  return selection.includes(id) ? selection.filter((item) => item !== id) : [...selection, id];
}

/** Lo que había más lo que añade el marco, sin repetir. */
export function mergeSelected(base: readonly string[], added: readonly string[]): string[] {
  return [...base, ...added.filter((id) => !base.includes(id))];
}

export const sameSelection = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, index) => id === b[index]);

/** La caja que encierra a todas; `undefined` sin cajas. */
export function boundsOf(boxes: readonly Rect[]): Rect | undefined {
  if (boxes.length === 0) return undefined;
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return { x, y, width: Math.max(...boxes.map((box) => box.x + box.width)) - x, height: Math.max(...boxes.map((box) => box.y + box.height)) - y };
}

/**
 * Imán del conjunto: cuánto corregir un desplazamiento para que la caja de lo que se mueve quede pegada a un
 * vecino. Por eje, bordes con bordes y centro con centro, a menos de `reach` px de pantalla; gana el más
 * cercano. Sin candidato, el desplazamiento no cambia. Es la misma regla que el imán de una sesión sola.
 */
export function snapDelta(box: Rect, dx: number, dy: number, others: readonly Rect[], zoom: number, reach = SELECTION_SNAP_PX): { dx: number; dy: number } {
  const limit = reach / (zoom > 0 ? zoom : 1);
  const axis = (start: number, size: number, delta: number, key: 'x' | 'y', side: 'width' | 'height') => {
    let best: number | undefined;
    for (const other of others) {
      for (const a of [0, 0.5, 1]) {
        for (const b of [0, 0.5, 1]) {
          if ((a === 0.5) !== (b === 0.5)) continue;
          const diff = other[key] + other[side] * b - (start + delta + size * a);
          if (Math.abs(diff) <= limit && (best === undefined || Math.abs(diff) < Math.abs(best))) best = diff;
        }
      }
    }
    return delta + (best ?? 0);
  };
  return { dx: axis(box.x, box.width, dx, 'x', 'width'), dy: axis(box.y, box.height, dy, 'y', 'height') };
}

/** Desplazamiento de una flecha; `undefined` si la tecla no es una flecha. */
export function selectionNudge(key: string, big: boolean): { dx: number; dy: number } | undefined {
  const step = big ? SELECTION_NUDGE.big : SELECTION_NUDGE.step;
  if (key === 'ArrowLeft') return { dx: -step, dy: 0 };
  if (key === 'ArrowRight') return { dx: step, dy: 0 };
  if (key === 'ArrowUp') return { dx: 0, dy: -step };
  if (key === 'ArrowDown') return { dx: 0, dy: step };
  return undefined;
}

/** «3 seleccionados», para el lector de pantalla y la barra de la selección. */
export const selectionLabel = (count: number) => (count === 1 ? '1 seleccionado' : `${count} seleccionados`);
