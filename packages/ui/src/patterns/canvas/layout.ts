import { isDiscarded } from '../task/model';
import { CANVAS_COLUMN_LABEL, type CanvasDetail, type CanvasStatus, type CanvasTask } from './types';

/** Debe coincidir con `--ph-canvas-node-width`. */
export const NODE_WIDTH = 280;
const COLUMN_GAP = 96;
const ROW_GAP = 24;
const MARGIN = 48;
/** Alto del título de columna sobre las tareas. */
export const COLUMN_HEADER = 56;
const REGION_PAD = 24;
const REGION_HEADER = 48;
const REGION_GAP = 48;
const LOOP_OFFSET = 40;

/** Columna por ciclo de vida: lista → en curso (corre, verifica o se recupera) → bloqueada → completada → descartada. */
export const LIFECYCLE_COLUMN: Record<CanvasStatus, number> = {
  ready: 0,
  running: 1,
  verifying: 1,
  recovering: 1,
  blocked: 2,
  completed: 3,
  cancelled: 4,
  expired: 4,
  superseded: 4,
};

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutRegion extends LayoutNode {
  task: CanvasTask;
}

export interface LayoutEdge {
  id: string;
  from: string;
  to: string;
  /** Trazo SVG. */
  path: string;
  /** Caja que envuelve el trazo, para el recorte. */
  bounds: { x: number; y: number; width: number; height: number };
}

export interface LayoutColumn {
  index: number;
  label: string;
  x: number;
  y: number;
}

export interface CanvasLayout {
  nodes: LayoutNode[];
  regions: LayoutRegion[];
  edges: LayoutEdge[];
  columns: LayoutColumn[];
  /** Esquina del área que ocupan las tareas (el `origin` pedido; 0, 0 por defecto). */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutOptions {
  showCancelled?: boolean;
  /** Nivel de detalle: decide el alto de los nodos. */
  detail?: CanvasDetail;
  /** Esquina desde la que se colocan las tareas. Por defecto, el origen del plano. */
  origin?: { x: number; y: number };
}

/** Padding 12·2 + borde 1·2. */
const NODE_CHROME = 26;
const NODE_GAP = 8;

/** Líneas de un texto con ajuste por palabras a `perLine` caracteres. */
function wrapLines(text: string, perLine: number): number {
  let lines = 1;
  let length = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (length === 0) length = word.length;
    else if (length + 1 + word.length <= perLine) length += 1 + word.length;
    else {
      lines += 1;
      length = word.length;
    }
    while (length > perLine) {
      lines += 1;
      length -= perLine;
    }
  }
  return lines;
}

/**
 * Alto de un nodo según el nivel de detalle, sin huecos. Debe seguir a TaskNode.module.css:
 * far = título + resumen; mid añade meta y presupuesto; near añade motivo, scope y checks.
 * Interlineados de los roles vigentes: headline 22, code 20, support 18, micro 16.
 */
export function nodeHeight(task: CanvasTask, detail: CanvasDetail = 'near'): number {
  if (detail === 'far') return NODE_CHROME + 36 + NODE_GAP + 28;
  const mid = NODE_CHROME + 22 + NODE_GAP + 20 + NODE_GAP + 18 + NODE_GAP + 18;
  if (detail === 'mid') return mid;
  let height = mid + (wrapLines(task.goal, 28) - 1) * 22;
  if (task.status === 'blocked' && task.reason) height += NODE_GAP + wrapLines(`Motivo ${task.reason}`, 34) * 18;
  if (task.scope.length > 0) height += NODE_GAP + 16 + 20 * task.scope.length;
  if (task.checks.length > 0) height += NODE_GAP + 16 + 20 * task.checks.length;
  return height;
}

/** Deriva posiciones a partir del estado. Función pura: mismo estado, mismo layout. */
export function deriveLayout(tasks: readonly CanvasTask[], options: LayoutOptions = {}): CanvasLayout {
  const visible = tasks.filter((task) => options.showCancelled === true || !isDiscarded(task.status));
  const ox = options.origin?.x ?? 0;
  const oy = options.origin?.y ?? 0;
  const columnX = (column: number) => ox + MARGIN + column * (NODE_WIDTH + COLUMN_GAP);
  const byId = new Map(visible.map((task) => [task.id, task]));

  const childCount = new Map<string, number>();
  for (const task of visible) {
    if (task.parentTaskId !== undefined && byId.has(task.parentTaskId)) {
      childCount.set(task.parentTaskId, (childCount.get(task.parentTaskId) ?? 0) + 1);
    }
  }
  const regionCards = visible.filter((task) => task.kind === 'card' && (childCount.get(task.id) ?? 0) > 0);
  const regionIds = new Set(regionCards.map((task) => task.id));

  const depthMemo = new Map<string, number>();
  const visiting = new Set<string>();
  const depthOf = (id: string): number => {
    const known = depthMemo.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    let depth = 0;
    for (const dep of byId.get(id)?.dependencies ?? []) {
      if (byId.has(dep)) depth = Math.max(depth, depthOf(dep) + 1);
    }
    visiting.delete(id);
    depthMemo.set(id, depth);
    return depth;
  };

  const compare = (a: CanvasTask, b: CanvasTask) =>
    depthOf(a.id) - depthOf(b.id) || a.goal.localeCompare(b.goal, 'es') || a.id.localeCompare(b.id);

  /** Apila las tareas por columna desde `originY`. */
  const detail = options.detail ?? 'near';
  const place = (group: CanvasTask[], originY: number) => {
    const columns = new Map<number, CanvasTask[]>();
    for (const task of group) {
      const column = LIFECYCLE_COLUMN[task.status];
      const items = columns.get(column);
      if (items) items.push(task);
      else columns.set(column, [task]);
    }
    const nodes: LayoutNode[] = [];
    let bottom = originY;
    let minColumn = Infinity;
    let maxColumn = -Infinity;
    for (const [column, items] of columns) {
      minColumn = Math.min(minColumn, column);
      maxColumn = Math.max(maxColumn, column);
      let y = originY;
      for (const task of [...items].sort(compare)) {
        const height = nodeHeight(task, detail);
        nodes.push({ id: task.id, x: columnX(column), y, width: NODE_WIDTH, height });
        y += height + ROW_GAP;
      }
      bottom = Math.max(bottom, y - ROW_GAP);
    }
    return { nodes, bottom, minColumn, maxColumn };
  };

  const standalone = visible.filter(
    (task) => !regionIds.has(task.id) && !(task.parentTaskId !== undefined && regionIds.has(task.parentTaskId)),
  );

  const nodes: LayoutNode[] = [];
  const regions: LayoutRegion[] = [];
  let cursor = oy + MARGIN + COLUMN_HEADER;

  if (standalone.length > 0) {
    const placed = place(standalone, cursor);
    nodes.push(...placed.nodes);
    cursor = placed.bottom + REGION_GAP;
  }

  for (const card of [...regionCards].sort(compare)) {
    const kids = visible.filter((task) => task.parentTaskId === card.id);
    const placed = place(kids, cursor + REGION_HEADER);
    nodes.push(...placed.nodes);
    const height = placed.bottom + REGION_PAD - cursor;
    regions.push({
      id: card.id,
      task: card,
      x: columnX(placed.minColumn) - REGION_PAD,
      y: cursor,
      width: (placed.maxColumn - placed.minColumn) * (NODE_WIDTH + COLUMN_GAP) + NODE_WIDTH + 2 * REGION_PAD,
      height,
    });
    cursor += height + REGION_GAP;
  }

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const edges: LayoutEdge[] = [];
  for (const task of visible) {
    for (const dep of task.dependencies) {
      const a = nodeById.get(dep);
      const b = nodeById.get(task.id);
      if (a === undefined || b === undefined) continue;
      const ay = a.y + Math.min(a.height / 2, 24);
      const by = b.y + Math.min(b.height / 2, 24);
      let path: string;
      let x0: number;
      let x1: number;
      if (a.x + a.width <= b.x) {
        x0 = a.x + a.width;
        x1 = b.x;
        const mx = (x0 + x1) / 2;
        path = `M${x0} ${ay} C${mx} ${ay} ${mx} ${by} ${x1} ${by}`;
      } else if (b.x + b.width <= a.x) {
        x0 = b.x + b.width;
        x1 = a.x;
        const mx = (x0 + x1) / 2;
        path = `M${a.x} ${ay} C${mx} ${ay} ${mx} ${by} ${x0} ${by}`;
      } else {
        x0 = a.x + a.width;
        x1 = x0 + LOOP_OFFSET;
        path = `M${x0} ${ay} C${x1} ${ay} ${x1} ${by} ${x0} ${by}`;
      }
      edges.push({
        id: `${dep}->${task.id}`,
        from: dep,
        to: task.id,
        path,
        bounds: { x: x0, y: Math.min(ay, by), width: x1 - x0, height: Math.abs(by - ay) + 1 },
      });
    }
  }

  const columnIndexes = new Set([0, 1, 2, 3]);
  if (visible.some((task) => isDiscarded(task.status))) columnIndexes.add(LIFECYCLE_COLUMN.cancelled);
  const columns: LayoutColumn[] =
    nodes.length === 0
      ? []
      : [...columnIndexes].map((index) => ({ index, label: CANVAS_COLUMN_LABEL[index] ?? '', x: columnX(index), y: oy + MARGIN }));

  let right = ox;
  let bottom = oy;
  for (const box of [...nodes, ...regions]) {
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
  }
  for (const column of columns) right = Math.max(right, column.x + NODE_WIDTH);
  return {
    nodes,
    regions,
    edges,
    columns,
    x: ox,
    y: oy,
    width: nodes.length > 0 ? right + MARGIN - ox : 0,
    height: nodes.length > 0 ? bottom + MARGIN - oy : 0,
  };
}
