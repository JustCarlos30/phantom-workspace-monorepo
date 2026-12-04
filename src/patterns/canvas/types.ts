/**
 * Modelo del canvas de Phantom Workspace.
 * Estado: alpha.
 */

export type CanvasLane = 'direct' | 'coordinated' | 'live';

export type CanvasStatus = 'ready' | 'running' | 'review' | 'blocked' | 'completed' | 'cancelled';

export type CanvasCheckState = 'pending' | 'running' | 'passed' | 'failed';

export type CanvasDetail = 'far' | 'mid' | 'near';

/** Con qué actúa el puntero: elegir y usar los nodos, mover el lienzo o dejar un comentario. */
export type CanvasPointerTool = 'select' | 'hand' | 'comment';

export interface CanvasCheck {
  name: string;
  state: CanvasCheckState;
}

export interface CanvasTask {
  id: string;
  title: string;
  kind: 'task' | 'card';
  /** Card coordinada que agrupa a esta tarea. */
  parentId?: string;
  lane: CanvasLane;
  status: CanvasStatus;
  /** Por ejemplo `claude-code/sonnet`. */
  model: string;
  /** Archivos del scope. */
  scope: string[];
  checks: CanvasCheck[];
  budget: { usedTokens: number; maxTokens: number };
  /** Ids de las tareas de las que depende. */
  dependencies: string[];
  phase?: string;
  /** Motivo de bloqueo. */
  reason?: string;
  /** ISO 8601. */
  updatedAt: string;
}

/** Fondo del viewport. */
export type CanvasBackgroundVariant = 'dots' | 'lines' | 'none';

export interface CanvasWorkspace {
  /** Id estable (repo); por defecto, el nombre. */
  id?: string;
  name: string;
  branch: string;
  tasks: CanvasTask[];
}

export const CANVAS_STATUS_ORDER: readonly CanvasStatus[] = [
  'ready',
  'running',
  'review',
  'blocked',
  'completed',
  'cancelled',
];

export const CANVAS_STATUS_LABEL: Record<CanvasStatus, string> = {
  ready: 'Lista',
  running: 'En curso',
  review: 'En revisión',
  blocked: 'Bloqueada',
  completed: 'Completada',
  cancelled: 'Cancelada',
};

/** Títulos de columna del plano, por columna de ciclo de vida. */
export const CANVAS_COLUMN_LABEL: readonly string[] = ['Lista', 'En curso', 'Revisión/Bloqueada', 'Completada', 'Cancelada'];

export const CANVAS_LANE_LABEL: Record<CanvasLane, string> = {
  direct: 'Directa',
  coordinated: 'Coordinada',
  live: 'En vivo',
};

export const CANVAS_CHECK_LABEL: Record<CanvasCheckState, string> = {
  pending: 'pendiente',
  running: 'en curso',
  passed: 'pasado',
  failed: 'fallido',
};
