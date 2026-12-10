import type { CanvasCommentDocument } from './canvas-comments';
import type { CanvasObjectDocument } from './canvas-objects';
import type { ProjectLayout, RecentProject } from './layout';
import type { SessionExtras, SessionSideDocument } from './session';

export interface ProjectDocument {
  id: string;
  name: string;
  path: string;
  branch: string;
}
export type HostStatus = { state: 'connecting' } | { state: 'connected' } | { state: 'off'; message: string };
export interface ChatDocument {
  provider: 'claude' | 'codex' | 'opencode';
  running: boolean;
  model?: string | null;
  /** Esfuerzo elegido por proveedor (`reasoning` del host). */
  reasoning?: Record<string, string>;
  mode?: 'ask' | 'auto' | 'full';
  /** Operación de contexto en curso (`compact`). */
  operation?: string | null;
  meta?: { model?: string; contextTokens?: number; contextWindow?: number; costUsd?: number };
  messages: { id: string; role: 'user' | 'assistant'; status?: 'streaming' | 'done' | 'error' | 'stopped'; parts: Record<string, unknown>[]; error?: string; createdAt?: string; usage?: { durationMs?: number; costUsd?: number } }[];
  queue: { id: string; text: string }[];
  /** Compactaciones pedidas a este hilo, la más reciente al final (`thread.compactions` del host). */
  compactions?: { id: string; status: string; error?: string; startedAt?: string; finishedAt?: string }[];
}
/**
 * Tope de contexto por sesión (decisión de Carlos, 2026-12-10): lo que el modelo lee en cada turno (input + caché
 * leída + caché escrita, sin la salida). Al cruzarlo, la sesión se compacta sola al terminar el turno.
 */
export const CONTEXT_CAP = 140_000;
/** Desde aquí la sesión avisa de que se acerca al tope. */
export const CONTEXT_WARN = Math.round(CONTEXT_CAP * 0.75);
/**
 * La curva de contexto de una sesión, vista desde que la app la abrió: una muestra por cada `contextTokens` nuevo
 * que da el motor. `compactions` son índices de `samples`: la muestra tras la que empezó cada compactación.
 */
export interface ContextCurve {
  samples: number[];
  compactions: number[];
  cap: number;
  /** La compactación automática: en curso o fallida (con el motivo). Sin campo, no hay ninguna pendiente. */
  auto?: { state: 'compacting' } | { state: 'failed'; reason: string };
}
export interface SessionDocument {
  id: string;
  title: string;
  chat: ChatDocument;
  /** Lo que cuelga del nodo (plan, relevo, archivada, trazas): `shared/session.ts`. */
  side?: SessionSideDocument;
  /** Curva de contexto y tope (`main/context-guard.ts`). Sin medidas del motor, no hay curva. */
  context?: ContextCurve;
}
export type ChatProvider = ChatDocument['provider'];
/** Ids de modelo que el host publica (`chat.models`) por proveedor. Sin entrada: aún no leído o el host no lo dio. */
export type ModelCatalogs = Partial<Record<ChatProvider, string[]>>;
export interface WorkspaceSnapshot {
  revision: number;
  status: HostStatus;
  project: ProjectDocument | null;
  sessions: SessionDocument[];
  models: ModelCatalogs;
  /** Notas, imágenes, navegadores y grupos del proyecto, tal como los guarda el host. */
  objects: CanvasObjectDocument[];
  /** Hilos de comentarios del proyecto (`comment.*` del host), en su orden. */
  comments: CanvasCommentDocument[];
  /** Cámara, espacios y cajas de las sesiones del proyecto abierto, en coordenadas del host. */
  layout: ProjectLayout;
  /** Proyectos recientes del host, el abierto primero. */
  projects: RecentProject[];
  /** Proveedores, detalle de catálogos y permisos predeterminados: `shared/session.ts`. */
  extras?: SessionExtras;
}
export type SessionCommand =
  | { type: 'send'; text: string }
  | { type: 'stop' }
  | { type: 'close' }
  | { type: 'configure'; change: { provider?: string; model?: string; permissionMode?: string; effort?: string } }
  | { type: 'removeQueued'; id: string }
  | { type: 'permission'; requestId: string; decision: string }
  | { type: 'question'; requestId: string; answers: Record<string, string> | null };
