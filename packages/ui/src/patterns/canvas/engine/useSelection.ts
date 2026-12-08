import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { boundsOf, mergeSelected, nodesIn, rectBetween, sameSelection, selectionNudge, snapDelta, toggleSelected, type SelectionBox } from '../selection';
import type { CanvasPointerTool } from '../types';
import type { CameraController } from './useCamera';

/** Dónde se pulsó: el nodo (si lo hay), el punto del plano y el de la ventana. */
export interface CanvasHit {
  /** Nodo libre o tarea bajo el puntero; sin él, es el fondo. */
  nodeId?: string;
  /** Punto en las coordenadas de los nodos libres (las del plano con `nodeCoordinates="plane"`). */
  x: number;
  y: number;
  /** Punto dentro del nodo, en fracción de su caja (0–1). */
  at?: { x: number; y: number };
  /** Punto en la ventana: para anclar un menú. */
  clientX: number;
  clientY: number;
}

export interface SelectionOptions {
  tool: CanvasPointerTool;
  selection: readonly string[];
  /** Cajas de los nodos libres, en el plano. */
  nodes(): readonly SelectionBox[];
  /** Origen de las coordenadas de los nodos libres dentro del plano. */
  origin(): { x: number; y: number };
  onChange(ids: string[]): void;
  /** Sin él, la selección no se mueve en bloque. */
  onMove?: (ids: readonly string[], dx: number, dy: number) => void;
  onRemove?: (ids: readonly string[]) => void;
  /** Lo que se mueve con la selección además de ella (lo que encierra un grupo). */
  expand?: (ids: readonly string[]) => readonly string[];
  /** Herramienta Comentario: se pulsó (sin arrastrar) en un punto. */
  onPoint?: (hit: CanvasHit) => void;
  /** Clic derecho fuera de un campo de texto. */
  onMenu?: (hit: CanvasHit) => void;
}

const CONTROL = 'button, a, input, textarea, select, [role="menu"], [role="textbox"], [role="switch"], [data-canvas-ui]';
const TEXT = 'input, textarea, [contenteditable="true"], [role="textbox"], webview, .xterm';
const DRAG_THRESHOLD = 3;

/**
 * Selección múltiple, pins y menú contextual del lienzo, con listeners nativos sobre el viewport (sin renders
 * de React durante el gesto). Mayús + clic suma o quita un nodo libre; Mayús + arrastrar el fondo dibuja el
 * marco; arrastrar la cabecera de un nodo seleccionado mueve el conjunto, con imán (Alt lo suelta); las flechas
 * lo desplazan y Suprimir pide borrarlo. Con un solo nodo seleccionado no interviene: lo mueve su propio marco.
 */
export function useSelection(viewportRef: RefObject<HTMLElement | null>, marqueeRef: RefObject<HTMLElement | null>, controller: CameraController, options: SelectionOptions) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const hitOf = useCallback(
    (event: { clientX: number; clientY: number; target: EventTarget | null }): CanvasHit | undefined => {
      const el = viewportRef.current;
      if (!el) return undefined;
      const box = el.getBoundingClientRect();
      const camera = controller.get();
      const origin = optionsRef.current.origin();
      const plane = { x: (event.clientX - box.left - camera.x) / camera.z, y: (event.clientY - box.top - camera.y) / camera.z };
      const holder = event.target instanceof Element ? event.target.closest('[data-canvas-slot], [data-task-id]') : null;
      const nodeId = holder?.getAttribute('data-canvas-slot') ?? holder?.getAttribute('data-task-id') ?? undefined;
      const node = nodeId ? optionsRef.current.nodes().find((item) => item.id === nodeId) : undefined;
      const clamp = (value: number) => Math.min(1, Math.max(0, value));
      return {
        ...(nodeId ? { nodeId } : {}),
        x: plane.x - origin.x,
        y: plane.y - origin.y,
        ...(node ? { at: { x: clamp((plane.x - node.x) / node.width), y: clamp((plane.y - node.y) / node.height) } } : {}),
        clientX: event.clientX,
        clientY: event.clientY,
      };
    },
    [viewportRef, controller],
  );

  /** Sigue al puntero hasta que se suelta; `Escape` o un `pointercancel` lo dejan como estaba. */
  const track = (start: PointerEvent, onMove: (event: PointerEvent) => void, onEnd: (commit: boolean, event?: PointerEvent) => void) => {
    let moved = false;
    const move = (event: PointerEvent) => {
      if (!moved && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < DRAG_THRESHOLD) return;
      moved = true;
      onMove(event);
    };
    const finish = (commit: boolean, event?: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      onEnd(commit && moved, event);
    };
    const up = (event: PointerEvent) => finish(true, event);
    const cancel = () => finish(false);
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
  };

  /** Mayús + arrastrar el fondo: el marco suma lo que toca a lo que ya había. */
  const startMarquee = (start: PointerEvent) => {
    const el = viewportRef.current;
    const mark = marqueeRef.current;
    if (!el) return;
    const base = optionsRef.current.selection;
    let last: readonly string[] = base;
    controller.stop();
    track(
      start,
      (event) => {
        const box = el.getBoundingClientRect();
        const screen = rectBetween({ x: start.clientX - box.left, y: start.clientY - box.top }, { x: event.clientX - box.left, y: event.clientY - box.top });
        if (mark) {
          mark.hidden = false;
          mark.style.transform = `translate(${screen.x}px, ${screen.y}px)`;
          mark.style.width = `${screen.width}px`;
          mark.style.height = `${screen.height}px`;
        }
        const camera = controller.get();
        const world = { x: (screen.x - camera.x) / camera.z, y: (screen.y - camera.y) / camera.z, width: screen.width / camera.z, height: screen.height / camera.z };
        const next = mergeSelected(base, nodesIn(world, optionsRef.current.nodes()));
        if (!sameSelection(next, last)) {
          last = next;
          optionsRef.current.onChange(next);
        }
      },
      (commit) => {
        if (mark) mark.hidden = true;
        if (!commit && !sameSelection(last, base)) optionsRef.current.onChange([...base]);
      },
    );
  };

  /** El fondo se pulsó con el botón principal: `true` si el gesto es de la selección y el lienzo no debe moverse. */
  const onBackgroundDown = useCallback((event: PointerEvent): boolean => {
    const { tool, selection, onChange } = optionsRef.current;
    if (tool !== 'select') return tool === 'comment';
    if (event.shiftKey) {
      startMarquee(event);
      return true;
    }
    if (selection.length > 0) onChange([]);
    return false;
    // `startMarquee` solo lee refs.
  }, []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const slotOf = (target: EventTarget | null) => (target instanceof Element ? target.closest('[data-canvas-slot]') : null);

    const startBlockMove = (start: PointerEvent, ids: readonly string[]) => {
      const { nodes, onMove } = optionsRef.current;
      const z = controller.get().z;
      const all = nodes();
      const bounds = boundsOf(all.filter((node) => ids.includes(node.id)));
      const others = all.filter((node) => !ids.includes(node.id));
      const slots = ids.flatMap((id) => el.querySelector<HTMLElement>(`[data-canvas-slot="${CSS.escape(id)}"]`) ?? []);
      let last = { dx: 0, dy: 0 };
      track(
        start,
        (event) => {
          const raw = { dx: (event.clientX - start.clientX) / z, dy: (event.clientY - start.clientY) / z };
          /* Alt suelta el imán mientras se mantiene. */
          last = event.altKey || !bounds ? raw : snapDelta(bounds, raw.dx, raw.dy, others, z);
          for (const slot of slots) {
            slot.setAttribute('data-moving', '');
            slot.style.transform = `translate(${last.dx}px, ${last.dy}px)`;
          }
        },
        (commit) => {
          for (const slot of slots) {
            slot.removeAttribute('data-moving');
            slot.style.transform = '';
          }
          if (commit) onMove?.(ids, last.dx, last.dy);
        },
      );
    };

    const onPointerDown = (event: PointerEvent) => {
      const { tool, selection, onChange, onMove, onPoint, expand } = optionsRef.current;
      if (event.button !== 0 || el.hasAttribute('data-hand')) return;
      const target = event.target instanceof Element ? event.target : null;
      if (tool === 'comment') {
        /* El puntero deja un pin, también sobre un nodo: lo de debajo no se activa. Un arrastre no deja nada. */
        if (!onPoint || target?.closest('[data-canvas-overlay]')) return;
        event.preventDefault();
        event.stopPropagation();
        let dragged = false;
        track(event, () => { dragged = true; }, (_commit, up) => {
          const hit = !dragged && up ? hitOf({ clientX: up.clientX, clientY: up.clientY, target: event.target }) : undefined;
          if (hit) onPoint(hit);
        });
        return;
      }
      if (tool !== 'select') return;
      const id = slotOf(target)?.getAttribute('data-canvas-slot');
      if (!id) return;
      const control = target?.closest(CONTROL) != null;
      if (event.shiftKey && !control) {
        event.preventDefault();
        event.stopPropagation();
        onChange(toggleSelected(selection, id));
        return;
      }
      if (selection.length > 1 && selection.includes(id)) {
        /* La cabecera de cualquiera de los seleccionados es el asa del conjunto. */
        if (onMove && !control && target?.closest('header')) {
          event.stopPropagation();
          startBlockMove(event, [...new Set(expand?.(selection) ?? selection)]);
        }
        return;
      }
      /* Un clic sin Mayús deja solo ese nodo: el siguiente Mayús + clic parte de él. */
      if (!(selection.length === 1 && selection[0] === id)) onChange([id]);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const { tool, selection, onChange, onMove, onRemove, expand } = optionsRef.current;
      if (tool !== 'select' || selection.length === 0 || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as Element;
      /* Solo con el foco en el plano o en un nodo, nunca dentro de un campo. */
      if (target !== el && !target.matches('[data-canvas-node]')) return;
      if (event.key === 'Escape') {
        onChange([]);
        return;
      }
      /* Con un solo nodo, las flechas y Suprimir son de su marco. */
      if (selection.length < 2) return;
      const step = selectionNudge(event.key, event.shiftKey);
      if (step && onMove) {
        event.preventDefault();
        event.stopPropagation();
        onMove([...new Set(expand?.(selection) ?? selection)], step.dx, step.dy);
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && onRemove) {
        event.preventDefault();
        event.stopPropagation();
        onRemove(selection);
      }
    };

    const onContextMenu = (event: MouseEvent) => {
      const { onMenu } = optionsRef.current;
      const target = event.target instanceof Element ? event.target : null;
      /* En un campo o en una página, el clic derecho es suyo. */
      if (!onMenu || target?.closest(TEXT) || target?.closest('[data-canvas-overlay]')) return;
      const hit = hitOf(event);
      if (!hit) return;
      event.preventDefault();
      onMenu(hit);
    };

    el.addEventListener('pointerdown', onPointerDown, true);
    el.addEventListener('keydown', onKeyDown, true);
    el.addEventListener('contextmenu', onContextMenu);
    return () => {
      el.removeEventListener('pointerdown', onPointerDown, true);
      el.removeEventListener('keydown', onKeyDown, true);
      el.removeEventListener('contextmenu', onContextMenu);
    };
    // `track` y `startMarquee` solo leen refs.
  }, [viewportRef, controller, hitOf]);

  return { onBackgroundDown };
}
