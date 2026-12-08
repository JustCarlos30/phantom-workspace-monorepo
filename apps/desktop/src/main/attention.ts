/**
 * Lo que espera a Carlos en todos los proyectos del host, no solo en el abierto: permisos y preguntas de las
 * conversaciones, terminales que piden permiso, están bloqueadas o esperan revisión, y las tareas que el host
 * dejó en su feed para el operador. Solo lee (`state.get`, `terminal.list`, `chat.get`, `global.feed`).
 * Los textos del host son datos: se recortan y se muestran, nunca se interpretan.
 */
import { z } from 'zod';
import type { AttentionItem, AttentionSnapshot } from '../shared/coordinator';
import type { HostStatus } from '../shared/workspace';

const text = z.string().min(1);
const provider = z.enum(['claude', 'codex', 'opencode']);
const nodeSchema = z.object({
  id: text, title: z.string(), type: text,
  data: z.object({
    chat: z.object({ provider: provider.nullable().optional() }).passthrough().optional(),
    agent: z.object({ status: z.string().optional(), step: z.string().optional(), updatedAt: z.string().optional() }).passthrough().optional(),
  }).passthrough(),
}).passthrough();
const stateSchema = z.object({ workspaces: z.array(z.object({ id: text, name: text, nodes: z.array(nodeSchema) }).passthrough()) }).passthrough();
const terminalSchema = z.object({
  id: text, nodeId: z.string().nullable().optional(), status: z.string(),
  screenState: z.string().nullable().optional(), screenReason: z.string().nullable().optional(),
  permission: z.object({ tool: z.string().optional(), detail: z.string().optional(), at: z.union([z.string(), z.number()]).optional() }).passthrough().nullable().optional(),
}).passthrough();
const chatSchema = z.object({
  running: z.boolean(),
  messages: z.array(z.object({ role: z.string(), parts: z.array(z.record(z.string(), z.unknown())) }).passthrough()),
}).passthrough();
const feedSchema = z.object({
  items: z.array(z.object({ id: text, workspaceId: text, title: z.string().optional(), entityId: z.string().optional(), reason: z.string().optional(), at: z.string().optional() }).passthrough()),
}).passthrough();

export type HostState = z.infer<typeof stateSchema>;
export type HostTerminal = z.infer<typeof terminalSchema>;
export type HostChat = z.infer<typeof chatSchema>;
export type HostFeed = z.infer<typeof feedSchema>;

const INVISIBLE = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]', 'g');
/** Texto del host listo para enseñar: sin caracteres de control y acotado. */
export const clean = (value: unknown, max = 160): string => {
  const out = String(value ?? '').replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim();
  return out.length > max ? `${out.slice(0, max - 1)}…` : out;
};
const iso = (value: unknown): string | undefined => {
  const date = typeof value === 'number' || typeof value === 'string' ? new Date(value) : undefined;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : undefined;
};

/** Lo que pide una conversación: su primera decisión pendiente, solo mientras el turno sigue vivo. */
function chatAsk(chat: HostChat): Pick<AttentionItem, 'kind' | 'ask'> | undefined {
  if (!chat.running) return undefined;
  const last = chat.messages.findLast(message => message.role === 'assistant');
  for (const part of last?.parts ?? []) {
    if (part['status'] !== 'pending') continue;
    if (part['type'] === 'permission') return { kind: 'permission', ask: clean(`${clean(part['tool'], 40)}: ${clean(part['detail'] || part['reason'], 120)}`) };
    if (part['type'] === 'question') {
      const [first] = Array.isArray(part['questions']) ? part['questions'] as Record<string, unknown>[] : [];
      return { kind: 'question', ask: clean(first?.['question'] || 'Te hace una pregunta') };
    }
  }
  return undefined;
}

/** Lo que pide una terminal viva. Una terminal perdida o cerrada no avisa: su estado ya no es de fiar. */
function terminalAsk(terminal: HostTerminal | undefined, agent: z.infer<typeof nodeSchema>['data']['agent']): Pick<AttentionItem, 'kind' | 'ask' | 'notice' | 'at'> | undefined {
  if (terminal?.status !== 'running') return undefined;
  if (terminal.permission) return { kind: 'permission', notice: 'interrupt', ask: clean(`${clean(terminal.permission.tool || 'Permiso', 40)}: ${clean(terminal.permission.detail, 120)}`), at: iso(terminal.permission.at) };
  if (terminal.screenState === 'awaiting_approval') return { kind: 'permission', notice: 'interrupt', ask: terminal.screenReason === 'trust' ? 'Pide confiar en la carpeta' : 'Pide un permiso en la terminal' };
  if (agent?.status === 'blocked') return { kind: 'blocked', notice: 'interrupt', ask: clean(agent.step || 'Se bloqueó y te necesita'), at: iso(agent.updatedAt) };
  if (agent?.status === 'review') return { kind: 'review', notice: 'waits', ask: clean(agent.step || 'Terminó y espera tu revisión'), at: iso(agent.updatedAt) };
  return undefined;
}

export interface AttentionInput {
  state: HostState;
  /** Sesiones de terminal por proyecto. */
  terminals: ReadonlyMap<string, readonly HostTerminal[]>;
  /** Conversaciones por id de nodo. */
  chats: ReadonlyMap<string, HostChat>;
  feed: HostFeed;
}

/** De las lecturas del host a los avisos: función pura, una fila por sesión o terminal y una por proyecto para el feed. */
export function deriveAttention({ state, terminals, chats, feed }: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const workspace of state.workspaces) {
    const project = { projectId: workspace.id, projectName: clean(workspace.name, 60) };
    const sessions = terminals.get(workspace.id) ?? [];
    for (const node of workspace.nodes) {
      if (node.type !== 'terminal') continue;
      const title = clean(node.title || 'Sin título', 80);
      const chatProvider = node.data.chat?.provider;
      if (chatProvider) {
        const chat = chats.get(node.id), ask = chat && chatAsk(chat);
        if (ask) items.push({ id: `chat:${node.id}`, ...project, nodeId: node.id, source: 'chat', notice: 'interrupt', title, provider: chatProvider, ...ask });
        continue;
      }
      const ask = terminalAsk(sessions.find(session => session.nodeId === node.id), node.data.agent);
      if (ask) items.push({ id: `terminal:${node.id}`, ...project, nodeId: node.id, source: 'terminal', title, ...ask });
    }
    const open = feed.items.filter(item => item.workspaceId === workspace.id);
    const latest = open.reduce<typeof open[number] | undefined>((best, item) => !best || (item.at ?? '') > (best.at ?? '') ? item : best, undefined);
    if (latest) items.push({
      id: `feed:${workspace.id}`, ...project, source: 'feed', kind: 'blocked', notice: 'waits',
      title: open.length === 1 ? clean(latest.title || latest.entityId || 'Tarea sin atender', 80) : `${open.length} tareas sin atender`,
      ask: clean(latest.reason || 'El host la dejó para ti'), at: iso(latest.at),
    });
  }
  return [...items.filter(item => item.notice === 'interrupt'), ...items.filter(item => item.notice !== 'interrupt')];
}

export interface AttentionRpc {
  request(method: string, payload?: Record<string, unknown>): Promise<unknown>;
}

const SETTLE_MS = 400;

/**
 * Mantiene la lista al día sin releer todo: cada evento del host ensucia solo su parte y una pasada agrupada
 * relee lo sucio. Una conversación que transmite se relee como mucho una vez por pasada.
 */
export class AttentionController {
  private current: AttentionSnapshot = { revision: 0, status: { state: 'connecting' }, projects: [], items: [] };
  private state: HostState = { workspaces: [] };
  private readonly terminals = new Map<string, HostTerminal[]>();
  private readonly chats = new Map<string, HostChat>();
  private feed: HostFeed = { items: [] };
  private dirty = { state: true, feed: true, workspaces: new Set<string>(), chats: new Set<string>() };
  private timer: ReturnType<typeof setTimeout> | undefined;
  private scanning = false;
  private closed = false;
  private connected = false;
  constructor(private readonly rpc: AttentionRpc, private readonly publish: (snapshot: AttentionSnapshot) => void, private readonly settleMs = SETTLE_MS) {}

  snapshot() { return this.current; }
  /** Ruta de un proyecto conocido: el renderer solo nombra ids. */
  pathOf(projectId: string): string | undefined {
    const workspace = this.state.workspaces.find(item => item.id === projectId) as { canonicalPath?: unknown } | undefined;
    return typeof workspace?.canonicalPath === 'string' ? workspace.canonicalPath : undefined;
  }
  private emit(change: Partial<AttentionSnapshot>) {
    if (this.closed) return;
    const next = { ...this.current, ...change };
    if (JSON.stringify({ ...next, revision: 0 }) === JSON.stringify({ ...this.current, revision: 0 })) return;
    this.current = { ...next, revision: this.current.revision + 1 }; this.publish(this.current);
  }
  connection(connected: boolean, message?: string) {
    this.connected = connected;
    if (!connected) { this.emit({ status: { state: 'off', message: message || 'Host sin conexión' }, items: [] }); return; }
    // Tras un corte nada de lo leído es de fiar: se relee todo.
    this.chats.clear(); this.terminals.clear();
    this.dirty.state = true; this.dirty.feed = true; this.schedule();
  }
  event(event: Record<string, unknown>) {
    const type = String(event['type']), workspaceId = typeof event['workspaceId'] === 'string' ? event['workspaceId'] : undefined;
    if (type === 'chat.update' && typeof event['nodeId'] === 'string') this.dirty.chats.add(event['nodeId']);
    else if (type === 'session.changed' || type === 'terminal.exit') { if (workspaceId) this.dirty.workspaces.add(workspaceId); else this.dirty.state = true; }
    else if (type === 'state.changed') { this.dirty.state = true; if (workspaceId) this.dirty.workspaces.add(workspaceId); }
    else if (type === 'global.feed.changed') this.dirty.feed = true;
    else return;
    this.schedule();
  }
  private schedule() {
    if (this.timer || this.scanning || this.closed || !this.connected) return;
    this.timer = setTimeout(() => { this.timer = undefined; void this.scan(); }, this.settleMs);
  }
  private async scan() {
    this.scanning = true;
    const work = this.dirty;
    this.dirty = { state: false, feed: false, workspaces: new Set(), chats: new Set() };
    try {
      if (work.state) {
        this.state = stateSchema.parse(await this.rpc.request('state.get'));
        const nodes = new Set(this.state.workspaces.flatMap(workspace => workspace.nodes.map(node => node.id)));
        for (const id of this.chats.keys()) if (!nodes.has(id)) this.chats.delete(id);
        for (const id of this.terminals.keys()) if (!this.state.workspaces.some(workspace => workspace.id === id)) this.terminals.delete(id);
        for (const workspace of this.state.workspaces) {
          if (!this.terminals.has(workspace.id)) work.workspaces.add(workspace.id);
          for (const node of workspace.nodes) if (node.data.chat?.provider && !this.chats.has(node.id)) work.chats.add(node.id);
        }
      }
      if (work.feed) {
        // El feed es del host completo; uno antiguo que no lo ofrezca no impide los demás avisos.
        try { this.feed = feedSchema.parse(await this.rpc.request('global.feed')); } catch { this.feed = { items: [] }; }
      }
      for (const workspaceId of work.workspaces) {
        const workspace = this.state.workspaces.find(item => item.id === workspaceId);
        if (!workspace?.nodes.some(node => node.type === 'terminal' && !node.data.chat?.provider)) { this.terminals.delete(workspaceId); continue; }
        this.terminals.set(workspaceId, z.array(terminalSchema).parse(await this.rpc.request('terminal.list', { workspaceId })));
      }
      for (const nodeId of work.chats) {
        const workspace = this.state.workspaces.find(item => item.nodes.some(node => node.id === nodeId && node.data.chat?.provider));
        if (!workspace) { this.chats.delete(nodeId); continue; }
        this.chats.set(nodeId, chatSchema.parse(await this.rpc.request('chat.get', { workspaceId: workspace.id, nodeId })));
      }
      const status: HostStatus = { state: 'connected' };
      this.emit({ status, projects: this.state.workspaces.map(workspace => ({ id: workspace.id, name: clean(workspace.name, 60) })), items: deriveAttention({ state: this.state, terminals: this.terminals, chats: this.chats, feed: this.feed }) });
    } catch (error) {
      // Lo que no se leyó vuelve a quedar pendiente; el aviso viejo no se presenta como vigente.
      this.dirty.state ||= work.state; this.dirty.feed ||= work.feed;
      for (const id of work.workspaces) this.dirty.workspaces.add(id);
      for (const id of work.chats) this.dirty.chats.add(id);
      this.emit({ status: { state: 'off', message: error instanceof Error ? error.message : String(error) }, items: [] });
    } finally {
      this.scanning = false;
      if (this.dirty.state || this.dirty.feed || this.dirty.workspaces.size || this.dirty.chats.size) {
        if (this.current.status.state === 'connected') this.schedule();
        else if (!this.timer && !this.closed && this.connected) this.timer = setTimeout(() => { this.timer = undefined; void this.scan(); }, Math.max(this.settleMs, 2000));
      }
    }
  }
  close() { this.closed = true; clearTimeout(this.timer); }
}
