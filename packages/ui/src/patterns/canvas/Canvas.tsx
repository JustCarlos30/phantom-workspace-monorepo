/// <reference types="vite/client" />
import {
  memo,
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
import { mergeProps, useFocusRing } from 'react-aria';
import { Button } from '../../components/Button/Button';
import { Chip } from '../../components/Chip/Chip';
import { IconButton } from '../../components/IconButton/IconButton';
import { Status } from '../../components/Status/Status';
import { Titi } from '../../components/Titi/Titi';
import { cx } from '../../internal/cx';
import { usePrefersReducedMotion } from '../../internal/usePrefersReducedMotion';
import { AttentionIndicators, type AttentionTarget } from './AttentionIndicators';
import { occludeLeft as occludeLeftVar } from './AttentionIndicators.css';
import { assignInlineVars } from '@vanilla-extract/dynamic';
import * as styles from './Canvas.css';
import { CanvasBackground } from './CanvasBackground';
import { bandFor, clampZ, fitRect, focusTarget, focusZoom, intersects, visibleWorld, ZOOM_STEP, type Camera, type Rect } from './engine/camera';
import type { CanvasStore } from './engine/canvasStore';
import { createSpatialIndex, cullCell, snapToCells } from './engine/spatialIndex';
import { useCamera } from './engine/useCamera';
import { useCanvasInput } from './engine/useCanvasInput';
import { useSelection, type CanvasHit } from './engine/useSelection';
import { selectionLabel } from './selection';
import {
  COLUMN_HEADER,
  deriveLayout,
  NODE_WIDTH,
  type CanvasLayout,
  type LayoutColumn,
  type LayoutEdge,
  type LayoutNode,
  type LayoutRegion,
} from './layout';
import { isDiscarded } from '../task/model';
import { PerfOverlay, type PerfStats } from './PerfOverlay';
import { CANVAS_STATUS_KEY, TaskMark, TaskNode } from './TaskNode';
import {
  CANVAS_STATUS_LABEL,
  CANVAS_STATUS_ORDER,
  type CanvasAttention,
  type CanvasBackgroundVariant,
  type CanvasDetail,
  type CanvasPointerTool,
  type CanvasTask,
  type CanvasWorkspace,
} from './types';

/** API imperativa del canvas. */
export interface CanvasHandle {
  /** Vuela a la tarea y la enfoca. `onArrive` corre al llegar (no si otro gesto corta el vuelo). */
  flyToTask(id: string, onArrive?: () => void): void;
  fit(): void;
  /** Encuadra estos nodos (tareas o libres) sin bajar de `minZ`: si no caben, empieza por el primero. */
  fitNodes(ids: readonly string[], minZ?: number): void;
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

/**
 * Pinta un nodo libre. `onscreen` es el viewport estricto (sin el margen de culling): fuera de vista el nodo
 * sigue montado, pero puede dejar de pintar lo caro (la terminal). Debe ser estable (`useCallback`): si
 * cambia, se repintan todos los huecos visibles.
 */
export type CanvasRenderNode = (id: string, detail: CanvasDetail, onscreen: boolean) => ReactNode;

/** Un nodo libre del lienzo (una sesión, una terminal): solo datos; lo pinta `renderNode` del Canvas. */
export interface CanvasFreeNode {
  id: string;
  /** Posición en su zona del plano, a la derecha de las tareas; con `nodeCoordinates="plane"`, en el plano. */
  x: number;
  y: number;
  /** La caja no cambia con el zoom: al cruzar de banda nada salta. */
  width: number;
  height: number;
  /** Te necesita: sale en el borde del lienzo cuando queda fuera de vista. */
  attention?: CanvasAttention;
  /** Mantiene su banda aunque cambie el zoom (está dictando, por ejemplo). */
  hold?: boolean;
  /**
   * @deprecated Usa `renderNode` en el Canvas. Un closure por nodo cambia en cada render del padre y
   * obliga a repintar el hueco aunque su caja y su banda no cambien.
   */
  render?: (detail: CanvasDetail, onscreen: boolean) => ReactNode;
}

export interface CanvasProps extends Omit<ComponentProps<'div'>, 'children'> {
  workspace: CanvasWorkspace;
  /** Nodos libres: sesiones y lo demás que vive en el lienzo sin ser una tarea. */
  nodes?: readonly CanvasFreeNode[];
  /** Pinta los nodos libres por id. Estable entre renders (`useCallback`). */
  renderNode?: CanvasRenderNode;
  /**
   * De dónde se miden `x` e `y` de los nodos libres. `zone` (por defecto): desde su zona, a la derecha de las
   * tareas. `plane`: son coordenadas del plano tal cual (admite negativas) y las tareas se apartan a la
   * izquierda de todos los nodos, con su cabecera a la altura del origen. Con `plane`, la cámara del lienzo
   * y las cajas de quien guarda los nodos comparten sistema.
   */
  nodeCoordinates?: 'zone' | 'plane';
  onTaskOpen?: (id: string) => void;
  /** Cámara inicial; `'fit'` ajusta todo el contenido. Por defecto `'fit'` salvo que haya `defaultZoom`. */
  defaultCamera?: Camera | 'fit' | 'fit-width' | CanvasFocus;
  /** Zoom inicial anclado al origen del plano. */
  defaultZoom?: number;
  /** Muestra las tareas descartadas (canceladas, caducadas o sustituidas). */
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
  /**
   * Píxeles que tapa un instrumento por la izquierda (p. ej. una barra lateral flotante sobre el lienzo). El
   * lienzo sigue debajo de toda la ventana, pero encuadrar, «Ajustar» y los indicadores del borde lo evitan.
   */
  occludeLeft?: number;
  /**
   * Píxeles que tapan por arriba y por abajo los instrumentos que flotan (la barra superior, el centro de
   * mandos). Volar a un nodo lo deja en la parte libre: un nodo libre que no cabe en ese alto baja de escala
   * hasta caber, sin salir de la banda cercana; si ni así cabe, su borde inferior queda sobre la franja de
   * abajo y lo que sobra sale por arriba. De `occludeBottom` solo cuenta hasta el 40 % del alto.
   */
  occludeTop?: number;
  occludeBottom?: number;
  /** Avisa cuando cambia el zoom (1 = 100 %), redondeado al porcentaje entero: para la barra que lo enseñe fuera. */
  onZoomChange?: (zoom: number) => void;
  /**
   * Herramienta del puntero (la elige la barra del lienzo). `hand`: arrastrar mueve el lienzo también sobre
   * los nodos. `comment`: cursor de comentario; el pin lo pone quien monta la mesa. Por defecto `select`.
   */
  tool?: CanvasPointerTool;
  /**
   * Nodos libres seleccionados. Controlada: sin ella, el lienzo lleva la suya. Mayús + clic suma o quita un
   * nodo y Mayús + arrastrar el fondo dibuja el marco; un clic sin Mayús deja solo ese nodo y uno en el fondo
   * la vacía. El anillo se pinta con dos o más: uno solo lo marca quien pinta el nodo.
   */
  selection?: readonly string[];
  onSelectionChange?: (ids: string[]) => void;
  /**
   * Con dos o más seleccionados: se soltó el conjunto tras arrastrarlo por la cabecera de uno (con imán a los
   * vecinos; Alt lo suelta) o se pulsó una flecha (8 px; 48 con Mayús). `dx` y `dy` van en unidades del plano.
   * Sin él, la selección no se mueve en bloque.
   */
  onNodesMove?: (ids: readonly string[], dx: number, dy: number) => void;
  /** Suprimir con dos o más seleccionados. Quien monta la mesa confirma y decide qué es cerrar y qué borrar. */
  onNodesRemove?: (ids: readonly string[]) => void;
  /** Lo que se mueve con la selección además de ella: lo que encierra un grupo seleccionado. */
  expandSelection?: (ids: readonly string[]) => readonly string[];
  /** Herramienta Comentario: se pulsó en un punto del fondo o de un nodo. */
  onPoint?: (hit: CanvasHit) => void;
  /** Clic derecho sobre un nodo o el fondo (no dentro de un campo de texto ni de una página). */
  onMenu?: (hit: CanvasHit) => void;
}

/** Paso de acercar y alejar (vive en `engine/camera`): el mismo para botones, teclas y quien controle el lienzo. */
export const CANVAS_ZOOM_STEP = ZOOM_STEP;
const REGION_RADIUS = 10;
/** Margen de culling, en pantallas por lado. */
const CULL_MARGIN = 1;
const DETAILS: readonly CanvasDetail[] = ['near', 'mid', 'far'];
/** Aire entre las tareas y la zona de nodos libres, y margen del plano. */
const FREE_GAP = 96;
const FREE_MARGIN = 48;
/**
 * Al volar a un nodo libre se llega a la banda cercana, que es donde se trabaja con él, a esta escala; menos
 * si a esta no cabe en el alto libre (`focusZoom`), sin salir de la banda.
 */
const FREE_FLY_Z = 1.25;
/** Aire lateral del encuadre a lo ancho. */
const FIT_WIDTH_PAD = 48;
/** Zoom mínimo al encuadrar nodos concretos: por debajo, el texto de mid ya no se lee. */
const FOCUS_MIN_Z = 0.6;

/** Encuadre inicial sobre unos nodos (p. ej. lo que te necesita), a un zoom que se lea. */
export interface CanvasFocus {
  nodes: readonly string[];
  /** Zoom mínimo; por defecto 0,6 (el umbral de mid). */
  minZ?: number;
}
const EDITABLE = 'textarea, input, [contenteditable="true"]';

type PlacedFree = CanvasFreeNode & { left: number; top: number };

interface FreeSlotProps {
  node: PlacedFree;
  band: CanvasDetail;
  onscreen: boolean;
  renderNode?: CanvasRenderNode;
  /** Forma parte de una selección de varios: lleva el anillo. */
  picked: boolean;
}

/**
 * Hueco de un nodo libre. Su banda se congela mientras escribes dentro (o mientras él lo pida): lo que
 * lees o escribes no cambia de forma por rozar un umbral de zoom.
 */
function FreeSlotView({ node, band, onscreen, renderNode, picked }: FreeSlotProps) {
  const [editing, setEditing] = useState(false);
  const shown = useRef(band);
  if (!editing && !node.hold) shown.current = band;
  return (
    <div
      className={styles.item}
      data-canvas-slot={node.id}
      data-picked={picked || undefined}
      style={{ left: node.left, top: node.top, width: node.width, height: node.height }}
      onFocus={(event) => (event.target as Element).matches(EDITABLE) && setEditing(true)}
      onBlur={() => setEditing(false)}
    >
      {renderNode ? renderNode(node.id, shown.current, onscreen) : node.render?.(shown.current, onscreen)}
    </div>
  );
}

/* Solo se repinta si cambia su caja, su banda, si entra o sale de la vista o cambia quien lo pinta. */
const FreeSlot = memo(
  FreeSlotView,
  (a, b) =>
    a.band === b.band &&
    a.picked === b.picked &&
    a.onscreen === b.onscreen &&
    a.renderNode === b.renderNode &&
    a.node.render === b.node.render &&
    a.node.hold === b.node.hold &&
    a.node.left === b.node.left &&
    a.node.top === b.node.top &&
    a.node.width === b.node.width &&
    a.node.height === b.node.height,
);

/** Hueco de una tarea: la caja sale del layout de la banda; `TaskNode` también es `memo`. */
const TaskSlot = memo(function TaskSlot({ node, task, band, onOpen }: { node: LayoutNode; task: CanvasTask; band: CanvasDetail; onOpen?: (id: string) => void }) {
  return (
    <div className={styles.item} style={{ left: node.x, top: node.y, width: node.width, height: node.height }}>
      <TaskNode task={task} detail={band} onOpen={onOpen ? () => onOpen(task.id) : undefined} />
    </div>
  );
});

/** Lo montado: nodos, aristas, regiones y títulos de columna que tocan el área visible. */
interface Visible {
  rect: Rect | null;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  regions: LayoutRegion[];
  columns: LayoutColumn[];
}

const NOTHING: Visible = { rect: null, nodes: [], edges: [], regions: [], columns: [] };

/** `document.hidden` como valor de React: solo hace commit al ocultarse o mostrarse la ventana. */
function subscribeVisibility(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}
const isHidden = () => document.hidden;

const fullRect = (layout: CanvasLayout) => ({ x: layout.x, y: layout.y, width: layout.width, height: layout.height });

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
  renderNode,
  nodeCoordinates = 'zone',
  onTaskOpen,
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
  occludeLeft = 0,
  occludeTop = 0,
  occludeBottom = 0,
  onZoomChange,
  tool = 'select',
  selection: selectionProp,
  onSelectionChange,
  onNodesMove,
  onNodesRemove,
  expandSelection,
  onPoint,
  onMenu,
  className,
  ...rest
}: CanvasProps) {
  const workspaceId = workspace.id ?? workspace.name;
  const prefersReduced = usePrefersReducedMotion();
  const reduced = reducedMotion ?? prefersReduced;
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const marqueeRef = useRef<HTMLDivElement>(null);
  const [ownSelection, setOwnSelection] = useState<readonly string[]>([]);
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
    () => saved?.camera ?? (typeof defaultCamera === 'object' && !('nodes' in defaultCamera) ? defaultCamera : { x: 0, y: 0, z: defaultZoom ?? 1 }),
    reduced,
  );
  const band = useSyncExternalStore(controller.subscribe, controller.band, controller.band);

  const plane = nodeCoordinates === 'plane';
  /* El ancho de las tareas no depende de la banda: ni la zona de nodos libres ni (con `plane`) las tareas se mueven al hacer zoom. */
  const tasksWidth = useMemo(() => deriveLayout(workspace.tasks, { showCancelled, detail: 'near' }).width, [workspace.tasks, showCancelled]);
  /* Con `plane`, las tareas quedan a la izquierda de todos los nodos libres: solo importa el más a la izquierda. */
  const freeLeft = useMemo(() => (plane ? Math.min(0, ...(freeNodes ?? []).map((node) => node.x)) : 0), [plane, freeNodes]);
  /** Layout por banda de detalle (el alto de los nodos depende del detalle). */
  const layoutFor = useMemo(() => {
    const cache = new Map<CanvasDetail, CanvasLayout>();
    const origin = plane ? { x: freeLeft - FREE_GAP - tasksWidth, y: -FREE_MARGIN } : undefined;
    return (detail: CanvasDetail) => {
      let found = cache.get(detail);
      if (!found) {
        found = deriveLayout(workspace.tasks, { showCancelled, detail, origin });
        cache.set(detail, found);
      }
      return found;
    };
  }, [workspace.tasks, showCancelled, plane, freeLeft, tasksWidth]);
  const taskLayout = layoutFor(band);
  /* Los nodos libres van a la derecha de las tareas (`zone`) o donde digan sus coordenadas (`plane`). */
  const free = useMemo(() => {
    const left = plane ? 0 : tasksWidth > 0 ? tasksWidth + FREE_GAP : FREE_MARGIN;
    const top = plane ? 0 : FREE_MARGIN;
    return (freeNodes ?? []).map((node) => ({ ...node, left: left + node.x, top: top + node.y }));
  }, [freeNodes, plane, tasksWidth]);
  const freeById = useMemo(() => new Map(free.map((node) => [node.id, node])), [free]);
  const withFree = useCallback(
    (base: CanvasLayout): CanvasLayout => {
      if (free.length === 0) return base;
      /* El área de todo: la de las tareas (si hay) unida a las cajas de los nodos libres con su margen. */
      const boxes = base.nodes.length > 0 || !plane ? [{ x: base.x, y: base.y, right: base.x + base.width, bottom: base.y + base.height }] : [];
      for (const node of free) boxes.push({ x: node.left - FREE_MARGIN, y: node.top - FREE_MARGIN, right: node.left + node.width + FREE_MARGIN, bottom: node.top + node.height + FREE_MARGIN });
      const x = Math.min(...boxes.map((box) => box.x));
      const y = Math.min(...boxes.map((box) => box.y));
      return {
        ...base,
        nodes: [...base.nodes, ...free.map((node) => ({ id: node.id, x: node.left, y: node.top, width: node.width, height: node.height }))],
        x,
        y,
        width: Math.max(...boxes.map((box) => box.right)) - x,
        height: Math.max(...boxes.map((box) => box.bottom)) - y,
      };
    },
    [free, plane],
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
        camera = fitRect(fullRect(withFree(layoutFor(detail))), width - occludeLeft, height, fitPadding);
        if (bandFor(camera.z) === detail) break;
      }
      return { ...camera, x: camera.x + occludeLeft };
    },
    [layoutFor, withFree, fitPadding, occludeLeft],
  );

  /* Área montada: lo visible más una pantalla por lado, ampliado al borde de celdas que crecen al alejar.
     La clave ES el rectángulo: misma clave, mismo conjunto montado, sin commit. */
  const viewKey = useSyncExternalStore(
    controller.subscribe,
    () => {
      const { width, height } = controller.size();
      if (width === 0 || height === 0) return 'none';
      const camera = controller.get();
      const rect = snapToCells(visibleWorld(camera, width, height, CULL_MARGIN), cullCell(camera.z));
      return `${rect.x},${rect.y},${rect.width},${rect.height}`;
    },
    () => 'none',
  );

  const visible = useMemo((): Visible => {
    if (viewKey === 'none') return NOTHING;
    const [x = 0, y = 0, width = 0, height = 0] = viewKey.split(',').map(Number);
    const rect = { x, y, width, height };
    const nodes = index.query(rect);
    if (focusId !== null && !nodes.some((node) => node.id === focusId)) {
      const extra = layout.nodes.find((node) => node.id === focusId);
      if (extra) nodes.push(extra);
    }
    const mounted = new Set(nodes.map((node) => node.id));
    const edges = layout.edges.filter(
      (edge) => mounted.has(edge.from) || mounted.has(edge.to) || intersects(edge.bounds, rect),
    );
    const regions = layout.regions.filter((region) => intersects(region, rect));
    const columns = layout.columns.filter((column) =>
      intersects({ x: column.x, y: column.y, width: NODE_WIDTH, height: COLUMN_HEADER }, rect),
    );
    return { rect, nodes, edges, regions, columns };
  }, [viewKey, index, layout, focusId]);

  /* Nodos libres en el viewport estricto (sin margen). Son pocos: se recorren en cada fotograma y solo hay
     commit cuando uno entra o sale de la vista. */
  const onscreenKey = useSyncExternalStore(
    controller.subscribe,
    () => {
      const { width, height } = controller.size();
      if (width === 0 || height === 0 || free.length === 0) return '';
      const rect = visibleWorld(controller.get(), width, height);
      let key = '';
      for (const node of free) {
        if (intersects({ x: node.left, y: node.top, width: node.width, height: node.height }, rect)) key += `${node.id}\n`;
      }
      return key;
    },
    () => '',
  );
  const onscreen = useMemo(() => new Set(onscreenKey.split('\n')), [onscreenKey]);

  /* El SVG mide solo la parte del plano que se ve (no el plano entero): menos superficie que rasterizar. */
  const svgBox = useMemo(() => {
    const rect = visible.rect;
    if (!rect) return { x: 0, y: 0, width: 0, height: 0 };
    const x = Math.max(layout.x, rect.x);
    const y = Math.max(layout.y, rect.y);
    return {
      x,
      y,
      width: Math.max(0, Math.min(layout.x + layout.width, rect.x + rect.width) - x),
      height: Math.max(0, Math.min(layout.y + layout.height, rect.y + rect.height) - y),
    };
  }, [visible.rect, layout.x, layout.y, layout.width, layout.height]);

  const attention = useMemo<AttentionTarget[]>(
    () =>
      layout.nodes.flatMap((node) => {
        const task = taskById.get(node.id);
        const status: CanvasAttention | undefined = task ? (task.status === 'blocked' || task.controller === 'gone' || task.controller === 'reused' ? 'blocked' : undefined) : freeById.get(node.id)?.attention;
        return status ? [{ ...node, status }] : [];
      }),
    [layout, taskById, freeById],
  );
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const task of workspace.tasks) {
      if (isDiscarded(task.status) && !showCancelled) continue;
      result.set(task.status, (result.get(task.status) ?? 0) + 1);
    }
    return result;
  }, [workspace.tasks, showCancelled]);

  const needsYou = counts.get('blocked') ?? 0;

  const fit = useCallback(() => controller.fitWith(fitCamera), [controller, fitCamera]);
  /*
   * Anillo del plano con la modalidad de React Aria, no con :focus-visible: Chromium lo enciende con
   * cualquier tecla tras un clic, también con Super (Windows) o Ctrl solas. React Aria ignora los modificadores.
   */
  const { focusProps: planeFocusProps, isFocusVisible: planeFocusVisible } = useFocusRing();

  /**
   * Encuadra unos nodos. Si caben a `minZ` o más, quedan centrados; si no, la vista arranca en la esquina
   * del primero a `minZ` (lo que te necesita va primero) y el resto queda a mano.
   */
  const focusCamera = useCallback(
    (ids: readonly string[], minZ = FOCUS_MIN_Z) =>
      (width: number, height: number): Camera => {
        const nodes = withFree(layoutFor('near')).nodes.filter((node) => ids.includes(node.id));
        if (nodes.length === 0) return fitCamera(width, height);
        const x = Math.min(...nodes.map((n) => n.x));
        const y = Math.min(...nodes.map((n) => n.y));
        const rect = { x, y, width: Math.max(...nodes.map((n) => n.x + n.width)) - x, height: Math.max(...nodes.map((n) => n.y + n.height)) - y };
        const fitted = fitRect(rect, width - occludeLeft, height, fitPadding);
        if (fitted.z >= minZ) return { ...fitted, x: fitted.x + occludeLeft };
        const z = clampZ(minZ);
        const pad = fitPadding ?? FIT_WIDTH_PAD;
        return { x: occludeLeft + pad - rect.x * z, y: pad - rect.y * z, z };
      },
    [withFree, layoutFor, fitCamera, fitPadding, occludeLeft],
  );

  /* Lo que tapan los instrumentos, leído al volar: cambiarlo no mueve la cámara ni rehace `flyToTask`. */
  const occlusion = useRef({ left: occludeLeft, top: occludeTop, bottom: occludeBottom });
  occlusion.current = { left: occludeLeft, top: occludeTop, bottom: occludeBottom };

  const flyToTask = useCallback(
    (id: string, onArrive?: () => void) => {
      const free = freeById.has(id);
      const wanted = clampZ(Math.max(free ? FREE_FLY_Z : 1, controller.get().z));
      const target = withFree(layoutFor(bandFor(wanted, controller.band()))).nodes.find((node) => node.id === id);
      if (!target) return;
      setFocusId(null);
      const { width, height } = controller.size();
      /* Un nodo libre tiene caja fija: si a la escala pedida no cabe en lo que dejan libre los instrumentos, se baja. */
      const z = free && height > 0 ? focusZoom(target.height, wanted, height, occlusion.current) : wanted;
      controller.flyTo(width > 0 ? focusTarget(target, z, width, height, occlusion.current) : target, {
        z,
        band: free ? 'near' : undefined,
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
      fitNodes: (ids, minZ) => controller.fitWith(focusCamera(ids, minZ)),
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
    [flyToTask, fit, controller, focusCamera],
  );

  /* Selección: solo de nodos libres que siguen en el plano. */
  const selection = useMemo(() => (selectionProp ?? ownSelection).filter((id) => freeById.has(id)), [selectionProp, ownSelection, freeById]);
  const picked = useMemo(() => new Set(selection.length > 1 ? selection : []), [selection]);
  const freeRef = useRef(free);
  freeRef.current = free;
  const zoneRef = useRef({ x: 0, y: 0 });
  zoneRef.current = plane ? { x: 0, y: 0 } : { x: tasksWidth > 0 ? tasksWidth + FREE_GAP : FREE_MARGIN, y: FREE_MARGIN };
  const selectionInput = useSelection(viewportRef, marqueeRef, controller, {
    tool,
    selection,
    nodes: () => freeRef.current.map((node) => ({ id: node.id, x: node.left, y: node.top, width: node.width, height: node.height })),
    origin: () => zoneRef.current,
    onChange: (ids) => {
      setOwnSelection(ids);
      onSelectionChange?.(ids);
    },
    onMove: onNodesMove,
    onRemove: onNodesRemove,
    expand: expandSelection,
    onPoint,
    onMenu,
  });

  useCanvasInput(viewportRef, controller, { onFit: fit, onNodeActivate: flyToTask, hand: tool === 'hand', onBackgroundDown: selectionInput.onBackgroundDown });

  /** Encuadre a lo ancho: el contenido llena el ancho y empieza arriba; lo que no cabe queda debajo. */
  const fitWidthCamera = useCallback(
    (width: number): Camera => {
      const content = withFree(layoutFor('near'));
      const free = width - occludeLeft;
      const z = clampZ(Math.min(1, (free - 2 * FIT_WIDTH_PAD) / Math.max(1, content.width)));
      return { x: occludeLeft + (free - content.width * z) / 2 - content.x * z, y: (fitPadding ?? FIT_WIDTH_PAD) * 0.4 - content.y * z, z };
    },
    [withFree, layoutFor, fitPadding, occludeLeft],
  );


  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const plane = planeRef.current;
    if (!viewport || !plane) return;
    if (saved === undefined && typeof defaultCamera === 'object' && 'nodes' in defaultCamera) controller.fitWith(focusCamera(defaultCamera.nodes, defaultCamera.minZ));
    else if (saved === undefined && defaultCamera === 'fit-width') controller.fitWith(fitWidthCamera);
    else if (startsFit) controller.fitWith(fitCamera);
    return controller.attach(viewport, plane);
    // Solo al montar: la cámara inicial no se recalcula al cambiar props.
  }, [controller]);

  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;

  useEffect(() => {
    // Por porcentaje entero: durante una animación de zoom no hay un aviso (ni una escritura) por fotograma.
    const percent = (z: number) => Math.round(z * 100);
    let last = percent(controller.get().z);
    onZoomChangeRef.current?.(last / 100);
    return controller.onFrame((camera) => {
      if (percent(camera.z) === last) return;
      last = percent(camera.z);
      if (zoomLabelRef.current) zoomLabelRef.current.textContent = `${last}%`;
      onZoomChangeRef.current?.(last / 100);
    });
  }, [controller]);

  /* La cámara se guarda al asentarse (fin de gesto o de animación) y al desmontar, no en cada fotograma. */
  useEffect(() => {
    if (!store) return;
    const save = () => store.set(workspaceId, { camera: controller.get() });
    const off = controller.onSettle(save);
    return () => {
      off();
      save();
    };
  }, [controller, store, workspaceId]);

  /* Pausa: con movimiento reducido o la ventana oculta, el eje `data-motion="paused"` detiene toda animación
     infinita del subárbol (puntos, spinners, cursor) sin tocar el interior de los componentes (STANDARDS §3). */
  const hidden = useSyncExternalStore(subscribeVisibility, isHidden, () => false);
  const paused = reduced || hidden;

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
      data-motion={paused ? 'paused' : undefined}
      className={cx(styles.root, className)}
      style={occludeLeft ? { ...rest.style, ...assignInlineVars({ [occludeLeftVar]: `${occludeLeft}px` }) } : rest.style}
    >
      <div className={styles.header} hidden={chrome === 'none'}>
        <span className={styles.name}>{workspace.name}</span>
        {workspace.branch ? (
          <Chip variant="outline" icon="branch">
            {workspace.branch}
          </Chip>
        ) : null}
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
        data-focus-visible={planeFocusVisible || undefined}
        {...mergeProps(planeFocusProps, { onFocus })}
        onScroll={(event) => event.currentTarget.scrollTo(0, 0)}
      >
        <span id={hintId} className={styles.hint}>
          Arrastra o usa la rueda para moverte; Ctrl o ⌘ con la rueda, o las teclas + y −, para el zoom; 0 vuelve al
          100 % y 1 ajusta todo. Mayús con clic suma un nodo a la selección y Mayús arrastrando el fondo dibuja un
          marco; con varios seleccionados, las flechas los mueven y Suprimir pide cerrarlos.
        </span>
        <span role="status" className={styles.hint}>
          {selection.length > 1 ? selectionLabel(selection.length) : ''}
        </span>
        <CanvasBackground controller={controller} variant={background} />
        {layout.nodes.length === 0 ? (
          <div className={styles.empty}>
            <Titi size="xl" />
            <div className={styles.emptyCopy}>
              <h2 className={styles.emptyTitle}>Nada en marcha en {workspace.name}</h2>
              <p className={styles.emptyText}>
                Dale un encargo a un agente. Lo que haga aparecerá aquí, ordenado de lista a completada, con lo que
                necesite de ti al frente.
              </p>
            </div>
            {emptyActions != null ? <div className={styles.emptyActions}>{emptyActions}</div> : null}
          </div>
        ) : null}
        <div ref={planeRef} className={styles.plane} data-detail={band}>
          <svg
            className={styles.svg}
            style={{ left: svgBox.x, top: svgBox.y }}
            width={svgBox.width}
            height={svgBox.height}
            viewBox={`${svgBox.x} ${svgBox.y} ${Math.max(1, svgBox.width)} ${Math.max(1, svgBox.height)}`}
            aria-hidden="true"
            focusable="false"
          >
            <defs>
              <marker id={markerId} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                <path d="M0 0L6 3L0 6z" className={styles.arrow} />
              </marker>
            </defs>
            {visible.regions.map((region) => (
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
          {visible.columns.map((column) => (
            <div key={column.index} className={styles.column} style={{ left: column.x, top: column.y }}>
              {column.label}
            </div>
          ))}
          {visible.regions.map((region) => (
            <div key={region.id} className={styles.regionlabel} style={{ left: region.x, top: region.y }}>
              <TaskMark status={region.task.status} size={band === 'far' ? 'lg' : 'md'} />
              <span className={styles.regiontitle}>{region.task.goal}</span>
              <span className={styles.regionstatus}>{CANVAS_STATUS_LABEL[region.task.status]}</span>
            </div>
          ))}
          {/* Nodos libres: fuera del fundido de banda, conservan su estado (lo que escribes) al cruzar de banda. */}
          <div>
            {visible.nodes.map((node) => {
              const item = freeById.get(node.id);
              return item ? (
                <FreeSlot key={node.id} node={item} band={band} onscreen={onscreen.has(node.id)} renderNode={renderNode} picked={picked.has(node.id)} />
              ) : null;
            })}
          </div>
          {/* Tareas: sin `key` de banda, nada se remonta al cruzarla. El fundido lo hace el contenedor (Canvas.css). */}
          <div className={styles.nodes}>
            {visible.nodes.map((node) => {
              const task = taskById.get(node.id);
              return task ? <TaskSlot key={node.id} node={node} task={task} band={band} onOpen={onTaskOpen} /> : null;
            })}
          </div>
        </div>
        <div ref={marqueeRef} className={styles.marquee} hidden aria-hidden="true" />
        <AttentionIndicators controller={controller} targets={attention} onActivate={flyToTask} />
        {debug ? <PerfOverlay controller={controller} stats={statsRef} refresh={perfRefresh} /> : null}
      </div>
    </div>
  );
}
