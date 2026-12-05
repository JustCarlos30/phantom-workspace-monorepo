import { type HTMLAttributes, type ReactNode, type Ref, useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../Button/Button';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { IconButton } from '../IconButton/IconButton';
import styles from './Toast.module.css';

export type ToastTone = 'info' | 'success' | 'warning' | 'danger';
export type ToastState = 'entering' | 'visible' | 'exiting';

export interface ToastAction {
  label: string;
  onPress: () => void;
}

const TONE_ICON: Record<ToastTone, IconName> = {
  info: 'info',
  success: 'success',
  warning: 'warning',
  danger: 'error',
};

export interface ToastProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  /** El tono solo colorea el icono; el aviso sigue siendo vidrio neutro. */
  tone?: ToastTone;
  title: ReactNode;
  /** Texto de apoyo, una o dos líneas. */
  children?: ReactNode;
  /** Una sola acción: deshacer, ver, reintentar. */
  action?: ToastAction;
  /** Si se pasa, el aviso lleva botón de cerrar. */
  onClose?: () => void;
  closeLabel?: string;
  /** Lo fija `ToastRegion` para animar la entrada y la salida. */
  state?: ToastState;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Aviso flotante: icono de color, título, texto y una acción. Presentación sola; la cola la lleva `ToastRegion`.
 *
 * @status alpha
 */
export function Toast({ tone = 'info', title, children, action, onClose, closeLabel = 'Cerrar aviso', state, className, ...rest }: ToastProps) {
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} {...rest} className={cx(styles.root, className)} data-tone={tone} data-state={state}>
      <span className={styles.icon}><Icon name={TONE_ICON[tone]} /></span>
      <div className={styles.body}>
        <div className={styles.title}>{title}</div>
        {children != null && <div className={styles.text}>{children}</div>}
        {action && (
          <div className={styles.action}>
            <Button size="sm" onPress={action.onPress}>{action.label}</Button>
          </div>
        )}
      </div>
      {onClose && <IconButton icon="x" size="sm" aria-label={closeLabel} className={styles.close} onPress={onClose} />}
    </div>
  );
}

/* ---------- Cola ---------- */

export interface ToastOptions {
  tone?: ToastTone;
  title: ReactNode;
  description?: ReactNode;
  action?: ToastAction;
  /** Milisegundos hasta cerrarse solo. `0` lo deja hasta que alguien lo cierre. Por defecto 5000. */
  duration?: number;
}

export interface ToastRecord extends ToastOptions {
  id: string;
  state: ToastState;
}

export interface ToastQueue {
  /** Añade un aviso y devuelve su id. */
  add: (options: ToastOptions) => string;
  /** Inicia la salida de un aviso. */
  dismiss: (id: string) => void;
  /** Lo quita ya, sin animación. Lo llama la región al terminar la salida. */
  remove: (id: string) => void;
  /** Cierra todos. */
  clear: () => void;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ToastRecord[];
}

const DEFAULT_DURATION = 5000;

/** Crea una cola de avisos. `max` es cuántos se ven a la vez: al pasar, sale el más antiguo. */
export function createToastQueue({ max = 4 }: { max?: number } = {}): ToastQueue {
  let records: ToastRecord[] = [];
  let count = 0;
  const listeners = new Set<() => void>();
  const set = (next: ToastRecord[]) => {
    records = next;
    listeners.forEach((listener) => listener());
  };
  const exit = (match: (record: ToastRecord) => boolean) =>
    set(records.map((record) => (match(record) && record.state !== 'exiting' ? { ...record, state: 'exiting' } : record)));

  return {
    add(options) {
      count += 1;
      const id = `aviso-${count}`;
      const live = records.filter((record) => record.state !== 'exiting');
      const overflow = new Set(live.slice(0, Math.max(0, live.length + 1 - max)).map((record) => record.id));
      set([
        ...records.map((record) => (overflow.has(record.id) ? { ...record, state: 'exiting' as const } : record)),
        { ...options, id, state: 'entering' },
      ]);
      return id;
    },
    dismiss: (id) => exit((record) => record.id === id),
    remove: (id) => set(records.filter((record) => record.id !== id)),
    clear: () => exit(() => true),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => records,
  };
}

/** Cola por defecto de la aplicación. */
export const toastQueue = createToastQueue();

/** API imperativa mínima: `toast({ title: 'Rama publicada', tone: 'success' })`. */
export const toast = (options: ToastOptions) => toastQueue.add(options);

/** Lee una cola y devuelve sus avisos y acciones. */
export function useToasts(queue: ToastQueue = toastQueue) {
  const toasts = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  return { toasts, add: queue.add, dismiss: queue.dismiss, clear: queue.clear };
}

/** Margen por si la animación de salida no llega a avisar (pestaña oculta, animación anulada). */
const EXIT_FALLBACK = 600;

function QueuedToast({ record, queue, paused }: { record: ToastRecord; queue: ToastQueue; paused: boolean }) {
  const { id, state, duration = DEFAULT_DURATION, description, action, tone, title } = record;

  useEffect(() => {
    if (state === 'exiting') {
      const timer = setTimeout(() => queue.remove(id), EXIT_FALLBACK);
      return () => clearTimeout(timer);
    }
    if (paused || duration <= 0) return undefined;
    const timer = setTimeout(() => queue.dismiss(id), duration);
    return () => clearTimeout(timer);
  }, [id, state, duration, paused, queue]);

  return (
    <Toast
      tone={tone}
      title={title}
      state={state}
      action={action && { label: action.label, onPress: () => { action.onPress(); queue.dismiss(id); } }}
      onClose={() => queue.dismiss(id)}
      onAnimationEnd={(event) => {
        if (state === 'exiting' && event.target === event.currentTarget) queue.remove(id);
      }}
    >
      {description}
    </Toast>
  );
}

export interface ToastRegionProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Cola que pinta. Por defecto, la de la aplicación. */
  queue?: ToastQueue;
  /** Nombre accesible de la región. */
  label?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Región de avisos: los apila abajo a la derecha, el más nuevo al final. Va una sola vez, en la raíz de la app.
 * El contador se detiene mientras el cursor o el foco están dentro.
 *
 * @status alpha
 */
export function ToastRegion({ queue = toastQueue, label = 'Avisos', className, ...rest }: ToastRegionProps) {
  const { toasts } = useToasts(queue);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = (hovered || focused) && toasts.length > 0;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      {...rest}
      role="region"
      aria-label={label}
      className={cx(styles.region, className)}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      {toasts.map((record) => <QueuedToast key={record.id} record={record} queue={queue} paused={paused} />)}
    </div>,
    document.body,
  );
}
