import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { PopoverPanel } from '../../components/Popover/Popover';
import styles from './HoverCard.module.css';

/** Espera antes de abrir, la misma que `Tooltip`. */
const OPEN_DELAY = 600;
/** Margen para cruzar de un objetivo al siguiente sin que la tarjeta parpadee. */
const CLOSE_DELAY = 120;
/** Recién cerrada una tarjeta, la siguiente sale sin espera: se está recorriendo la lista o la barra. */
const WARM_FOR = 500;

/** Atributo de lo que tiene tarjeta (una fila); su valor es su id. */
const HOVER_CARD_ATTR = 'data-hovercard';

const targetOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>(`[${HOVER_CARD_ATTR}]`) : null;

interface Open {
  target: HTMLElement;
  /** Abrió sin espera al pasar de un objetivo a otro: sin animación de entrada. */
  swapped: boolean;
}

/**
 * Cuándo sale la tarjeta al pasar: al dejar el puntero sobre un objetivo o al llegar a él con el teclado. Se
 * va al salir, al pulsar, con Escape o al desplazar. Los manejadores van en el contenedor; los objetivos solo
 * llevan `data-hovercard` con su id.
 */
export function useHoverCard() {
  const [open, setOpen] = useState<Open | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const current = useRef<HTMLElement | null>(null);
  const closedAt = useRef(0);
  /** Objetivo pulsado: sin tarjeta hasta que el puntero salga de él. */
  const muted = useRef<HTMLElement | null>(null);

  const show = useCallback((target: HTMLElement, swapped: boolean) => {
    window.clearTimeout(timer.current);
    current.current = target;
    setOpen({ target, swapped });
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
      const target = targetOf(event.target);
      if (!target || target === muted.current) return;
      if (target === current.current) {
        window.clearTimeout(timer.current);
        return;
      }
      const warm = current.current !== null || Date.now() - closedAt.current < WARM_FOR;
      if (warm) show(target, true);
      else after(OPEN_DELAY, () => show(target, false));
    },
    onPointerOut(event: PointerEvent) {
      const target = targetOf(event.target);
      if (!target || targetOf(event.relatedTarget) === target) return;
      if (target === muted.current) muted.current = null;
      after(CLOSE_DELAY, hide);
    },
    /* En captura: React Aria corta la propagación del pulsado en filas y botones. */
    onPointerDownCapture(event: PointerEvent) {
      muted.current = targetOf(event.target);
      hide();
    },
    /* Con el teclado sale al momento; con el ratón el foco llega al pulsar y ahí no debe salir. */
    onFocus(event: FocusEvent) {
      const target = targetOf(event.target);
      if (target && event.target === target && target.matches(':focus-visible')) show(target, current.current !== null);
    },
    onBlur(event: FocusEvent) {
      if (!targetOf(event.relatedTarget)) hide();
    },
    onKeyDownCapture(event: KeyboardEvent) {
      if (event.key === 'Escape') hide();
    },
    onScroll: hide,
  };

  const target = open?.target ?? null;
  return { target, id: target?.getAttribute(HOVER_CARD_ATTR) ?? null, swapped: open?.swapped ?? false, hide, handlers };
}

export interface HoverCardProps {
  /** Objetivo al que acompaña. Sin él, no se pinta. */
  target: HTMLElement | null;
  swapped?: boolean;
  onClose: () => void;
  /**
   * Selector del instrumento del que nace la tarjeta. Sale de su canto derecho, a la altura del objetivo; sin
   * él, sale del propio objetivo.
   */
  edge?: string;
  children: ReactNode;
}

/**
 * La tarjeta: vidrio flotante que cuenta lo que su objetivo calla, sin nada que pulsar. Por eso no recibe el
 * puntero ni el foco y se oculta al lector de pantalla, que ya oye todo en el nombre del objetivo.
 */
export function HoverCard({ target, swapped = false, onClose, edge, children }: HoverCardProps) {
  const triggerRef = useMemo(() => ({ current: target }), [target]);
  if (!target) return null;
  return (
    <PopoverPanel
      isOpen
      isNonModal
      triggerRef={triggerRef}
      /* Ancla: el ancho del instrumento y el alto del objetivo, para que la tarjeta nazca del canto. */
      getTargetRect={(node) => {
        const rect = node.getBoundingClientRect();
        const bar = edge ? node.closest(edge)?.getBoundingClientRect() : undefined;
        return bar ? new DOMRect(bar.left, rect.top, bar.width, rect.height) : rect;
      }}
      placement="end top"
      shouldSkipAnimation={swapped}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      className={styles.root}
    >
      <div className={styles.body} aria-hidden="true">
        {children}
      </div>
    </PopoverPanel>
  );
}

/** Cabecera de la tarjeta: título y, debajo, dónde o qué es. */
export function HoverCardHead({ title, subtitle }: { title: ReactNode; subtitle?: ReactNode }) {
  return (
    <div className={styles.head}>
      <p className={styles.title}>{title}</p>
      {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
    </div>
  );
}
