import { useEffect, useRef, type RefObject } from 'react';
import { ZOOM_STEP } from './camera';
import type { CameraController } from './useCamera';

export interface CanvasInputOptions {
  /** Ajustar a todo el contenido (tecla `1`). */
  onFit: () => void;
  /** Doble clic en un nodo. */
  onNodeActivate: (id: string) => void;
  /** Herramienta Mano: arrastrar mueve el lienzo también sobre los nodos, como con Espacio pulsado. */
  hand?: boolean;
  /**
   * El fondo se pulsó con el botón principal sin la Mano: si devuelve `true`, el gesto es de otro (el marco de
   * selección, un pin) y el lienzo no se mueve.
   */
  onBackgroundDown?: (event: PointerEvent) => boolean;
}

const DRAG_THRESHOLD = 3;
const VELOCITY_WINDOW = 80;
const KEY_PAN = 64;
const WHEEL_ZOOM_K = 0.0015;

const isUi = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[data-canvas-ui], button, a, input, select, textarea') !== null;

/**
 * Entrada del canvas con listeners nativos sobre el viewport: no provoca renders de React.
 * Solo actúa dentro del viewport; nunca escucha teclas globales.
 */
export function useCanvasInput(
  viewportRef: RefObject<HTMLElement | null>,
  controller: CameraController,
  options: CanvasInputOptions,
) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    let spaceHeld = false;
    let drag: {
      id: number;
      startX: number;
      startY: number;
      lastX: number;
      lastY: number;
      active: boolean;
      samples: { t: number; x: number; y: number }[];
    } | null = null;

    const local = (event: { clientX: number; clientY: number }) => {
      const rect = el.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };

    const setHand = (value: boolean) => {
      spaceHeld = value;
      if (value || optionsRef.current.hand) el.setAttribute('data-hand', '');
      else el.removeAttribute('data-hand');
    };
    /* Espacio pulsado o la herramienta Mano. */
    const handOn = () => spaceHeld || optionsRef.current.hand === true;

    const onWheel = (event: WheelEvent) => {
      /* Sobre algo que se desplaza (una conversación, una terminal), la rueda es suya: ni mueve el lienzo ni
         se le escapa al llegar al final. El zoom (Ctrl o ⌘) sigue siendo del lienzo. */
      if (!event.ctrlKey && !event.metaKey && event.target instanceof Element) {
        const scroller = event.target.closest<HTMLElement>('[data-canvas-scroll]');
        if (scroller && scroller.scrollHeight > scroller.clientHeight) {
          const up = event.deltaY < 0;
          const atEdge = up ? scroller.scrollTop <= 0 : scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
          if (atEdge) event.preventDefault();
          return;
        }
      }
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientHeight : 1;
      const dx = event.deltaX * unit;
      const dy = event.deltaY * unit;
      if (event.ctrlKey || event.metaKey) {
        const p = local(event);
        controller.zoomBy(Math.exp(-dy * WHEEL_ZOOM_K), p.x, p.y);
      } else if (event.shiftKey && dx === 0) {
        controller.panBy(-dy, 0);
      } else {
        controller.panBy(-dx, -dy);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      const middle = event.button === 1;
      const primary = event.button === 0;
      if (!middle && !primary) return;
      if (isUi(event.target) && !middle) return;
      const onNode = event.target instanceof Element && event.target.closest('[data-canvas-node]') !== null;
      if (primary && onNode && !handOn()) return;
      if (primary && !handOn() && optionsRef.current.onBackgroundDown?.(event)) {
        event.preventDefault();
        return;
      }
      if (middle || handOn()) event.preventDefault();
      controller.stop();
      drag = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        active: middle || handOn(),
        samples: [{ t: event.timeStamp, x: event.clientX, y: event.clientY }],
      };
      el.setPointerCapture(event.pointerId);
      if (drag.active) {
        el.setAttribute('data-panning', '');
        controller.setGesture(true);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      if (!drag.active) {
        if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD) return;
        drag.active = true;
        el.setAttribute('data-panning', '');
        controller.setGesture(true);
      }
      controller.panBy(event.clientX - drag.lastX, event.clientY - drag.lastY);
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
      drag.samples.push({ t: event.timeStamp, x: event.clientX, y: event.clientY });
      while (drag.samples.length > 2 && event.timeStamp - (drag.samples[0]?.t ?? 0) > VELOCITY_WINDOW) {
        drag.samples.shift();
      }
    };

    const endDrag = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      const ended = drag;
      drag = null;
      if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId);
      el.removeAttribute('data-panning');
      controller.setGesture(false);
      if (!ended.active || event.type === 'pointercancel') return;
      const first = ended.samples[0];
      const lastSample = ended.samples[ended.samples.length - 1];
      if (!first || !lastSample) return;
      const span = event.timeStamp - first.t;
      const idle = event.timeStamp - lastSample.t;
      if (span <= 0 || idle > VELOCITY_WINDOW / 2) return;
      controller.release((lastSample.x - first.x) / span, (lastSample.y - first.y) / span);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === ' ') {
        if (isUi(event.target)) return;
        event.preventDefault();
        if (!event.repeat) setHand(true);
        return;
      }
      if (isUi(event.target)) return;
      switch (event.key) {
        case '+':
        case '=':
          controller.zoomBy(ZOOM_STEP);
          break;
        case '-':
        case '_':
          controller.zoomBy(1 / ZOOM_STEP);
          break;
        case '0':
          controller.zoomTo(1);
          break;
        case '1':
          optionsRef.current.onFit();
          break;
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown':
          if (event.target !== el) return;
          controller.panBy(
            event.key === 'ArrowLeft' ? KEY_PAN : event.key === 'ArrowRight' ? -KEY_PAN : 0,
            event.key === 'ArrowUp' ? KEY_PAN : event.key === 'ArrowDown' ? -KEY_PAN : 0,
          );
          break;
        default:
          return;
      }
      event.preventDefault();
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ') setHand(false);
    };

    const onFocusOut = (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node) || !el.contains(event.relatedTarget)) setHand(false);
    };

    const onDoubleClick = (event: MouseEvent) => {
      /* Doble clic sobre texto que se lee o un control: selecciona o pulsa, no vuela. */
      if (isUi(event.target) || (event.target instanceof Element && event.target.closest('[data-canvas-scroll]'))) return;
      const id = event.target instanceof Element ? event.target.closest('[data-canvas-node]')?.getAttribute('data-task-id') : null;
      if (id) optionsRef.current.onNodeActivate(id);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('keydown', onKeyDown);
    el.addEventListener('keyup', onKeyUp);
    el.addEventListener('focusout', onFocusOut);
    el.addEventListener('dblclick', onDoubleClick);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', endDrag);
      el.removeEventListener('pointercancel', endDrag);
      el.removeEventListener('keydown', onKeyDown);
      el.removeEventListener('keyup', onKeyUp);
      el.removeEventListener('focusout', onFocusOut);
      el.removeEventListener('dblclick', onDoubleClick);
      controller.setGesture(false);
    };
  }, [viewportRef, controller]);

  /* La herramienta Mano deja la mano puesta; Espacio la pone mientras se pulsa. */
  const hand = options.hand === true;
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    if (hand) el.setAttribute('data-hand', '');
    else el.removeAttribute('data-hand');
  }, [viewportRef, hand]);
}
