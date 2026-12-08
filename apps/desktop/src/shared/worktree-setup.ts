/**
 * La copia de trabajo (worktree) de un nodo y la instalación de sus dependencias, tal como cruzan el IPC. El
 * host da worktree y rama a un nodo al abrirle una terminal (`terminal.create`) y después instala dependencias
 * en esa carpeta (`terminal.setup`: clona `node_modules` del proyecto o corre `npm ci`). Aquí solo viaja lo que
 * la mesa enseña en el nodo: que se está preparando, o que falló y cómo reintentar.
 * Diseño: docs/arquitectura/sesion-worktree.md.
 */

/** `preparing`: el host aún reserva la carpeta. `installing`: instala dependencias. `failed`: algo falló y se puede reintentar. */
export type WorktreeSetupState = 'preparing' | 'installing' | 'failed';

/**
 * Qué falló. `worktree`: el nodo se quedó sin copia propia y trabaja en la carpeta del proyecto.
 * `install`: tiene su copia, pero sin dependencias instaladas.
 */
export type WorktreeSetupStage = 'worktree' | 'install';

/** Solo existe para los nodos que tienen algo que enseñar: uno preparado del todo no lleva documento. */
export interface WorktreeSetupDocument {
  /** Id del nodo del host (sesión o terminal). */
  id: string;
  state: WorktreeSetupState;
  stage: WorktreeSetupStage;
  /** Motivo del fallo, dicho por el host. */
  error?: string;
  /** Últimas líneas de la instalación (lo que imprime `npm ci`). */
  output?: string;
}

export interface WorktreeSetupSnapshot {
  revision: number;
  projectId: string | null;
  setups: WorktreeSetupDocument[];
}

/** Tamaño del PTY que acompaña al worktree de una sesión: el mismo que pedía la app anterior. */
export const SESSION_PTY_SIZE = { cols: 80, rows: 24 } as const;
/** Lo que se enseña de la salida y del error: el host guarda hasta 12 000 caracteres. */
export const SETUP_TEXT_LIMIT = { output: 600, error: 400 } as const;

/** Las últimas líneas con texto de la salida de la instalación, sin secuencias de color. */
export function setupTail(output: string, lines = 3): string {
  const clean = output.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r/g, '\n');
  return clean.split('\n').map((line) => line.trimEnd()).filter((line) => line.trim()).slice(-lines).join('\n');
}

/**
 * El motivo de un fallo, sin las instrucciones que el host añade para su propia interfaz («vuelve a crear la
 * sesión en esta misma terminal…») ni la salida de npm repetida: aquí el remedio es el botón de reintentar.
 */
export function setupReason(error: string): string {
  const [first = ''] = error.split('\n');
  return first.replace(/^No se pudieron preparar dependencias en \S+: /, '').trim() || 'El host no dio el motivo';
}
