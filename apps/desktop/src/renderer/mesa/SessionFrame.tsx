/**
 * El marco de una sesión en el lienzo: arrastrar su cabecera la mueve, el asa de la esquina la redimensiona y,
 * con el nodo enfocado, las flechas la desplazan. No guarda nada: avisa a `useLayout`, que lo escribe en el host.
 */
import { useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { nudgeOf, resizedSession, type Box } from '../../shared/layout';
import * as styles from './layout.css';

export interface SessionFrameActions {
  /** Caja vigente de la sesión, o `undefined` si ya no está en el lienzo. */
  box(id: string): Box | undefined;
  /** Zoom del lienzo: los píxeles del puntero se pasan al plano. */
  zoom(): number;
  /** Corrige un desplazamiento con el imán (bordes y centros de los vecinos). */
  snap(id: string, dx: number, dy: number): { dx: number; dy: number };
  move(id: string, dx: number, dy: number): void;
  resize(id: string, size: { width: number; height: number }): void;
}

const CONTROL = 'button, a, input, textarea, select, [role="menu"], [role="textbox"], [role="switch"], [data-canvas-ui]';
const DRAG_THRESHOLD = 3;

/** Sigue al puntero hasta que se suelta; `Escape` o un `pointercancel` lo dejan como estaba. */
function track(event: ReactPointerEvent, zoom: number, onMove: (dx: number, dy: number, alt: boolean) => void, onEnd: (commit: boolean) => void) {
  const start = { x: event.clientX, y: event.clientY };
  let moved = false;
  const move = (next: PointerEvent) => {
    if (!moved && Math.hypot(next.clientX - start.x, next.clientY - start.y) < DRAG_THRESHOLD) return;
    moved = true;
    onMove((next.clientX - start.x) / zoom, (next.clientY - start.y) / zoom, next.altKey);
  };
  const finish = (commit: boolean) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key, true);
    onEnd(commit && moved);
  };
  const up = () => finish(true);
  const cancel = () => finish(false);
  const key = (next: KeyboardEvent) => {
    if (next.key === 'Escape') finish(false);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key, true);
}

export function SessionFrame({ id, title, actions, children }: { id: string; title: string; actions: SessionFrameActions; children?: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  const startMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    const el = root.current;
    /* Solo la cabecera es asa; con la Mano puesta (o Espacio), el arrastre es del lienzo. */
    if (event.button !== 0 || !el || !target.closest('header') || target.closest(CONTROL) || el.closest('[data-hand]')) return;
    let last = { dx: 0, dy: 0 };
    track(
      event,
      actions.zoom(),
      (dx, dy, alt) => {
        /* Alt suelta el imán mientras se mantiene. */
        last = alt ? { dx, dy } : actions.snap(id, dx, dy);
        el.setAttribute('data-dragging', '');
        el.style.transform = `translate(${last.dx}px, ${last.dy}px)`;
      },
      (commit) => {
        el.removeAttribute('data-dragging');
        el.style.transform = '';
        if (commit) actions.move(id, last.dx, last.dy);
      },
    );
  };

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = root.current;
    const box = actions.box(id);
    if (event.button !== 0 || !el || !box) return;
    event.preventDefault();
    event.stopPropagation();
    let size = { width: box.width, height: box.height };
    track(
      event,
      actions.zoom(),
      (dx, dy) => {
        size = resizedSession(box, dx, dy);
        el.setAttribute('data-dragging', '');
        el.style.width = `${size.width}px`;
        el.style.height = `${size.height}px`;
      },
      (commit) => {
        el.removeAttribute('data-dragging');
        el.style.width = '';
        el.style.height = '';
        if (commit) actions.resize(id, size);
      },
    );
  };

  /* Flechas con el nodo enfocado (no dentro de un campo): mueven la sesión; con Mayús, a pasos largos. */
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !(event.target as Element).matches('[data-canvas-node]')) return;
    const step = nudgeOf(event.key, event.shiftKey);
    if (!step) return;
    event.preventDefault();
    actions.move(id, step.dx, step.dy);
  };

  return (
    <div ref={root} className={styles.session} data-canvas-session={id} data-movable="" onPointerDown={startMove} onKeyDown={onKeyDown}>
      {children}
      <div className={styles.resize} data-canvas-ui="" role="separator" aria-label={`Cambiar el tamaño de ${title}`} onPointerDown={startResize} />
    </div>
  );
}
