import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { PopoverPanel } from '../../components/Popover/Popover';
import styles from './SessionRail.module.css';

/** Espera antes de abrir, la misma que `Tooltip`. */
const OPEN_DELAY = 600;
/** Margen para cruzar de una fila a la siguiente sin que la tarjeta parpadee. */
const CLOSE_DELAY = 120;
/** Recién cerrada una tarjeta, la siguiente sale sin espera: se está recorriendo la lista. */
const WARM_FOR = 500;

/** Atributo de las filas con tarjeta; su valor es el id de la fila. */
export const PREVIEW_ATTR = 'data-preview';

const rowOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>(`[${PREVIEW_ATTR}]`) : null;

interface Open {
  row: HTMLElement;
  /** Abrió sin espera al pasar de una fila a otra: sin animación de entrada. */
  swapped: boolean;
}

/**
 * Cuándo sale la tarjeta de detalle de la barra: al dejar el puntero sobre una fila o al llegar a ella con el
 * teclado. Se va al salir de la fila, al pulsar, con Escape o al desplazar. Los manejadores van en el
 * contenedor de las listas; las filas solo llevan `data-preview`.
 */
export function useRailPreview() {
  const [open, setOpen] = useState<Open | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const current = useRef<HTMLElement | null>(null);
  const closedAt = useRef(0);
  /** Fila pulsada: sin tarjeta hasta que el puntero salga de ella. */
  const muted = useRef<HTMLElement | null>(null);

  const show = useCallback((row: HTMLElement, swapped: boolean) => {
    window.clearTimeout(timer.current);
    current.current = row;
    setOpen({ row, swapped });
  }, []);

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    if (current.current) closedAt.current = Date.now();
    current.current = null;
    setOpen(null);
  }, []);

  const after = (ms: number, run: () => void) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(run, ms);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handlers = {
    onPointerOver(event: PointerEvent) {
      if (event.pointerType === 'touch') return;
      const row = rowOf(event.target);
      if (!row || row === muted.current) return;
      if (row === current.current) {
        window.clearTimeout(timer.current);
        return;
      }
      const warm = current.current !== null || Date.now() - closedAt.current < WARM_FOR;
      if (warm) show(row, true);
      else after(OPEN_DELAY, () => show(row, false));
    },
    onPointerOut(event: PointerEvent) {
      const row = rowOf(event.target);
      if (!row || rowOf(event.relatedTarget) === row) return;
      if (row === muted.current) muted.current = null;
      after(CLOSE_DELAY, hide);
    },
    /* En captura: React Aria corta la propagación del pulsado en la fila. */
    onPointerDownCapture(event: PointerEvent) {
      muted.current = rowOf(event.target);
      hide();
    },
    /* Con el teclado sale al momento; con el ratón el foco llega al pulsar y ahí no debe salir. */
    onFocus(event: FocusEvent) {
      const row = rowOf(event.target);
      if (row && event.target === row && row.matches(':focus-visible')) show(row, current.current !== null);
    },
    onBlur(event: FocusEvent) {
      if (!rowOf(event.relatedTarget)) hide();
    },
    onKeyDownCapture(event: KeyboardEvent) {
      if (event.key === 'Escape') hide();
    },
    onScroll: hide,
  };

  return { row: open?.row ?? null, swapped: open?.swapped ?? false, hide, handlers };
}

export interface RailPreviewProps {
  /** Fila a la que acompaña. Sin ella, no se pinta. */
  row: HTMLElement | null;
  swapped?: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * La tarjeta: vidrio flotante que sale del canto de la barra, a la altura de su fila. Solo cuenta lo que la
 * fila calla, sin nada que pulsar; por eso no recibe el puntero ni el foco y se oculta al lector de
 * pantalla, que ya oye todo en el nombre de la fila.
 */
export function RailPreview({ row, swapped = false, onClose, children }: RailPreviewProps) {
  const triggerRef = useMemo(() => ({ current: row }), [row]);
  if (!row) return null;
  return (
    <PopoverPanel
      isOpen
      isNonModal
      triggerRef={triggerRef}
      /* Ancla: el ancho de la barra y el alto de la fila, para que la tarjeta nazca del canto de la barra. */
      getTargetRect={(target) => {
        const rect = target.getBoundingClientRect();
        const bar = target.closest(`.${styles.root}`)?.getBoundingClientRect();
        return bar ? new DOMRect(bar.left, rect.top, bar.width, rect.height) : rect;
      }}
      placement="end top"
      shouldSkipAnimation={swapped}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      className={styles.preview}
    >
      <div className={styles['preview-body']} aria-hidden="true">
        {children}
      </div>
    </PopoverPanel>
  );
}
