/**
 * Lo que el host publica de una sesión además de su conversación, y las órdenes que no son del turno
 * (renombrar, archivar, cola, contexto). Solo documentos: sin lógica ni credenciales.
 */
import type { ChatProvider } from './workspace';

export type PermissionModeId = 'ask' | 'auto' | 'full';

/** `node.data.plan`: el plan por fases que el agente declara (`terminal.agent.plan`). */
export interface PlanDocument {
  title: string;
  chain: boolean;
  phases: { key: string; title: string; status: 'pending' | 'running' | 'done' | 'blocked'; taskId?: string; note?: string }[];
}

/** `node.data.relay`: el último relevo por cuota de esta sesión. */
export interface RelayDocument {
  to: string;
  status: string;
  error?: string;
}

/** Un agente de `agent.traces.list`: la sesión misma (sin `parentId`) o un subagente suyo. */
export interface TraceAgentDocument {
  id: string;
  parentId?: string;
  name?: string;
  status: string;
  model?: string;
  taskId?: string;
  activity?: string;
}

/** Un encargo a Phantom lanzado desde una sesión: un controlador `run` de `phantom.controllers` con `origin.nodeId`. */
export interface DelegationDocument {
  id: string;
  taskId: string;
  /** `running`, `failed`, `lost` o el estado con que el host cerró el controlador. */
  status: string;
  createdAt?: string;
  endedAt?: string;
  /** Modelo pedido para el ejecutor, si se pidió uno. */
  model?: string;
  error?: string;
}

/** Lo que cuelga del nodo de una sesión. Sin campo: el host no lo publicó. */
export interface SessionSideDocument {
  /** `node.data.hidden`: archivada. Sigue en el host; no se pinta en el lienzo. */
  hidden?: boolean;
  plan?: PlanDocument;
  relay?: RelayDocument;
  /** Trazas de agente de este nodo. Falta si `agent.traces.list` no respondió. */
  agents?: TraceAgentDocument[];
  /** Encargos a Phantom que salieron de este nodo, del más antiguo al más reciente. Falta si `phantom.controllers` no respondió. */
  delegations?: DelegationDocument[];
}

/** Catálogo de un proveedor con lo que `ModelCatalogs` no lleva: variantes por modelo, o por qué no hay lista. */
export type CatalogDetail = { variants: Record<string, string[]> } | { error: string };

export interface SessionExtras {
  /** Proveedores con los que se puede crear una sesión (`providers.list`: habilitado y con CLI). `null`: aún no leído. */
  providers: ChatProvider[] | null;
  /** Por qué no se pudieron leer los proveedores. */
  providersError?: string;
  catalogs: Partial<Record<ChatProvider, CatalogDetail>>;
  /** `workspace.sessionDefaults.permissionMode`: permisos con los que nacen las sesiones del proyecto. `null`: sin predeterminado. */
  defaultPermissionMode: PermissionModeId | null;
}

export const EMPTY_SESSION_EXTRAS: SessionExtras = { providers: null, catalogs: {}, defaultPermissionMode: null };

/** Órdenes de sesión fuera del turno. Cada una es un RPC del host; el resultado llega por la foto. */
export type SessionAction =
  | { type: 'rename'; title: string }
  | { type: 'archive' }
  | { type: 'restore' }
  /** `chat.queue.send`: reanuda la cola; con `id`, ese mensaje va primero. */
  | { type: 'queueSend'; id?: string }
  /** `chat.queue.remove`: saca el mensaje y devuelve su texto para editarlo. */
  | { type: 'queueTake'; id: string }
  /** `chat.clear`: conversación nueva en el mismo nodo. */
  | { type: 'clear' }
  /** `chat.compact`. */
  | { type: 'compact' }
  /** `chat.continue`: sesión nueva con un resumen revisado (el host solo lo admite para Codex). */
  | { type: 'continue'; summary: string }
  /** `chat.configure` con `model: null` o `reasoning: null`: vuelve al predeterminado del proveedor. */
  | { type: 'resetModel' }
  | { type: 'resetEffort' };

export interface SessionActionResult {
  /** Texto del mensaje sacado de la cola (`queueTake`). */
  text?: string;
}
