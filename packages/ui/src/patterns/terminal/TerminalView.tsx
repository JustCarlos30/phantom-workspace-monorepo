import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { useEffect, useImperativeHandle, useRef, useState, type ComponentProps, type ReactNode, type Ref } from 'react';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { cx } from '../../internal/cx';
import { usePrefersReducedMotion } from '../../internal/usePrefersReducedMotion';
import { readTerminalTheme } from './theme';
import * as styles from './TerminalView.css';

export interface TerminalSize {
  cols: number;
  rows: number;
}

/**
 * `connecting`: aún no llegó la pantalla. `running`: el proceso vive y acepta teclas. `exited` y `lost`: queda
 * el historial, sin entrada. `offline`: no hay enlace con quien tiene el proceso; lo visible se conserva.
 */
export type TerminalViewProcess = 'connecting' | 'running' | 'exited' | 'lost' | 'offline';

/** Lo que el dueño de la vista le manda: la salida del proceso llega por aquí, no por props. */
export interface TerminalViewHandle {
  /** Escribe salida del proceso. Resuelve cuando xterm la interpretó. */
  write(data: string): Promise<void>;
  /** Sustituye toda la pantalla por una captura (al conectar o reconectar), con el tamaño con el que se tomó. */
  replace(data: string, size?: TerminalSize): Promise<void>;
  /** Ajusta filas y columnas a la caja y avisa del tamaño por `onResize` aunque no haya cambiado. */
  fit(): void;
  focus(): void;
  size(): TerminalSize;
  /** El texto seleccionado con el ratón. */
  selection(): string;
}

export interface TerminalPlace {
  /** Rama del worktree propio. Sin ella se enseña la carpeta. */
  branch?: string | null;
  cwd?: string | null;
  /** Por qué trabaja ahí (p. ej. «Carpeta sin repositorio Git»). Va en el título del chip. */
  note?: string | null;
}

export interface TerminalNotice {
  text: string;
  tone?: 'neutral' | 'danger';
  /** Botones (`Button size="sm"`) que resuelven lo que dice el texto. */
  actions?: ReactNode;
}

export interface TerminalViewProps extends Omit<ComponentProps<'div'>, 'onInput' | 'onResize' | 'children'> {
  /** Nombre accesible: «Terminal de <título>». */
  label: string;
  process: TerminalViewProcess;
  place?: TerminalPlace;
  /** Tamaño del texto en píxeles CSS. */
  fontSize?: number;
  minFontSize?: number;
  maxFontSize?: number;
  /** Con él, la barra ofrece reducir y ampliar el texto. */
  onFontSizeChange?: (size: number) => void;
  /** Lo tecleado o pegado, ya codificado por xterm. Solo llega con el proceso en marcha. */
  onInput?: (data: string) => void;
  /** Cambió el tamaño en celdas: el dueño redimensiona el proceso. */
  onResize?: (size: TerminalSize) => void;
  /** Con él y el proceso en marcha, la barra ofrece terminarlo. */
  onStop?: () => void;
  notice?: TerminalNotice;
  /** Toma el foco del teclado al pasar a `true` con el proceso en marcha. */
  active?: boolean;
  handleRef?: Ref<TerminalViewHandle>;
}

const SCROLLBACK = 4000;
const FIT_DELAY = 90;
const base = (path: string) => path.replace(/\/+$/, '').split('/').pop() || path;

/**
 * xterm divide la posición del ratón entre el ancho de celda sin saber que un antepasado está escalado (el zoom
 * del lienzo). Mientras el gesto es de esta terminal, la posición se devuelve a píxeles de maquetación.
 */
function correctScaledMouse(host: HTMLElement): () => void {
  let dragging = false;
  const adjust = (event: MouseEvent) => {
    const box = host.getBoundingClientRect();
    const sx = host.offsetWidth ? box.width / host.offsetWidth : 1, sy = host.offsetHeight ? box.height / host.offsetHeight : 1;
    if (Math.abs(sx - 1) < 0.001 && Math.abs(sy - 1) < 0.001) return;
    Object.defineProperty(event, 'clientX', { configurable: true, value: box.left + (event.clientX - box.left) / sx });
    Object.defineProperty(event, 'clientY', { configurable: true, value: box.top + (event.clientY - box.top) / sy });
  };
  const inside = (event: MouseEvent) => {
    if (event.type === 'mousedown') dragging = true;
    adjust(event);
  };
  const outside = (event: MouseEvent) => {
    if (!dragging) return;
    if (!(event.target instanceof Node && host.contains(event.target))) adjust(event);
    if (event.type === 'mouseup') dragging = false;
  };
  const document = host.ownerDocument;
  const own = ['mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel'] as const;
  for (const type of own) host.addEventListener(type, inside, true);
  document.addEventListener('mousemove', outside, true);
  document.addEventListener('mouseup', outside, true);
  return () => {
    for (const type of own) host.removeEventListener(type, inside, true);
    document.removeEventListener('mousemove', outside, true);
    document.removeEventListener('mouseup', outside, true);
  };
}

/**
 * La vista de una terminal: xterm.js sobre el plano hundido, con una barra que dice dónde trabaja (rama o
 * carpeta), su tamaño en celdas y el tamaño del texto. No sabe de procesos: recibe la salida por
 * `handleRef` y entrega lo tecleado y el tamaño por `onInput` y `onResize`.
 *
 * El teclado es suyo: su raíz lleva `data-keys="terminal"` y la mesa no escucha atajos dentro (ADR 0007).
 * Ctrl+Mayús+C copia la selección y Ctrl+Mayús+V pega; Ctrl+C sigue siendo la señal de interrupción.
 *
 * @status alpha
 */
export function TerminalView({
  label,
  process,
  place,
  fontSize = 13,
  minFontSize = 11,
  maxFontSize = 24,
  onFontSizeChange,
  onInput,
  onResize,
  onStop,
  notice,
  active = false,
  handleRef,
  className,
  ...rest
}: TerminalViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const refit = useRef<(force?: boolean) => void>(() => {});
  const reduced = usePrefersReducedMotion();
  const [grid, setGrid] = useState<TerminalSize | null>(null);
  const [reading, setReading] = useState(false);
  const live = useRef({ onInput, onResize, process });
  live.current = { onInput, onResize, process };

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reported = '';
    const family = getComputedStyle(element).getPropertyValue('--ph-font-mono').trim() || 'monospace';
    const terminal = new Terminal({
      fontFamily: family,
      fontSize,
      lineHeight: 1.25,
      cursorBlink: !reduced,
      scrollback: SCROLLBACK,
      allowProposedApi: true,
      theme: readTerminalTheme(element),
    });
    const fitter = new FitAddon();
    terminal.loadAddon(fitter);
    terminal.open(element);
    term.current = terminal;

    const syncReading = () => {
      const buffer = terminal.buffer.active;
      if (!disposed) setReading(buffer.type === 'normal' && buffer.viewportY < buffer.baseY);
    };
    const fit = (force = false) => {
      if (disposed || !element.clientWidth || !element.clientHeight) return;
      try {
        fitter.fit();
      } catch {
        return;
      }
      const size = { cols: terminal.cols, rows: terminal.rows };
      setGrid((current) => (current?.cols === size.cols && current.rows === size.rows ? current : size));
      const key = `${size.cols}x${size.rows}`;
      if (force || key !== reported) {
        reported = key;
        live.current.onResize?.(size);
      }
      syncReading();
    };
    refit.current = (force) => {
      clearTimeout(timer);
      if (force) fit(true);
      else timer = setTimeout(fit, FIT_DELAY);
    };
    fit();
    /* La fuente monoespaciada es una webfont: si llega después, las celdas se miden otra vez. */
    void element.ownerDocument.fonts?.load(`${fontSize}px ${family}`).then(() => {
      if (disposed) return;
      terminal.options.fontFamily = family;
      fit();
    }, () => {});

    const subscriptions = [
      terminal.onData((data) => {
        if (live.current.process === 'running') live.current.onInput?.(data);
      }),
      terminal.onScroll(syncReading),
      terminal.onWriteParsed(syncReading),
      terminal.buffer.onBufferChange(syncReading),
    ];
    /* Ctrl o ⌘ con la rueda es el zoom del lienzo; sin ellas, la rueda es de la terminal y no mueve el lienzo. */
    terminal.attachCustomWheelEventHandler((event) => !(event.ctrlKey || event.metaKey));
    const keepWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) event.stopPropagation();
    };
    element.addEventListener('wheel', keepWheel);
    terminal.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown' || !event.ctrlKey || !event.shiftKey || event.altKey) return true;
      const clipboard = element.ownerDocument.defaultView?.navigator.clipboard;
      if (event.code === 'KeyC' && terminal.hasSelection()) {
        void clipboard?.writeText(terminal.getSelection()).catch(() => {});
        event.preventDefault();
        return false;
      }
      if (event.code === 'KeyV') {
        void clipboard?.readText().then((text) => {
          if (!disposed && text && live.current.process === 'running') terminal.paste(text);
        }, () => {});
        event.preventDefault();
        return false;
      }
      return true;
    });
    const releaseMouse = correctScaledMouse(element);
    const observer = new ResizeObserver(() => refit.current());
    observer.observe(element);
    /* Al cambiar de tema o de variante los tokens valen otra cosa: xterm necesita los colores ya resueltos. */
    const themeObserver = new MutationObserver(() => {
      terminal.options.theme = readTerminalTheme(element);
    });
    themeObserver.observe(element.ownerDocument.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-theme-variant'] });
    const themed = element.closest('[data-theme]');
    if (themed && themed !== element.ownerDocument.documentElement) themeObserver.observe(themed, { attributes: true, attributeFilter: ['data-theme', 'data-theme-variant'] });

    return () => {
      disposed = true;
      clearTimeout(timer);
      refit.current = () => {};
      observer.disconnect();
      themeObserver.disconnect();
      releaseMouse();
      element.removeEventListener('wheel', keepWheel);
      for (const subscription of subscriptions) subscription.dispose();
      terminal.dispose();
      term.current = null;
    };
    // xterm se monta una vez; tamaño de texto, tema y parpadeo se aplican después sin remontar.
  }, []);

  useEffect(() => {
    const terminal = term.current;
    if (!terminal) return;
    terminal.options.fontSize = fontSize;
    terminal.options.cursorBlink = !reduced;
    refit.current();
  }, [fontSize, reduced]);

  useEffect(() => {
    if (active && process === 'running') term.current?.focus();
  }, [active, process]);

  useImperativeHandle(
    handleRef,
    () => ({
      write: (data) => new Promise<void>((resolve) => (term.current ? term.current.write(data, resolve) : resolve())),
      replace: (data, size) =>
        new Promise<void>((resolve) => {
          const terminal = term.current;
          if (!terminal) return resolve();
          /* Una escritura vacía hace de valla: lo que aún estuviera en cola se interpreta antes de borrar. */
          terminal.write('', () => {
            if (term.current !== terminal) return resolve();
            if (size && Number.isInteger(size.cols) && Number.isInteger(size.rows) && size.cols > 1 && size.rows > 0) terminal.resize(size.cols, size.rows);
            terminal.reset();
            terminal.write(data, resolve);
          });
        }),
      fit: () => refit.current(true),
      focus: () => term.current?.focus(),
      size: () => ({ cols: term.current?.cols ?? 80, rows: term.current?.rows ?? 24 }),
      selection: () => term.current?.getSelection() ?? '',
    }),
    [],
  );

  const where = place?.branch || (place?.cwd ? base(place.cwd) : '');
  const whereTitle = [place?.branch ? 'Copia propia de esta terminal (worktree)' : place?.note, place?.cwd].filter(Boolean).join('\n');
  const running = process === 'running';

  return (
    <div {...rest} role="group" aria-label={label} data-keys="terminal" data-process={process} className={cx(styles.root, className)}>
      <div className={styles.bar}>
        <span className={styles.place} title={whereTitle || undefined} data-place={place?.branch ? 'branch' : 'folder'}>
          {where ? <Icon name={place?.branch ? 'branch' : 'folder'} size="sm" /> : null}
          <span className={styles.placetext}>{where}</span>
        </span>
        {grid ? (
          <span className={styles.meta} title="Columnas × filas del proceso">
            {grid.cols} × {grid.rows}
          </span>
        ) : null}
        {onFontSizeChange ? (
          <span className={styles.type} role="group" aria-label="Tamaño del texto de la terminal">
            <IconButton icon="minus" size="sm" aria-label="Reducir el texto" isDisabled={fontSize <= minFontSize} onPress={() => onFontSizeChange(Math.max(minFontSize, fontSize - 1))} />
            <span className={styles.meta} aria-label={`Tamaño del texto: ${fontSize} píxeles`}>
              {fontSize}
            </span>
            <IconButton icon="plus" size="sm" aria-label="Ampliar el texto" isDisabled={fontSize >= maxFontSize} onPress={() => onFontSizeChange(Math.min(maxFontSize, fontSize + 1))} />
          </span>
        ) : null}
        {onStop && running ? <IconButton icon="stop" size="sm" aria-label="Terminar el proceso" onPress={onStop} /> : null}
      </div>
      <div className={styles.well}>
        <div ref={host} className={styles.screen} data-ready={process !== 'connecting'} data-canvas-scroll="" />
        {process === 'connecting' ? (
          <span className={styles.veil} role="status">
            Conectando…
          </span>
        ) : null}
        {reading ? (
          <Button className={styles.end} size="sm" variant="secondary" icon="chevron-down" onPress={() => term.current?.scrollToBottom()}>
            Ir al final
          </Button>
        ) : null}
      </div>
      {notice ? (
        <div className={styles.notice} role="status" data-tone={notice.tone ?? 'neutral'}>
          {notice.tone === 'danger' ? <Icon name="error" size="sm" className={styles.bad} /> : null}
          <p className={styles.noticetext}>{notice.text}</p>
          {notice.actions}
        </div>
      ) : null}
    </div>
  );
}

export interface TerminalClosedProps extends ComponentProps<'div'> {
  /** Qué pasa con el proceso mientras la vista está cerrada. */
  text: string;
  /** La acción que la reabre (`Button size="sm"`). */
  action?: ReactNode;
}

/**
 * El hueco de una terminal con la vista cerrada: no monta xterm ni recibe salida. El proceso sigue donde esté.
 *
 * @status alpha
 */
export function TerminalClosed({ text, action, className, ...rest }: TerminalClosedProps) {
  return (
    <div {...rest} className={cx(styles.closed, className)}>
      <p className={styles.closedtext}>{text}</p>
      {action}
    </div>
  );
}
