/**
 * Lo que la sesión completa necesita del host además de `chat.get`: proveedores disponibles, detalle del
 * catálogo de modelos, lo que cuelga del nodo (plan, relevo, archivada, trazas) y las órdenes fuera del turno.
 * No conoce a Electron: recibe el RPC ya conectado. Lo que el host no responde se deja sin dato, no se inventa.
 */
import { z } from 'zod';
import type { ChatProvider } from '../shared/workspace';
import type { CatalogDetail, PermissionModeId, SessionAction, SessionActionResult, SessionExtras, SessionSideDocument, DelegationDocument, TraceAgentDocument } from '../shared/session';

export interface SessionRpc { request(method: string, payload?: Record<string, unknown>): Promise<unknown> }
interface NodeLike { id: string; title: string; data: Record<string, unknown> }

const text = z.string().min(1);
const PROVIDERS = ['claude', 'codex', 'opencode'] as const;
const planSchema = z.object({
  title: z.string(), chain: z.boolean(),
  phases: z.array(z.object({ key: text, title: z.string(), status: z.enum(['pending', 'running', 'done', 'blocked']), taskId: z.string().optional(), note: z.string().optional() })).max(16),
});
const relaySchema = z.object({ to: text, status: text, error: z.string().optional() });
const providersSchema = z.object({ providers: z.array(z.object({ id: z.string(), enabled: z.boolean().optional(), status: z.string().optional() })) });
const variantsSchema = z.object({ items: z.array(z.object({ id: text.max(200), variants: z.array(z.string().max(80)).max(40).optional() })).max(2000) });
const tracesSchema = z.object({ items: z.array(z.object({
  id: text, nodeId: z.string().nullable().optional(), parentId: z.string().nullable().optional(), name: z.string().nullable().optional(), status: z.string(),
  model: z.string().nullable().optional(), taskId: z.string().nullable().optional(),
  currentActivity: z.object({ text: z.string().nullable().optional(), tool: z.string().nullable().optional() }).nullable().optional(),
})).max(5000) });
/** `phantom.controllers`: solo cruza lo que identifica el encargo; la salida del controlador se queda en el host. */
const controllersSchema = z.object({ items: z.array(z.object({
  id: text, taskId: z.string().optional(), action: z.string().optional(), status: z.string(), createdAt: z.string().optional(), endedAt: z.string().optional(),
  requestedModel: z.string().nullable().optional(), error: z.string().optional(), origin: z.object({ nodeId: z.string().optional() }).passthrough().nullable().optional(),
}).passthrough()).max(2000) });
const defaultsSchema = z.object({ permissionMode: z.enum(['ask', 'auto', 'full']) });

export const sessionActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('rename'), title: z.string().trim().min(1).max(120) }).strict(),
  z.object({ type: z.literal('archive') }).strict(),
  z.object({ type: z.literal('restore') }).strict(),
  z.object({ type: z.literal('queueSend'), id: text.max(200).optional() }).strict(),
  z.object({ type: z.literal('queueTake'), id: text.max(200) }).strict(),
  z.object({ type: z.literal('clear') }).strict(),
  z.object({ type: z.literal('compact') }).strict(),
  z.object({ type: z.literal('continue'), summary: z.string().trim().min(1).max(32 * 1024) }).strict(),
  z.object({ type: z.literal('resetModel') }).strict(),
  z.object({ type: z.literal('resetEffort') }).strict(),
]);
export const sessionProviderSchema = z.enum(PROVIDERS);
export const permissionDefaultSchema = z.enum(['ask', 'auto', 'full']).nullable();

/** Los proveedores se releen cada 5 min; un fallo, al minuto. */
const PROVIDERS_TTL = 5 * 60_000, PROVIDERS_RETRY = 60_000;
/** Compactar tarda más que el tope del RPC: se espera esto por un rechazo inmediato y el resto llega por la foto. */
const COMPACT_GRACE = 1500;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

/** Lo que cuelga de un nodo de sesión, leído de `node.data`. Un campo mal formado se omite: no tumba la foto. */
export function sideOf(node: NodeLike, agents: TraceAgentDocument[] | undefined, delegations?: DelegationDocument[]): SessionSideDocument {
  const plan = planSchema.safeParse(node.data['plan']), relay = relaySchema.safeParse(node.data['relay']);
  return {
    ...(node.data['hidden'] === true ? { hidden: true } : {}),
    ...(plan.success ? { plan: plan.data } : {}),
    ...(relay.success ? { relay: relay.data } : {}),
    ...(agents ? { agents } : {}),
    ...(delegations ? { delegations } : {}),
  };
}

export class SessionHost {
  private providers: ChatProvider[] | null = null;
  private providersError: string | undefined;
  private providersAt = 0;
  private catalogs: Partial<Record<ChatProvider, CatalogDetail>> = {};
  private defaults: PermissionModeId | null = null;
  private agents: Map<string, TraceAgentDocument[]> | undefined;
  private delegations: Map<string, DelegationDocument[]> | undefined;
  private tracesRead = false;
  private epoch = 0;
  /** `changed`: algo de `extras()` cambió fuera de una relectura (llegaron los proveedores). */
  constructor(private readonly rpc: SessionRpc, private readonly changed: () => void, private readonly now: () => number = Date.now) {}

  /** Cambió el proyecto: nada de lo leído vale. */
  reset() { ++this.epoch; this.providers = null; this.providersError = undefined; this.providersAt = 0; this.catalogs = {}; this.defaults = null; this.agents = undefined; this.delegations = undefined; this.tracesRead = false; }
  /** ¿Ya se pidieron las trazas de este proyecto alguna vez? */
  observed() { return this.tracesRead; }

  extras(): SessionExtras {
    return { providers: this.providers, ...(this.providersError ? { providersError: this.providersError } : {}), catalogs: this.catalogs, defaultPermissionMode: this.defaults };
  }

  /** Respuesta de `chat.models`: se guardan las variantes por modelo (OpenCode las usa como esfuerzo). */
  catalog(provider: ChatProvider, value: unknown) {
    const parsed = variantsSchema.safeParse(value);
    if (!parsed.success) return this.catalogFailed(provider, new Error('El host envió un catálogo de modelos no soportado'));
    const variants: Record<string, string[]> = {};
    for (const item of parsed.data.items) if (item.variants?.length) variants[item.id] = item.variants;
    this.catalogs = { ...this.catalogs, [provider]: { variants } };
  }
  catalogFailed(provider: ChatProvider, error: unknown) { this.catalogs = { ...this.catalogs, [provider]: { error: message(error) } }; }

  /**
   * Una relectura del proyecto: toma los permisos predeterminados del documento del proyecto, lee las trazas de
   * agente (una llamada para todo el proyecto, salvo con `traces: false`) y refresca los proveedores sin esperar por ellos.
   */
  async observe(projectId: string, workspace: Record<string, unknown>, options: { traces?: boolean } = {}) {
    const defaults = defaultsSchema.safeParse(workspace['sessionDefaults']);
    this.defaults = defaults.success ? defaults.data.permissionMode : null;
    const epoch = this.epoch;
    this.readProviders(epoch);
    // Encargos a Phantom por nodo de origen. Sin Phantom en el proyecto el host rechaza: no se publica nada.
    const controllers = this.rpc.request('phantom.controllers', { workspaceId: projectId }).then(value => {
      const byNode = new Map<string, DelegationDocument[]>();
      for (const item of controllersSchema.parse(value).items) {
        const nodeId = item.origin?.nodeId;
        if (item.action !== 'run' || !nodeId || !item.taskId) continue;
        byNode.set(nodeId, [...(byNode.get(nodeId) ?? []), { id: item.id, taskId: item.taskId, status: item.status, ...(item.createdAt ? { createdAt: item.createdAt } : {}), ...(item.endedAt ? { endedAt: item.endedAt } : {}), ...(item.requestedModel ? { model: item.requestedModel } : {}), ...(item.error ? { error: item.error.slice(0, 500) } : {}) }]);
      }
      if (epoch === this.epoch) this.delegations = byNode;
    }).catch(() => { if (epoch === this.epoch) this.delegations = undefined; });
    // Las trazas solo cambian con `agent.traces.changed`: una relectura por otro motivo conserva las leídas.
    if (options.traces === false) { await controllers; return; }
    this.tracesRead = true;
    try {
      const { items } = tracesSchema.parse(await this.rpc.request('agent.traces.list', { workspaceId: projectId }));
      if (epoch !== this.epoch) return;
      const byNode = new Map<string, TraceAgentDocument[]>();
      for (const item of items) {
        if (!item.nodeId) continue;
        const activity = item.currentActivity?.text || item.currentActivity?.tool || undefined;
        const agent: TraceAgentDocument = { id: item.id, status: item.status, ...(item.parentId ? { parentId: item.parentId } : {}), ...(item.name ? { name: item.name } : {}), ...(item.model ? { model: item.model } : {}), ...(item.taskId ? { taskId: item.taskId } : {}), ...(activity ? { activity } : {}) };
        byNode.set(item.nodeId, [...(byNode.get(item.nodeId) ?? []), agent]);
      }
      this.agents = byNode;
    } catch { if (epoch === this.epoch) this.agents = undefined; }
    await controllers;
  }
  side(node: NodeLike): SessionSideDocument { return sideOf(node, this.agents ? this.agents.get(node.id) ?? [] : undefined, this.delegations ? this.delegations.get(node.id) ?? [] : undefined); }

  private readProviders(epoch: number) {
    const now = this.now();
    if (this.providersAt && now - this.providersAt < (this.providersError ? PROVIDERS_RETRY : PROVIDERS_TTL)) return;
    this.providersAt = now;
    void this.rpc.request('providers.list', {}).then(value => {
      if (epoch !== this.epoch) return;
      const list = providersSchema.parse(value).providers;
      const enabled = PROVIDERS.filter(id => list.some(item => item.id === id && item.enabled !== false && (item.status === undefined || item.status === 'available')));
      const same = JSON.stringify(enabled) === JSON.stringify(this.providers) && !this.providersError;
      this.providers = enabled; this.providersError = undefined; this.providersAt = this.now();
      if (!same) this.changed();
    }).catch(error => {
      if (epoch !== this.epoch) return;
      const reason = message(error), same = this.providersError === reason;
      this.providersError = reason; this.providersAt = this.now();
      if (!same) this.changed();
    });
  }

  async action(projectId: string, node: NodeLike, action: SessionAction): Promise<SessionActionResult> {
    const base = { workspaceId: projectId, nodeId: node.id }, update = (patch: Record<string, unknown>) => this.rpc.request('node.update', { workspaceId: projectId, id: node.id, patch });
    switch (action.type) {
      case 'rename': await update({ title: action.title }); return {};
      // `node.update` sustituye `data` entero: se envía el vigente con el cambio. El host conserva los campos reservados del chat.
      case 'archive': await update({ data: { ...node.data, hidden: true } }); return {};
      case 'restore': await update({ data: { ...node.data, hidden: false } }); return {};
      case 'queueSend': await this.rpc.request('chat.queue.send', { ...base, ...(action.id ? { id: action.id } : {}) }); return {};
      case 'queueTake': {
        const taken = z.object({ text: z.string() }).parse(await this.rpc.request('chat.queue.remove', { ...base, id: action.id }));
        return { text: taken.text };
      }
      case 'clear': await this.rpc.request('chat.clear', base); return {};
      case 'compact': {
        // El host responde al terminar de compactar. Un rechazo inmediato (ocupada, cola, sin sesión) se informa;
        // después, el avance y el resultado llegan en `chat.get` (`operation`, `compactions`).
        const work = this.rpc.request('chat.compact', base);
        work.catch(() => {});
        await Promise.race([work, new Promise(resolve => setTimeout(resolve, COMPACT_GRACE))]);
        return {};
      }
      case 'continue': await this.rpc.request('chat.continue', { ...base, summary: action.summary }); return {};
      case 'resetModel': await this.rpc.request('chat.configure', { ...base, model: null }); return {};
      case 'resetEffort': await this.rpc.request('chat.configure', { ...base, reasoning: null }); return {};
    }
  }

  /** Permisos con los que nacen las sesiones del proyecto (`workspace.update`); `null` quita el predeterminado. */
  async setDefaultPermissionMode(projectId: string, mode: PermissionModeId | null) {
    await this.rpc.request('workspace.update', { id: projectId, patch: { sessionDefaults: mode ? { permissionMode: mode } : null } });
    this.defaults = mode;
  }
}
