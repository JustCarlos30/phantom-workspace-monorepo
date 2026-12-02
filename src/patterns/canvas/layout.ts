import type { CanvasStatus, CanvasTask } from './types';

/** Debe coincidir con `--ph-canvas-node-width`. */
export const NODE_WIDTH = 280;
const COLUMN_GAP = 96;
const ROW_GAP = 24;
const MARGIN = 48;
const REGION_PAD = 24;
const REGION_HEADER = 40;
const REGION_GAP = 48;
const LOOP_OFFSET = 32;

/** Columna por ciclo de vida: Ready → Running → Review/Blocked → Completed. */
export const LIFECYCLE_COLUMN: Record<CanvasStatus, number> = {
  ready: 0,
  running: 1,
  review: 2,
  blocked: 2,
  completed: 3,
  cancelled: 4,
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
}

export interface CanvasLayout {
  nodes: LayoutNode[];
  regions: LayoutRegion[];
  edges: LayoutEdge[];
  width: number;
  height: number;
}

export interface LayoutOptions {
  showCancelled?: boolean;
}

/** Alto de un nodo: cabe el contenido del detalle `near`, sin depender del zoom. */
export function nodeHeight(task: CanvasTask): number {
  const files = task.scope.length > 0 ? 24 + 20 * task.scope.length : 0;
  const checks = task.checks.length > 0 ? 24 + 20 * task.checks.length : 0;
  const reason = task.reason ? 56 : 0;
  return 148 + files + checks + reason;
}

/** Deriva posiciones a partir del estado. Función pura: mismo estado, mismo layout. */
export function deriveLayout(tasks: readonly CanvasTask[], options: LayoutOptions = {}): CanvasLayout {
  const visible = tasks.filter((task) => options.showCancelled === true || task.status !== 'cancelled');
  const byId = new Map(visible.map((task) => [task.id, task]));

  const childCount = new Map<string, number>();
  for (const task of visible) {
    if (task.parentId !== undefined && byId.has(task.parentId)) {
      childCount.set(task.parentId, (childCount.get(task.parentId) ?? 0) + 1);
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
    depthOf(a.id) - depthOf(b.id) || a.title.localeCompare(b.title, 'es') || a.id.localeCompare(b.id);

  /** Apila las tareas por columna desde `originY`. */
  const place = (group: CanvasTask[], originY: number) => {
    const columns = new Map<number, CanvasTask[]>();
    for (const task of group) {
      const column = LIFECYCLE_COLUMN[task.status];
      columns.set(column, [...(columns.get(column) ?? []), task]);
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
        const height = nodeHeight(task);
        nodes.push({ id: task.id, x: MARGIN + column * (NODE_WIDTH + COLUMN_GAP), y, width: NODE_WIDTH, height });
        y += height + ROW_GAP;
      }
      bottom = Math.max(bottom, y - ROW_GAP);
    }
    return { nodes, bottom, minColumn, maxColumn };
  };

  const standalone = visible.filter(
    (task) => !regionIds.has(task.id) && !(task.parentId !== undefined && regionIds.has(task.parentId)),
  );

  const nodes: LayoutNode[] = [];
  const regions: LayoutRegion[] = [];
  let cursor = MARGIN;

  if (standalone.length > 0) {
    const placed = place(standalone, cursor);
    nodes.push(...placed.nodes);
    cursor = placed.bottom + REGION_GAP;
  }

  for (const card of [...regionCards].sort(compare)) {
    const kids = visible.filter((task) => task.parentId === card.id);
    const placed = place(kids, cursor + REGION_HEADER);
    nodes.push(...placed.nodes);
    const height = placed.bottom + REGION_PAD - cursor;
    regions.push({
      id: card.id,
      task: card,
      x: MARGIN + placed.minColumn * (NODE_WIDTH + COLUMN_GAP) - REGION_PAD,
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
      const ay = a.y + a.height / 2;
      const by = b.y + b.height / 2;
      let path: string;
      if (a.x + a.width <= b.x) {
        const mx = (a.x + a.width + b.x) / 2;
        path = `M${a.x + a.width} ${ay} C${mx} ${ay} ${mx} ${by} ${b.x} ${by}`;
      } else if (b.x + b.width <= a.x) {
        const mx = (b.x + b.width + a.x) / 2;
        path = `M${a.x} ${ay} C${mx} ${ay} ${mx} ${by} ${b.x + b.width} ${by}`;
      } else {
        const rx = a.x + a.width;
        path = `M${rx} ${ay} C${rx + LOOP_OFFSET} ${ay} ${rx + LOOP_OFFSET} ${by} ${rx} ${by}`;
      }
      edges.push({ id: `${dep}->${task.id}`, from: dep, to: task.id, path });
    }
  }

  const right = Math.max(0, ...nodes.map((n) => n.x + n.width), ...regions.map((r) => r.x + r.width));
  const bottom = Math.max(0, ...nodes.map((n) => n.y + n.height), ...regions.map((r) => r.y + r.height));
  return {
    nodes,
    regions,
    edges,
    width: nodes.length > 0 ? right + MARGIN : 0,
    height: nodes.length > 0 ? bottom + MARGIN : 0,
  };
}
