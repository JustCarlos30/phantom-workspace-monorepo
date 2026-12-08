/**
 * Documentos del coordinador (la sesión de abajo) que cruzan el IPC: lo que espera a Carlos en todos los
 * proyectos del host y el estado de la conversación principal. Sin credenciales ni rutas de socket.
 * Diseño: docs/adr/0016-coordinador-sesion-del-host.md (propuesta).
 */
import type { ChatDocument, HostStatus } from './workspace';

/** Qué pide: un permiso, una respuesta, una revisión o destrabar algo. */
export type AttentionKind = 'permission' | 'question' | 'review' | 'blocked';

/** Algo que espera a Carlos en cualquier proyecto del host. Un aviso por sesión o terminal como máximo. */
export interface AttentionItem {
  id: string;
  projectId: string;
  projectName: string;
  /** Nodo del host (conversación o terminal). Ausente en el aviso agregado de tareas del proyecto. */
  nodeId?: string;
  source: 'chat' | 'terminal' | 'feed';
  kind: AttentionKind;
  /** `interrupt`: lo bloquea y solo tú lo destrabas. `waits`: espera sin interrumpir (ADR 0008). */
  notice: 'interrupt' | 'waits';
  title: string;
  /** Qué pide exactamente, en una frase. Es dato del host: se muestra, nunca se interpreta. */
  ask: string;
  provider?: 'claude' | 'codex' | 'opencode';
  /** ISO del último cambio conocido. */
  at?: string;
}

export interface AttentionProject {
  id: string;
  name: string;
}

export interface AttentionSnapshot {
  revision: number;
  status: HostStatus;
  /** Todos los proyectos que el host conoce: a dónde puede llevarte el coordinador. */
  projects: AttentionProject[];
  items: AttentionItem[];
}

/** Uso de contexto que reporta el motor para el hilo del coordinador. Sin dato del motor, no hay campo. */
export interface CoordinatorContext {
  tokens: number;
  window: number;
  /** tokens / window, entre 0 y 1. */
  ratio: number;
}

export type CoordinatorPhase =
  /** Sin proyecto, sin host o el host no ofrece la conversación principal. `message` dice por qué. */
  | 'off'
  | 'idle'
  | 'running'
  /** Guardando en memoria y resumiendo antes de reiniciar el hilo. */
  | 'compacting';

export interface CoordinatorSnapshot {
  revision: number;
  phase: CoordinatorPhase;
  message?: string;
  projectId: string | null;
  /** La conversación tal como la guarda el host; `null` mientras no se ha leído. */
  chat: ChatDocument | null;
  context?: CoordinatorContext;
  /** Compactaciones hechas por esta app desde que abrió. */
  compactions: number;
  /** La última compactación que no pudo completarse: el hilo sigue como estaba. */
  compactionError?: string;
}

/** A partir de qué fracción de la ventana se compacta (decisión abierta en el ADR 0016). */
export const COMPACT_AT = 0.8;

/** Marcas del protocolo de texto con el agente. Lo que va entre ellas no es texto de Carlos. */
export const PREAMBLE_OPEN = '<phantom-coordinador>';
export const PREAMBLE_CLOSE = '</phantom-coordinador>';
/** Apertura sin cerrar: el bloque lleva el turno, `<mesa-estado turno="…">`. */
export const DESK_OPEN = '<mesa-estado';
export const DESK_CLOSE = '</mesa-estado>';
export const SUMMARY_OPEN = '<resumen-hilo>';
export const SUMMARY_CLOSE = '</resumen-hilo>';

/** Lectura del uso de contexto: solo vale si el motor dio las dos cifras. */
export function contextOf(meta: ChatDocument['meta']): CoordinatorContext | undefined {
  const tokens = meta?.contextTokens, window = meta?.contextWindow;
  if (typeof tokens !== 'number' || typeof window !== 'number' || !(tokens > 0) || !(window > 0)) return undefined;
  return { tokens, window, ratio: Math.min(1, tokens / window) };
}

/** Quita del texto de un mensaje los bloques del protocolo: queda lo que escribió la persona. */
export function stripProtocol(text: string): string {
  let out = text;
  for (const [open, close] of [[PREAMBLE_OPEN, PREAMBLE_CLOSE], [DESK_OPEN, DESK_CLOSE]] as const) {
    for (;;) {
      const from = out.indexOf(open), to = from < 0 ? -1 : out.indexOf(close, from);
      if (from < 0 || to < 0) break;
      out = out.slice(0, from) + out.slice(to + close.length);
    }
  }
  return out.trim();
}
