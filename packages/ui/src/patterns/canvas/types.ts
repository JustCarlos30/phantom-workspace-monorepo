/**
 * Modelo del canvas de Phantom Workspace.
 * Estado: alpha.
 *
 * Una tarea del plano es un recorte de `tasks.document` y del último `runs.document` del harness
 * (`packages/harness/src/store.mjs`, `phantom show`): mismos nombres de campo y mismos valores. Los estados,
 * carriles y causas son los de `../task/model` (vocabulario del harness); aquí no se declaran otros.
 */
import type { BlockCause, TaskLane, TaskStatus, TaskWaiting } from '../task/model';
import type { TaskController } from 'phantom-harness/task-protocol';

export type CanvasLane = TaskLane;

export type CanvasStatus = TaskStatus;

export type CanvasDetail = 'far' | 'mid' | 'near';

/** Con qué actúa el puntero: elegir y usar los nodos, mover el lienzo o dejar un comentario. Estado local de la UI. */
export type CanvasPointerTool = 'select' | 'hand' | 'comment';

/**
 * Por qué un nodo te llama desde el borde del lienzo. Estado local de la UI: `blocked` sale de una tarea
 * `blocked` o de una sesión que falló; `review` solo de una sesión que espera tu revisión (no hay tarea en
 * revisión en el harness).
 */
export type CanvasAttention = 'blocked' | 'review';

/**
 * Un check del contrato (`contract.checks[].name`) con su resultado en la última verificación
 * (`run.evidence.at(-1).checks[].passed`). Sin resultado, `passed` falta: aún no se verificó. El harness no
 * publica cuándo empieza un check; «en curso» se deduce de que la tarea esté `verifying`.
 */
export interface CanvasCheck {
  name: string;
  passed?: boolean;
}

/** Estado que pinta un check: el del harness más «en curso», deducido de la fase. */
export type CanvasCheckState = 'pending' | 'running' | 'passed' | 'failed';

export const checkState = (check: CanvasCheck, status: CanvasStatus): CanvasCheckState =>
  check.passed === true ? 'passed' : check.passed === false ? 'failed' : status === 'verifying' ? 'running' : 'pending';

export interface CanvasTask {
  /** `task_<uuid>`. */
  id: string;
  /** `contract.goal`. La vista lo muestra como título. */
  goal: string;
  kind: 'task' | 'card';
  /** Card coordinada que agrupa a esta tarea (`parentTaskId`). */
  parentTaskId?: string;
  /** `contract.lane`. */
  lane: CanvasLane;
  status: CanvasStatus;
  /** Observación del controlador, distinta del estado durable de la tarea. */
  controller?: TaskController | null;
  /** `contract.model`, por ejemplo `claude-code/sonnet`. */
  model: string;
  /** `contract.scope`: archivos que puede escribir. */
  scope: string[];
  checks: CanvasCheck[];
  /** `run.tokensSpent` (o la suma de `run.childTokens` en una card) frente a `contract.budget.maxTokens`. */
  budget: { tokensSpent: number | null; maxTokens: number | null };
  /** `contract.dependencies`: ids de las tareas de las que depende. */
  dependencies: string[];
  /** Motivo de bloqueo o cierre (`task.reason`). */
  reason?: string;
  /** `task.cause`: solo mientras está `blocked`. */
  cause?: BlockCause;
  /** `task.next`: cómo destrabarla, con comandos entre comillas invertidas. */
  next?: string;
  /** `task.waiting`: espera a que el proveedor libere el límite. */
  waiting?: TaskWaiting;
  /** `task.supersedes`: la tarea que sustituye al completarse. */
  supersedes?: string;
  /** ISO 8601. */
  updatedAt: string;
}

/** Fondo del viewport. */
export type CanvasBackgroundVariant = 'dots' | 'lines' | 'none';

/** Repo del plano. Estado local de la UI: el harness no agrupa tareas por espacio de trabajo. */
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
  'verifying',
  'recovering',
  'blocked',
  'completed',
  'cancelled',
  'expired',
  'superseded',
];

export const CANVAS_STATUS_LABEL: Record<CanvasStatus, string> = {
  ready: 'Lista',
  running: 'En curso',
  verifying: 'Verificando',
  recovering: 'Recuperando',
  blocked: 'Bloqueada',
  completed: 'Completada',
  cancelled: 'Cancelada',
  expired: 'Caducada',
  superseded: 'Sustituida',
};

/** Títulos de columna del plano, por columna de ciclo de vida. */
export const CANVAS_COLUMN_LABEL: readonly string[] = ['Lista', 'En curso', 'Bloqueada', 'Completada', 'Descartada'];

export const CANVAS_LANE_LABEL: Record<CanvasLane, string> = {
  inspect: 'Inspección',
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
