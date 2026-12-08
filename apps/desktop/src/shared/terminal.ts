/**
 * Documentos de las terminales (PTY) del proyecto abierto que cruzan el IPC. El PTY vive en el host; aquí solo
 * viaja lo que la mesa pinta y los fragmentos de salida de las terminales que tienen la vista montada.
 * Diseño: docs/arquitectura/terminal.md.
 */
import type { SessionPlace } from './layout';
import type { HostStatus } from './workspace';

/** Permiso que un agente pidió por hook (`PermissionRequest`). `held`: el host aún retiene la respuesta. */
export interface TerminalPermission {
  id: string;
  tool: string;
  detail: string;
  held: boolean;
  count: number;
}

/**
 * `creating`: el host prepara carpeta y proceso. `none`: el nodo existe sin sesión. `failed`: el arranque falló
 * (`launchError`). `lost`: el host se reinició y el proceso murió; el historial se conserva.
 */
export type TerminalProcess = 'creating' | 'running' | 'exited' | 'lost' | 'none' | 'failed';
export type TerminalScreen = 'working' | 'awaiting_approval' | 'awaiting_input';

/** Una terminal del lienzo: un nodo `terminal` del host sin conversación (`data.chat`). */
export interface TerminalDocument {
  /** Id del nodo del host. La app nombra las terminales por su nodo, nunca por su sesión. */
  id: string;
  title: string;
  /** Sesión PTY vigente del nodo; cambia al pedir una sesión nueva. */
  sessionId: string | null;
  process: TerminalProcess;
  exitCode?: number;
  launchError?: string;
  /** De quién es el turno según el host (pantalla o hooks del agente). */
  screen: TerminalScreen | null;
  /** `trust`: pide confiar en la carpeta. `permission`: pide permiso para una herramienta. */
  screenReason: 'trust' | 'permission' | null;
  permission: TerminalPermission | null;
  cwd: string | null;
  /** Rama del worktree propio, si el host le dio uno. */
  branch: string | null;
  ownWorktree: boolean;
  /** Por qué trabaja en la carpeta del proyecto y no en una copia propia. */
  worktreeReason: string | null;
  cols: number;
  rows: number;
  fontSize: number;
  /** La vista está cerrada: el proceso sigue en el host y no se monta xterm. */
  viewClosed: boolean;
  /**
   * Caja y espacio del nodo en el lienzo, o `null` si el host no le dio una caja válida. Llega con la terminal:
   * la mesa la usa mientras la foto del layout del proyecto (otro canal) aún no trae ese nodo.
   */
  place: SessionPlace | null;
}

export interface TerminalSnapshot {
  revision: number;
  status: HostStatus;
  projectId: string | null;
  terminals: TerminalDocument[];
}

/** Captura al montar la vista: la pantalla serializada por el host y la secuencia desde la que sigue la salida. */
export interface TerminalAttachment {
  sessionId: string;
  data: string;
  seq: number;
  cols: number;
  rows: number;
  process: TerminalProcess;
  /** El historial se recortó (límite del host). */
  truncated: boolean;
}

/** Lo que llega en vivo de una terminal con la vista montada. */
export type TerminalStreamEvent =
  | { type: 'output'; nodeId: string; sessionId: string; seq: number; data: string }
  | { type: 'exit'; nodeId: string; sessionId: string; exitCode: number | null }
  /** El host descartó salida para este cliente (iba lento): hay que volver a pedir la captura. */
  | { type: 'resync'; nodeId: string; sessionId: string; seq: number }
  | { type: 'connection'; connected: boolean; message?: string };

export interface TerminalChange {
  fontSize?: number;
  viewClosed?: boolean;
}

export type TerminalDecision = 'allow' | 'always' | 'deny';

export const TERMINAL_FONT = { min: 11, max: 24, initial: 13 } as const;
export const TERMINAL_SIZE = { cols: 80, rows: 24 } as const;
/** Caja con la que nace una terminal en el lienzo: caben unas 80 columnas y 24 filas con el texto inicial. */
export const TERMINAL_BOX = { width: 680, height: 520 } as const;
/** Límites del host para el tamaño de un PTY (`dimensions` en `host/terminals.mjs`). */
export const TERMINAL_LIMITS = { cols: [2, 500], rows: [1, 300] } as const;
/** Entrada máxima por llamada (`terminal.write` del host admite 65 536 caracteres): lo que pase se parte, con margen. */
export const TERMINAL_INPUT_CHUNK = 16 * 1024;

export const clampFont = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(TERMINAL_FONT.max, Math.max(TERMINAL_FONT.min, Math.round(value))) : TERMINAL_FONT.initial;
