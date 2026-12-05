import { assignInlineVars, setElementVars } from '@vanilla-extract/dynamic';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
  type RefObject,
} from 'react';
import { StatusDot, type StatusKey } from '../../components/Status/Status';
import { cx } from '../../internal/cx';
import type { CanvasHandle } from '../canvas/Canvas';
import type { Rect } from '../canvas/engine/camera';
import type { SidebarAmbient } from './model';
import { plural } from './format';
import * as css from './Minimap.css';

/** `session`: una sesión de agente o terminal. `object`: lo demás que vive en el lienzo (navegador, nota…). */
export type MinimapKind = 'session' | 'object';

/** Lo que el minimapa sabe de una pieza además de su caja. */
export interface MinimapMeta {
  kind: MinimapKind;
  /** Color del proyecto. Opcional: sin él la pieza va en neutro, que es lo normal en una mesa. */
  tone?: SidebarAmbient;
  /** Estado de la sesión. Solo trabajando, atención y error se pintan: lo demás es calma. */
  status?: StatusKey;
  label: string;
}

export interface MinimapItem extends Rect, MinimapMeta {
  id: string;
}

/** La vista del lienzo, en vivo: avisa en cada fotograma que la cambia y devuelve cómo desuscribirse. */
export type MinimapViewSource = (listener: (view: Rect) => void) => () => void;

export interface MinimapProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onKeyDown' | 'onPointerDown'> {
  items: readonly MinimapItem[];
  /**
   * Parte del plano que se ve, fija (stories, pruebas). Sin ella ni `subscribeView` (el lienzo aún no
   * midió), no se pinta el marco.
   */
  view?: Rect | null;
  /**
   * Vista en vivo. El marco se escribe por DOM en cada fotograma, sin re-renderizar el minimapa ni a quien
   * lo monta (ADR 0010 §7). Gana a `view`.
   */
  subscribeView?: MinimapViewSource;
  /** Centra la vista en un punto del plano: al pulsar en vacío, al arrastrar y con las flechas. */
  onNavigate: (x: number, y: number) => void;
  /** Pulsar una pieza: vuela a ella. Sin él, también centra. */
  onActivate?: (id: string) => void;
  /** Nombre del lienzo para el lector de pantalla («Minimapa de Mesa»). */
  name?: string;
  ref?: Ref<HTMLDivElement>;
}

/** Proporción del minimapa (ancho / alto). La misma que su caja en CSS. */
const ASPECT = 3 / 2;
/** Aire alrededor del contenido, en fracción del lado mayor. */
const PAD = 0.06;
/** Las flechas mueven la vista un octavo del plano. */
const KEY_STEP = 1 / 8;
/** Estados que se ven en el minimapa: los que te dicen algo desde lejos. */
const LOUD: ReadonlySet<StatusKey> = new Set(['working', 'attention', 'error']);

const union = (rects: readonly Rect[]): Rect | null => {
  if (rects.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.width);
    y1 = Math.max(y1, r.y + r.height);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};

/** Marco del minimapa: el contenido y la vista, con aire y la proporción de la caja (así nada se deforma). */
function frameOf(items: readonly Rect[], view: Rect | null): Rect {
  const content = union(view ? [...items, view] : items) ?? { x: 0, y: 0, width: 1, height: 1 };
  const pad = Math.max(content.width, content.height) * PAD;
  let width = content.width + pad * 2;
  let height = content.height + pad * 2;
  if (width / height > ASPECT) height = width / ASPECT;
  else width = height * ASPECT;
  return {
    x: content.x + content.width / 2 - width / 2,
    y: content.y + content.height / 2 - height / 2,
    width,
    height,
  };
}

/** Resumen para el lector de pantalla: qué hay y qué te necesita, por su nombre. */
function summaryOf(items: readonly MinimapItem[]) {
  const sessions = items.filter((item) => item.kind === 'session').length;
  const objects = items.length - sessions;
  const needs = items.filter((item) => item.status === 'attention' || item.status === 'error').map((item) => item.label);
  const working = items.filter((item) => item.status === 'working').length;
  const parts = [`${plural(sessions, 'sesión', 'sesiones')} y ${plural(objects, 'objeto', 'objetos')}`];
  if (needs.length > 0) parts.push(`te necesita${needs.length > 1 ? 'n' : ''}: ${needs.join(', ')}`);
  if (working > 0) parts.push(`${working} trabajando`);
  return parts.join('; ');
}

/**
 * Minimapa del lienzo: todo lo que hay en el plano, en pequeño, con el marco de lo que ves. Las sesiones van
 * llenas y los objetos en contorno, los dos en el color de su proyecto; el estado que importa desde lejos
 * (trabajando, te necesita, falló) es un punto en la esquina. Pulsar en vacío o arrastrar mueve la vista;
 * pulsar una pieza vuela a ella.
 *
 * @status alpha
 */
export function Minimap({ items, view, subscribeView, onNavigate, onActivate, name, className, ref, ...rest }: MinimapProps) {
  const surface = useRef<HTMLDivElement>(null);
  const viewBox = useRef<HTMLSpanElement>(null);
  const dragging = useRef<{ id: number; moved: boolean; item: string | null } | null>(null);
  /* Lo último que se pintó, para el puntero y las flechas: se lee al vuelo, no se renderiza. */
  const latest = useRef<{ view: Rect | null; frame: Rect }>({ view: null, frame: frameOf(items, null) });
  const hintId = useId();

  /* Encuadre y marco por DOM: variables en la superficie y el CSS coloca cada pieza. */
  const paint = useEffectEvent((next: Rect | null) => {
    const frame = frameOf(items, next);
    latest.current = { view: next, frame };
    const el = surface.current;
    if (!el) return;
    setElementVars(el, {
      [css.frameX]: String(frame.x),
      [css.frameY]: String(frame.y),
      [css.frameW]: String(frame.width),
      [css.frameH]: String(frame.height),
      ...(next && {
        [css.viewX]: String(next.x),
        [css.viewY]: String(next.y),
        [css.viewW]: String(next.width),
        [css.viewH]: String(next.height),
      }),
    });
    viewBox.current?.toggleAttribute('data-ready', next !== null);
  });

  /* Antes de pintar: al montar y cada vez que cambian las piezas, con la última vista conocida. */
  useLayoutEffect(() => {
    paint(subscribeView ? latest.current.view : (view ?? null));
  }, [items, view, subscribeView]);

  /* En vivo: un fotograma de pan solo escribe variables, nunca un estado de React. */
  useEffect(() => subscribeView?.((next) => paint(next)), [subscribeView]);

  const toWorld = (event: PointerEvent<HTMLDivElement>) => {
    const box = surface.current!.getBoundingClientRect();
    const { frame } = latest.current;
    return {
      x: frame.x + ((event.clientX - box.left) / box.width) * frame.width,
      y: frame.y + ((event.clientY - box.top) / box.height) * frame.height,
    };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const item = (event.target as Element).closest('[data-minimap-id]')?.getAttribute('data-minimap-id') ?? null;
    dragging.current = { id: event.pointerId, moved: false, item };
    /* En vacío, la vista salta ahí al momento; sobre una pieza espera: puede ser un clic para volar. */
    if (!item || !onActivate) {
      const point = toWorld(event);
      onNavigate(point.x, point.y);
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragging.current;
    if (!drag || drag.id !== event.pointerId) return;
    drag.moved = true;
    const point = toWorld(event);
    onNavigate(point.x, point.y);
  };

  const onPointerUp = () => {
    const drag = dragging.current;
    dragging.current = null;
    if (drag && !drag.moved && drag.item && onActivate) onActivate(drag.item);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    const { view: current, frame } = latest.current;
    if ((dx === 0 && dy === 0) || !current) return;
    event.preventDefault();
    onNavigate(current.x + current.width / 2 + dx * frame.width * KEY_STEP, current.y + current.height / 2 + dy * frame.height * KEY_STEP);
  };

  return (
    <div
      {...rest}
      ref={ref}
      className={cx(css.root, className)}
      role="group"
      aria-roledescription="minimapa"
      aria-label={`${name ? `Minimapa de ${name}` : 'Minimapa'}: ${summaryOf(items)}`}
      aria-describedby={hintId}
      tabIndex={0}
      onKeyDown={onKeyDown}
    >
      <span id={hintId} className={css.hint}>
        Las flechas mueven la vista; pulsa en el mapa para ir a ese punto.
      </span>
      <div
        ref={surface}
        className={css.surface}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (dragging.current = null)}
      >
        {items.map((item) => (
          <span
            key={item.id}
            className={cx(css.item, item.tone && css.itemTone[item.tone])}
            data-kind={item.kind}
            data-minimap-id={item.id}
            style={assignInlineVars({
              [css.itemX]: String(item.x),
              [css.itemY]: String(item.y),
              [css.itemW]: String(item.width),
              [css.itemH]: String(item.height),
            })}
          >
            {item.status && LOUD.has(item.status) && <StatusDot status={item.status} className={css.dot} />}
          </span>
        ))}
        <span ref={viewBox} className={css.view} aria-hidden="true" />
      </div>
    </div>
  );
}

/**
 * Conecta un minimapa con un `Canvas`: lee las cajas del plano y devuelve las props del `Minimap`, con la
 * vista en vivo (`subscribeView`). `meta` dice qué es cada pieza por su id; lo que no está en `meta` no sale.
 *
 * Quien lo usa (la mesa entera) no re-renderiza con la cámara: la vista va por DOM dentro de `Minimap`, y
 * este hook solo pone estado cuando cambia la lista de cajas del lienzo (`getNodes()` devuelve la misma
 * referencia mientras no cambie la distribución).
 */
export function useCanvasMinimap(
  canvas: RefObject<CanvasHandle | null>,
  meta: ReadonlyMap<string, MinimapMeta>,
): Pick<MinimapProps, 'items' | 'subscribeView' | 'onNavigate' | 'onActivate'> {
  const [nodes, setNodes] = useState<readonly (Rect & { id: string })[]>([]);

  /* La vista se reparte por aquí: cada fotograma comprueba (por referencia, sin coste) si las cajas cambiaron. */
  const subscribeView = useCallback<MinimapViewSource>(
    (listener) =>
      canvas.current?.subscribeView((next) => {
        const latest = canvas.current?.getNodes();
        if (latest) setNodes((current) => (current === latest ? current : latest));
        listener(next);
      }) ?? (() => {}),
    [canvas],
  );

  /* Al cambiar lo que hay (una sesión nueva) sin mover la vista. */
  useEffect(() => {
    const latest = canvas.current?.getNodes();
    if (latest) setNodes(latest);
  }, [canvas, meta]);

  const items = useMemo(
    () => nodes.flatMap((node) => {
      const info = meta.get(node.id);
      return info ? [{ ...node, ...info }] : [];
    }),
    [nodes, meta],
  );

  const onNavigate = useCallback((x: number, y: number) => canvas.current?.centerAt(x, y), [canvas]);
  const onActivate = useCallback((id: string) => canvas.current?.flyToTask(id), [canvas]);

  return { items, subscribeView, onNavigate, onActivate };
}
