/// <reference types="vite/client" />
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ComponentProps, FocusEvent, ReactNode, Ref } from 'react';
import { Button } from '../../components/Button/Button';
import { Chip } from '../../components/Chip/Chip';
import { IconButton } from '../../components/IconButton/IconButton';
import { Status } from '../../components/Status/Status';
import { Titi } from '../../components/Titi/Titi';
import { AttentionIndicators, type AttentionTarget } from './AttentionIndicators';
import './canvas.tokens.css';
import styles from './Canvas.module.css';
import { CanvasBackground } from './CanvasBackground';
import { bandFor, clampZ, fitRect, intersects, visibleWorld, type Camera, type Rect } from './engine/camera';
import type { CanvasStore } from './engine/canvasStore';
import { createSpatialIndex } from './engine/spatialIndex';
import { useCamera, usePrefersReducedMotion } from './engine/useCamera';
import { useCanvasInput } from './engine/useCanvasInput';
import { deriveLayout, type CanvasLayout, type LayoutEdge, type LayoutNode } from './layout';
import { PerfOverlay, type PerfStats } from './PerfOverlay';
import { CANVAS_STATUS_KEY, TaskMark, TaskNode } from './TaskNode';
import {
  CANVAS_STATUS_LABEL,
  CANVAS_STATUS_ORDER,
  type CanvasBackgroundVariant,
  type CanvasDetail,
  type CanvasPointerTool,
  type CanvasWorkspace,
} from './types';

/** API imperativa del canvas. */
export interface CanvasHandle {
  /** Vuela a la tarea y la enfoca. `onArrive` corre al llegar (no si otro gesto corta el vuelo). */
  flyToTask(id: string, onArrive?: () => void): void;
  fit(): void;
  /** Acerca (factor > 1) o aleja (factor < 1) desde el centro. */
  zoomBy(factor: number): void;
  /** Lleva el zoom a `z` (1 = 100 %) desde el centro. */
  zoomTo(z: number): void;
  getCamera(): Camera;
  /** Cajas de lo que hay en el plano (tareas y nodos libres), en coordenadas del plano: para el minimapa. */
  getNodes(): readonly (Rect & { id: string })[];
  /** Avisa de la parte del plano que se ve, al suscribirse y en cada fotograma que la cambia. */
  subscribeView(listener: (view: Rect) => void): () => void;
  /** Centra la vista en un punto del plano sin cambiar el zoom. */
  centerAt(x: number, y: number): void;
}

/** Un nodo libre del lienzo (una sesión, una terminal): trae su caja y se pinta él mismo. */
export interface CanvasFreeNode {
  id: string;
  /** Posición en su zona del plano, a la derecha de las tareas. */
  x: number;
  y: number;
  /** La caja no cambia con el zoom: al cruzar de banda nada salta. */
  width: number;
  height: number;
  /** Te necesita: sale en el borde del lienzo cuando queda fuera de vista. */
  attention?: 'blocked' | 'review';
  /** Mantiene su banda aunque cambie el zoom (está dictando, por ejemplo). */
  hold?: boolean;
  render: (detail: CanvasDetail) => ReactNode;
}

export interface CanvasProps extends Omit<ComponentProps<'div'>, 'children'> {
  workspace: CanvasWorkspace;
  /** Nodos libres: sesiones y lo demás que vive en el lienzo sin ser una tarea. */
  nodes?: readonly CanvasFreeNode[];
  /** Cámara inicial; `'fit'` ajusta todo el contenido. Por defecto `'fit'` salvo que haya `defaultZoom`. */
  defaultCamera?: Camera | 'fit' | 'fit-width';
  /** Zoom inicial anclado al origen del plano. */
  defaultZoom?: number;
  /** Muestra las tareas canceladas. */
  showCancelled?: boolean;
  /** Fondo del viewport. */
  background?: CanvasBackgroundVariant;
  /** Muestra el panel de rendimiento. */
  debug?: boolean;
  /** Fuerza movimiento reducido; por defecto sigue a `prefers-reduced-motion`. */
  reducedMotion?: boolean;
  /** Guarda y restaura la cámara por workspace (uno por repo). */
  store?: CanvasStore;
  handleRef?: Ref<CanvasHandle>;
  /** Acciones del lienzo vacío (`Button`): una principal y, como mucho, una secundaria. */
  emptyActions?: ReactNode;
  /** `header` pinta la cabecera propia; `none` la quita cuando la app pone su barra superior encima. */
  chrome?: 'header' | 'none';
  /** Aire que «Ajustar» deja alrededor del contenido, en px de pantalla: lo que tapan las barras que flotan. */
  fitPadding?: number;
  /** Avisa cuando cambia el zoom (1 = 100 %), redondeado al porcentaje entero: para la barra que lo enseñe fuera. */
  onZoomChange?: (zoom: number) => void;
  /**
   * Herramienta del puntero (la elige la barra del lienzo). `hand`: arrastrar mueve el lienzo también sobre
   * los nodos. `comment`: cursor de comentario; el pin lo pone quien monta la mesa. Por defecto `select`.
   */
  tool?: CanvasPointerTool;
}

/** Paso de acercar y alejar: el mismo para botones, teclas y quien controle el lienzo desde fuera. */
export const CANVAS_ZOOM_STEP = 1.2;
const ZOOM_STEP = CANVAS_ZOOM_STEP;
const REGION_RADIUS = 10;
/** Margen de culling, en pantallas por lado. */
const CULL_MARGIN = 1;
const DETAILS: readonly CanvasDetail[] = ['near', 'mid', 'far'];
/** Aire entre las tareas y la zona de nodos libres, y margen del plano. */
const FREE_GAP = 96;
const FREE_MARGIN = 48;
/** Al volar a un nodo libre se llega a la banda cercana: es donde se trabaja con él. */
const FREE_FLY_Z = 1.25;
/** Aire lateral del encuadre a lo ancho. */
const FIT_WIDTH_PAD = 48;
const EDITABLE = 'textarea, input, [contenteditable="true"]';

/**
 * Hueco de un nodo libre. Su banda se congela mientras escribes dentro (o mientras él lo pida): lo que
 * lees o escribes no cambia de forma por rozar un umbral de zoom.
 */
function FreeSlot({ node, band }: { node: CanvasFreeNode & { left: number; top: number }; band: CanvasDetail }) {
  const [editing, setEditing] = useState(false);
  const shown = useRef(band);
  if (!editing && !node.hold) shown.current = band;
  return (
    <div
      className={styles.item}
      style={{ left: node.left, top: node.top, width: node.width, height: node.height }}
      onFocus={(event) => (event.target as Element).matches(EDITABLE) && setEditing(true)}
      onBlur={() => setEditing(false)}
    >
      {node.render(shown.current)}
    </div>
  );
}

/** Nivel de detalle según la escala: far < 0.6 ≤ mid < 1.2 ≤ near. */
export const detailForZoom = (zoom: number): CanvasDetail => bandFor(zoom);

const fullRect = (layout: CanvasLayout) => ({ x: 0, y: 0, width: layout.width, height: layout.height });

/**
 * Canvas de solo lectura: muestra el trabajo (tareas y cards) con layout derivado
 * del estado. Motor: cámara fuera de React escrita en rAF, entrada nativa, culling por
 * índice espacial, atención fuera de pantalla. Ver ENGINE.md.
 *
 * Estado: alpha.
 */
export function Canvas({
  workspace,
  nodes: freeNodes,
  defaultCamera,
  defaultZoom,
  showCancelled = false,
  background = 'dots',
  debug = false,
  reducedMotion,
  store,
  handleRef,
  emptyActions,
  chrome = 'header',
  fitPadding,
  onZoomChange,
  tool = 'select',
  className,
  ...rest
}: CanvasProps) {
  const workspaceId = workspace.id ?? workspace.name;
  const prefersReduced = usePrefersReducedMotion();
  const reduced = reducedMotion ?? prefersReduced;
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const zoomLabelRef = useRef<HTMLSpanElement>(null);
  const statsRef = useRef<PerfStats>({ mounted: 0, total: 0, commits: 0 });
  const perfRefresh = useRef<(() => void) | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const focusedRef = useRef<string | null>(null);
  /* Con qué llegó el último foco. Con el teclado, el nodo enfocado se trae a la vista; un clic dentro de él
     (su menú de modelo, su campo) no mueve la cámara: lo que abriste se quedaría donde estaba el botón. */
  const keyboardRef = useRef(false);
  useEffect(() => {
    const onKey = () => {
      keyboardRef.current = true;
    };
    const onPointer = () => {
      keyboardRef.current = false;
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer, true);
    };
  }, []);
  const baseId = useId().replace(/\W/g, '');
  const markerId = `arrow-${baseId}`;
  const hintId = `hint-${baseId}`;

  const saved = store?.get(workspaceId);
  const startsFit = saved === undefined && (defaultCamera === 'fit' || (defaultCamera === undefined && defaultZoom === undefined));
  const controller = useCamera(
    () => saved?.camera ?? (typeof defaultCamera === 'object' ? defaultCamera : { x: 0, y: 0, z: defaultZoom ?? 1 }),
    reduced,
  );
  const band = useSyncExternalStore(controller.subscribe, controller.band, controller.band);

  /** Layout por banda de detalle (el alto de los nodos depende del detalle). */
  const layoutFor = useMemo(() => {
    const cache = new Map<CanvasDetail, CanvasLayout>();
    return (detail: CanvasDetail) => {
      let found = cache.get(detail);
      if (!found) {
        found = deriveLayout(workspace.tasks, { showCancelled, detail });
        cache.set(detail, found);
      }
      return found;
    };
  }, [workspace.tasks, showCancelled]);
  const taskLayout = layoutFor(band);
  /* Los nodos libres van a la derecha de las tareas. El ancho de las tareas no depende de la banda, así que no se mueven al hacer zoom. */
  const free = useMemo(() => {
    const tasksWidth = layoutFor('near').nodes.length > 0 ? layoutFor('near').width + FREE_GAP : FREE_MARGIN;
    return (freeNodes ?? []).map((node) => ({ ...node, left: tasksWidth + node.x, top: FREE_MARGIN + node.y }));
  }, [freeNodes, layoutFor]);
  const freeById = useMemo(() => new Map(free.map((node) => [node.id, node])), [free]);
  const withFree = useCallback(
    (base: CanvasLayout): CanvasLayout =>
      free.length === 0
        ? base
        : {
            ...base,
            nodes: [...base.nodes, ...free.map((node) => ({ id: node.id, x: node.left, y: node.top, width: node.width, height: node.height }))],
            width: Math.max(base.width, ...free.map((node) => node.left + node.width + FREE_MARGIN)),
            height: Math.max(base.height, ...free.map((node) => node.top + node.height + FREE_MARGIN)),
          },
    [free],
  );
  const layout = useMemo(() => withFree(taskLayout), [withFree, taskLayout]);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const index = useMemo(() => createSpatialIndex(layout.nodes), [layout]);
  const taskById = useMemo(() => new Map(workspace.tasks.map((task) => [task.id, task])), [workspace.tasks]);

  /** Encuadre coherente con la banda: el alto de los nodos depende del zoom resultante. */
  const fitCamera = useCallback(
    (width: number, height: number): Camera => {
      let camera: Camera = { x: 0, y: 0, z: 1 };
      for (const detail of DETAILS) {
        camera = fitRect(fullRect(withFree(layoutFor(detail))), width, height, fitPadding);
        if (bandFor(camera.z) === detail) break;
      }
      return camera;
    },
    [layoutFor, withFree, fitPadding],
  );

  const viewKey = useSyncExternalStore(
    controller.subscribe,
    () => {
      const { width, height } = controller.size();
      if (width === 0 || height === 0) return 'none';
      return index.cellKey(visibleWorld(controller.get(), width, height, CULL_MARGIN));
    },
    () => 'none',
  );

  const visible = useMemo((): { nodes: LayoutNode[]; edges: LayoutEdge[] } => {
    const { width, height } = controller.size();
    if (viewKey === 'none') return { nodes: [], edges: [] };
    const rect = visibleWorld(controller.get(), width, height, CULL_MARGIN);
    const nodes = index.query(rect);
    if (focusId !== null && !nodes.some((node) => node.id === focusId)) {
      const extra = layout.nodes.find((node) => node.id === focusId);
      if (extra) nodes.push(extra);
    }
    const mounted = new Set(nodes.map((node) => node.id));
    const edges = layout.edges.filter(
      (edge) => mounted.has(edge.from) || mounted.has(edge.to) || intersects(edge.bounds, rect),
    );
    return { nodes, edges };
  }, [controller, viewKey, index, layout, focusId]);

  const attention = useMemo<AttentionTarget[]>(
    () =>
      layout.nodes.flatMap((node) => {
        const status = taskById.get(node.id)?.status ?? freeById.get(node.id)?.attention;
        return status === 'blocked' || status === 'review' ? [{ ...node, status }] : [];
      }),
    [layout, taskById, freeById],
  );
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const task of workspace.tasks) {
      if (task.status === 'cancelled' && !showCancelled) continue;
      result.set(task.status, (result.get(task.status) ?? 0) + 1);
    }
    return result;
  }, [workspace.tasks, showCancelled]);

  const needsYou = (counts.get('blocked') ?? 0) + (counts.get('review') ?? 0);

  const fit = useCallback(() => controller.fitWith(fitCamera), [controller, fitCamera]);

  const flyToTask = useCallback(
    (id: string, onArrive?: () => void) => {
      const z = clampZ(Math.max(freeById.has(id) ? FREE_FLY_Z : 1, controller.get().z));
      const target = withFree(layoutFor(bandFor(z, controller.band()))).nodes.find((node) => node.id === id);
      if (!target) return;
      setFocusId(null);
      controller.flyTo(target, {
        z,
        onDone: () => {
          setFocusId(id);
          onArrive?.();
        },
      });
    },
    [controller, layoutFor, withFree, freeById],
  );

  useImperativeHandle(
    handleRef,
    () => ({
      flyToTask,
      fit,
      zoomBy: (factor: number) => controller.zoomBy(factor),
      zoomTo: (z: number) => controller.zoomTo(z),
      getCamera: controller.get,
      getNodes: () => layoutRef.current.nodes,
      subscribeView: (listener) => {
        const emit = () => {
          const { width, height } = controller.size();
          if (width > 0 && height > 0) listener(visibleWorld(controller.get(), width, height));
        };
        emit();
        const off = controller.onFrame(emit);
        /* El primer encuadre llega cuando el viewport ya tiene tamaño. */
        const first = requestAnimationFrame(emit);
        return () => {
          cancelAnimationFrame(first);
          off();
        };
      },
      centerAt: (x, y) => {
        const { width, height } = controller.size();
        const { z } = controller.get();
        controller.stop();
        controller.set({ x: width / 2 - x * z, y: height / 2 - y * z, z });
      },
    }),
    [flyToTask, fit, controller],
  );

  useCanvasInput(viewportRef, controller, { onFit: fit, onNodeActivate: flyToTask, hand: tool === 'hand' });

  /** Encuadre a lo ancho: el contenido llena el ancho y empieza arriba; lo que no cabe queda debajo. */
  const fitWidthCamera = useCallback(
    (width: number): Camera => {
      const content = withFree(layoutFor('near'));
      const z = clampZ(Math.min(1, (width - 2 * FIT_WIDTH_PAD) / Math.max(1, content.width)));
      return { x: (width - content.width * z) / 2, y: (fitPadding ?? FIT_WIDTH_PAD) * 0.4, z };
    },
    [withFree, layoutFor, fitPadding],
  );

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const plane = planeRef.current;
    if (!viewport || !plane) return;
    if (saved === undefined && defaultCamera === 'fit-width') controller.fitWith(fitWidthCamera);
    else if (startsFit) controller.fitWith(fitCamera);
    return controller.attach(viewport, plane);
    // Solo al montar: la cámara inicial no se recalcula al cambiar props.
  }, [controller]);

  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;

  useEffect(() => {
    // Por porcentaje entero: durante una animación de zoom no hay un aviso por fotograma.
    const percent = (z: number) => Math.round(z * 100);
    let last = percent(controller.get().z);
    onZoomChangeRef.current?.(last / 100);
    return controller.onFrame((camera) => {
      if (zoomLabelRef.current) zoomLabelRef.current.textContent = `${Math.round(camera.z * 100)}%`;
      store?.set(workspaceId, { camera });
      if (percent(camera.z) !== last) {
        last = percent(camera.z);
        onZoomChangeRef.current?.(last / 100);
      }
    });
  }, [controller, store, workspaceId]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const update = () =>
      root.style.setProperty('--canvas-pulse-state', reduced || document.hidden ? 'paused' : 'running');
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, [reduced]);

  useEffect(() => {
    if (focusId === null) return;
    store?.set(workspaceId, { selection: focusId });
    const node = viewportRef.current?.querySelector<HTMLElement>(`[data-task-id="${CSS.escape(focusId)}"]`);
    node?.focus({ preventScroll: true });
  }, [focusId, store, workspaceId]);

  /** Si el nodo enfocado se desmonta (cambio de banda o culling), el foco vuelve al viewport. */
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const id = focusedRef.current;
    if (!viewport || id === null) return;
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    const node = viewport.querySelector<HTMLElement>(`[data-task-id="${CSS.escape(id)}"]`);
    (node ?? viewport).focus({ preventScroll: true });
  }, [band, visible]);

  useLayoutEffect(() => {
    statsRef.current.commits += 1;
    statsRef.current.mounted = visible.nodes.length;
    statsRef.current.total = layout.nodes.length;
    perfRefresh.current?.();
  });

  /** Al enfocar con teclado un nodo fuera de vista, la cámara lo trae. Con el puntero no: ya está donde lo ves. */
  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    const id = (event.target as Element).closest('[data-canvas-node]')?.getAttribute('data-task-id') ?? null;
    focusedRef.current = id;
    if (!keyboardRef.current) return;
    const node = layout.nodes.find((n) => n.id === id);
    const { width, height } = controller.size();
    if (!node || width === 0) return;
    const camera = controller.get();
    const left = camera.x + node.x * camera.z;
    const top = camera.y + node.y * camera.z;
    const inView =
      left >= 0 && top >= 0 && left + node.width * camera.z <= width && top + node.height * camera.z <= height;
    if (!inView) controller.flyTo(node, { z: camera.z });
  };

  const initialZoom = Math.round(controller.get().z * 100);

  return (
    <div
      {...rest}
      ref={rootRef}
      role="region"
      aria-label={`Canvas de ${workspace.name}`}
      className={[styles.root, className].filter(Boolean).join(' ')}
    >
      <div className={styles.header} hidden={chrome === 'none'}>
        <span className={styles.name}>{workspace.name}</span>
        <Chip variant="outline" icon="branch">
          {workspace.branch}
        </Chip>
        <ul className={styles.counts} aria-label="Tareas por estado">
          {CANVAS_STATUS_ORDER.filter((status) => counts.has(status)).map((status) => (
            <li key={status} className={styles.count}>
              <Status status={CANVAS_STATUS_KEY[status]} live>
                {counts.get(status)} {CANVAS_STATUS_LABEL[status].toLowerCase()}
              </Status>
            </li>
          ))}
        </ul>
        {needsYou > 0 ? <Chip status="attention">Necesita de ti: {needsYou}</Chip> : null}
        <div className={styles.controls}>
          <IconButton icon="minus" size="sm" aria-label="Alejar" onPress={() => controller.zoomBy(1 / ZOOM_STEP)} />
          <span ref={zoomLabelRef} className={styles.zoom}>
            {initialZoom}%
          </span>
          <IconButton icon="plus" size="sm" aria-label="Acercar" onPress={() => controller.zoomBy(ZOOM_STEP)} />
          <Button variant="ghost" size="sm" onPress={fit}>
            Ajustar
          </Button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className={styles.viewport}
        data-reduced={reduced || undefined}
        data-tool={tool === 'select' ? undefined : tool}
        tabIndex={0}
        role="group"
        aria-label="Plano de trabajo"
        aria-describedby={hintId}
        onFocus={onFocus}
        onScroll={(event) => event.currentTarget.scrollTo(0, 0)}
      >
        <span id={hintId} className={styles.hint}>
          Arrastra o usa la rueda para moverte; Ctrl o ⌘ con la rueda, o las teclas + y −, para el zoom; 0 vuelve al
          100 % y 1 ajusta todo.
        </span>
        <CanvasBackground controller={controller} variant={background} />
        {layout.nodes.length === 0 ? (
          <div className={styles.empty}>
            <Titi size="xl" />
            <div className={styles['empty-copy']}>
              <h2 className={styles['empty-title']}>Nada en marcha en {workspace.name}</h2>
              <p className={styles['empty-text']}>
                Dale un encargo a un agente. Lo que haga aparecerá aquí, ordenado de lista a completada, con lo que
                necesite de ti al frente.
              </p>
            </div>
            {emptyActions != null ? <div className={styles['empty-actions']}>{emptyActions}</div> : null}
          </div>
        ) : null}
        <div ref={planeRef} className={styles.plane} data-detail={band}>
          <svg className={styles.svg} width={layout.width} height={layout.height} aria-hidden="true" focusable="false">
            <defs>
              <marker id={markerId} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                <path d="M0 0L6 3L0 6z" className={styles.arrow} />
              </marker>
            </defs>
            {layout.regions.map((region) => (
              <rect
                key={region.id}
                className={styles.region}
                x={region.x}
                y={region.y}
                width={region.width}
                height={region.height}
                rx={REGION_RADIUS}
              />
            ))}
            {visible.edges.map((edge) => (
              <path key={edge.id} className={styles.edge} d={edge.path} markerEnd={`url(#${markerId})`} />
            ))}
          </svg>
          {layout.columns.map((column) => (
            <div key={column.index} className={styles.column} style={{ left: column.x, top: column.y }}>
              {column.label}
            </div>
          ))}
          {layout.regions.map((region) => (
            <div key={region.id} className={styles.regionlabel} style={{ left: region.x, top: region.y }}>
              <TaskMark status={region.task.status} size={band === 'far' ? 'lg' : 'md'} />
              <span className={styles.regiontitle}>{region.task.title}</span>
              <span className={styles.regionstatus}>{CANVAS_STATUS_LABEL[region.task.status]}</span>
            </div>
          ))}
          {/* Sin `key` de banda: un nodo libre conserva su estado (lo que escribes) al cruzar de banda. */}
          <div>
            {visible.nodes.map((node) => {
              const item = freeById.get(node.id);
              return item ? <FreeSlot key={node.id} node={item} band={band} /> : null;
            })}
          </div>
          <div key={band} className={styles.nodes}>
            {visible.nodes.map((node) => {
              const task = taskById.get(node.id);
              if (!task) return null;
              return (
                <div
                  key={node.id}
                  className={styles.item}
                  style={{ left: node.x, top: node.y, width: node.width, height: node.height }}
                >
                  <TaskNode task={task} detail={band} />
                </div>
              );
            })}
          </div>
        </div>
        <AttentionIndicators controller={controller} targets={attention} onActivate={flyToTask} />
        {debug ? <PerfOverlay controller={controller} stats={statsRef} refresh={perfRefresh} /> : null}
      </div>
    </div>
  );
}
