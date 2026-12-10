import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { HostRpc } from './host-rpc';
import { fromHostNode, hostCreate, hostImage, hostUpdate, readImageFile, type HostNode } from './canvas-objects';
import type { CanvasObjectDocument, CanvasObjectPatch, NewCanvasImage, NewCanvasObject } from '../shared/canvas-objects';
import type { ChatDocument, ChatProvider, ProjectDocument, SessionCommand, SessionDocument, WorkspaceSnapshot } from '../shared/workspace';
import { boxPatch, branchOf, gitRoot, readLayout, recentProjects } from './layout';
import { EMPTY_LAYOUT, layoutPatch, sameCamera, spacePatch, MAIN_SPACE, type Box, type LayoutChange, type ProjectLayout, type SessionPlace, type SpaceDocument } from '../shared/layout';
import { EMPTY_SESSION_EXTRAS, type PermissionModeId, type SessionAction } from '../shared/session';
import { SessionHost } from './session-host';
import { SESSION_PTY_SIZE } from '../shared/worktree-setup';
import { readComments } from './canvas-comments';
import { ChatFeed } from './chat-feed';
import { ContextGuard } from './context-guard';
import { DEFAULT_TITLE_MODEL } from './models-config';
import { chatProviderOf } from './settings';
import { DEFAULT_SESSION_TITLE, proposeTitle, titleRunnerFor, type TitleEngines } from './session-title';
const text = z.string().min(1);
const nodeSchema = z.object({ id: text, title: z.string(), type: text, x: z.number().optional(), y: z.number().optional(), width: z.number().optional(), height: z.number().optional(), data: z.object({ chat: z.object({ provider: z.enum(['claude', 'codex', 'opencode']).nullable().optional() }).passthrough().optional() }).passthrough() }).passthrough();
const workspaceSchema = z.object({ id: text, name: text, canonicalPath: text, nodes: z.array(nodeSchema) }).passthrough();
const stateSchema = z.object({ workspaces: z.array(workspaceSchema) }).passthrough();
/** Un proyecto del host visto como lo lee el layout (nodos con su `data` abierto). */
type HostNodes = { camera?: unknown; spaces?: unknown; nodes: HostNode[] };
const referencePathsSchema = z.array(z.object({ id: text, path: z.string().nullable().optional() }).passthrough());
const messageSchema = z.object({ id: text, role: z.enum(['user', 'assistant']), status: z.enum(['streaming', 'done', 'error', 'stopped']).optional(), parts: z.array(z.record(z.string(), z.unknown())),
  error: z.string().optional(), createdAt: z.string().optional(), usage: z.object({ durationMs: z.number().optional(), costUsd: z.number().optional() }).passthrough().optional() });
const chatSchema = z.object({
  provider: z.enum(['claude', 'codex', 'opencode']), running: z.boolean(), model: z.string().nullable().optional(), reasoning: z.record(z.string(), z.string()).optional(), mode: z.enum(['ask', 'auto', 'full']).optional(), operation: z.string().nullable().optional(),
  meta: z.object({ model: z.string().optional(), contextTokens: z.number().nonnegative().optional(), contextWindow: z.number().positive().optional() }).passthrough().optional(),
  messages: z.array(messageSchema),
  queue: z.array(z.object({ id: text, text: z.string() })),
  // Del registro de cada compactación solo cruza su resultado; `before` y el resumen del proveedor se quedan en el host.
  compactions: z.array(z.object({ id: text, status: z.string(), error: z.string().optional(), startedAt: z.string().optional(), finishedAt: z.string().optional() })).optional(),
});
/** Lo que un evento `chat.update` trae además de los mensajes: los mismos campos, con el mismo esquema que `chat.get`. */
const chatPatchSchema = chatSchema.pick({ running: true, operation: true, meta: true, queue: true, compactions: true }).partial();
/** Lecturas de `chat.get` a la vez. El host atiende 8 por conexión y corta la que acumula 256 en espera. */
const CHAT_READS = 8;
/** Cada cuánto se publica lo que traen los eventos de conversación (unas 30 fotos por segundo como mucho). */
const SESSIONS_SETTLE = 30;
/** Qué hay que releer del host. `all`: todo, sin fiarse de lo guardado. */
interface ReadWork { state: boolean; traces: boolean; all: boolean; chats: Set<string> }
const noWork = (): ReadWork => ({ state: false, traces: false, all: false, chats: new Set() });
const sameJson = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** `chat.models`: el catálogo del proveedor de un chat. Solo se conservan los ids. */
const modelsSchema = z.object({ items: z.array(z.object({ id: text.max(200) }).passthrough()).max(2000) }).passthrough();
/** Un catálogo leído vale 5 min (lo mismo que lo guarda el host); uno fallido se reintenta al minuto. */
const CATALOG_TTL = 5 * 60_000, CATALOG_RETRY = 60_000;
/** Valida una conversación del host (también la del coordinador). */
export const parseChat = (value: unknown): ChatDocument => chatSchema.parse(value);
/** Socket del host actual: `PHANTOM_HOST_SOCKET` o el de su directorio de estado. */
export function hostSocketPath(): string {
  const state = process.env['XDG_STATE_HOME'] || join(homedir(), '.local', 'state');
  return process.env['PHANTOM_HOST_SOCKET'] || join(process.env['PHANTOM_WORKSPACE_HOME'] || join(state, 'phantom-workspace'), 'host.sock');
}
export const sessionCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('send'), text: text.max(2_000_000) }).strict(),
  z.object({ type: z.literal('stop') }).strict(),
  z.object({ type: z.literal('close') }).strict(),
  z.object({ type: z.literal('configure'), change: z.object({ provider: z.enum(['claude', 'codex', 'opencode']).optional(), model: text.max(200).optional(), permissionMode: z.enum(['ask', 'auto', 'full']).optional(), effort: text.max(40).optional() }).strict() }).strict(),
  z.object({ type: z.literal('removeQueued'), id: text.max(200) }).strict(),
  z.object({ type: z.literal('permission'), requestId: text.max(200), decision: z.enum(['allow', 'always', 'deny']) }).strict(),
  z.object({ type: z.literal('question'), requestId: text.max(200), answers: z.record(z.string(), z.string()).nullable() }).strict(),
]);

/** Proyecto y sesiones del host. La conexión nunca posee ni apaga el daemon compartido. */
export class WorkspaceController {
  private readonly rpc: HostRpc;
  private current: WorkspaceSnapshot = { revision: 0, status: { state: 'connecting' }, project: null, sessions: [], models: {}, objects: [], comments: [], layout: EMPTY_LAYOUT, projects: [], extras: EMPTY_SESSION_EXTRAS };
  /** Cámara y espacios del proyecto tal como se leyeron: `workspace.update` sustituye la lista de espacios entera. */
  private view: Pick<ProjectLayout, 'camera' | 'spaces'> = EMPTY_LAYOUT;
  private projectsTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly sessionHost: SessionHost;
  private readonly catalogs = new Map<ChatProvider, { at: number; ok: boolean }>();
  /** Nodos del host tal como se leyeron: `node.update` sustituye `data` entero y hay que partir del vigente. */
  private nodes = new Map<string, HostNode>();
  private imagePaths = new Map<string, string>();
  /** Las escrituras de objetos van de una en una: dos cambios seguidos al mismo nodo no se pisan. */
  private objectQueue: Promise<unknown> = Promise.resolve();
  private epoch = 0;
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private refreshing: Promise<void> | undefined;
  private readRevision = 0;
  /** Lo que los eventos dejaron pendiente de releer; una pasada agrupada lo recoge. */
  private want = noWork();
  /** Las lecturas van de una en una: ninguna publica sobre otra más nueva. */
  private reads: Promise<unknown> = Promise.resolve();
  /** Conversaciones al día con los eventos del host (`chat-feed.ts`); `chat.get` solo para lo que no se sabe. */
  private readonly feed = new ChatFeed({ message: value => messageSchema.parse(value), patch: value => chatPatchSchema.parse(value) });
  /** Curva de contexto y compactación automática al pasar el tope, para cualquier motor (`context-guard.ts`). */
  private readonly guard = new ContextGuard({ compact: id => this.autoCompact(id), changed: () => this.touch() });
  /** Sesiones en el orden de los nodos y su documento publicado: el que no cambia conserva su identidad. */
  private order: string[] = [];
  private readonly docs = new Map<string, SessionDocument>();
  /** `data` del nodo con el que se leyó cada conversación: si cambia (modelo, permisos, carpeta), se relee. */
  private readonly marks = new Map<string, string>();
  /** Conversaciones con `chat.get` en vuelo y las que recibieron un evento entretanto (se releen después). */
  private readonly loading = new Set<string>();
  private readonly touched = new Set<string>();
  private sessionsTimer: ReturnType<typeof setTimeout> | undefined;
  /** La última lectura falló: el siguiente evento relee todo en vez de fiarse de lo guardado. */
  private failed = false;
  private readonly naming = new Set<string>();
  private closed = false;
  private desired: string | undefined;
  /** `titleEngines`: el modelo ligero con el que OpenCode titula sesiones (configurador de modelos). */
  constructor(private readonly publish: (state: WorkspaceSnapshot) => void, private readonly projectChanged: (project: ProjectDocument) => Promise<void>, private readonly titleEngines: () => Promise<TitleEngines> = async () => ({ opencodeModel: DEFAULT_TITLE_MODEL })) {
    this.rpc = new HostRpc(hostSocketPath(), (connected, message) => {
      this.emit({ status: connected ? { state: 'connected' } : { state: 'off', message: message || 'Inicia el host de Phantom Workspace' } });
      // Durante el corte se perdieron eventos: lo guardado no es de fiar y se relee entero.
      if (!connected) this.feed.forgetBases();
      if (connected) {
        if (this.current.project) this.schedule({ all: true });
        else if (this.desired) void this.open(this.desired).catch(error => this.failure(error));
      }
    }, event => {
      // Un cambio que no es de un proyecto concreto (abrir o elegir otro) puede cambiar la lista de recientes.
      if (event['type'] === 'state.changed' && !event['workspaceId']) this.listProjects();
      if (!this.current.project || event['workspaceId'] && event['workspaceId'] !== this.current.project.id) return;
      // La conversación del coordinador (`phantom:<proyecto>`) no es una sesión del lienzo: la lee `coordinator.ts`.
      if (event['type'] === 'chat.update' && typeof event['nodeId'] === 'string' && event['nodeId'].startsWith('phantom:')) return;
      if (event['type'] === 'chat.update') this.chatEvent(event);
      else if (event['type'] === 'state.changed') this.schedule({ state: true });
      else if (event['type'] === 'tool.status' || event['type'] === 'agent.traces.changed') this.schedule({ state: true, traces: true });
    });
    this.sessionHost = new SessionHost(this.rpc, () => this.emit({ extras: this.sessionHost.extras() }));
  }
  snapshot() { return this.current; }
  private emit(change: Partial<WorkspaceSnapshot>) {
    if (this.closed) return;
    this.current = { ...this.current, ...change, revision: this.current.revision + 1 }; this.publish(this.current);
  }
  private failure(error: unknown) { this.emit({ status: { state: 'off', message: error instanceof Error ? error.message : String(error) } }); }
  /**
   * Un `chat.update`: se aplica a la conversación guardada y se publica agrupado, sin pedir nada al host. Solo
   * lo que el evento no puede decir (conversación nueva, reiniciada o de otro proveedor) acaba en un `chat.get`.
   */
  private chatEvent(event: Record<string, unknown>) {
    const id = event['nodeId'];
    if (typeof id !== 'string') return;
    const before = this.feed.get(id), applied = this.feed.apply(event), after = this.feed.get(id);
    // La respuesta de un `chat.get` en vuelo puede ser anterior a este evento: esa conversación se vuelve a leer.
    if (this.loading.has(id)) this.touched.add(id);
    if (applied === 'reload') this.schedule(this.nodes.has(id) ? { chats: [id] } : { state: true, chats: [id] });
    else if (applied === 'changed') this.touch();
    if (applied === 'reload' || !before || !after) return;
    // Lo que los eventos no traen. Una operación (compactar, continuar) puede cambiar el hilo entero: al empezar o
    // acabar se lee esa conversación. Los encargos a Phantom hechos durante el turno salen de
    // `phantom.controllers`, que va con el estado: se lee al acabar el turno.
    if ((before.operation ?? null) !== (after.operation ?? null)) this.schedule({ chats: [id] });
    if (before.running && !after.running) this.schedule({ state: true });
  }
  /** Publica pronto las conversaciones que cambiaron por eventos. */
  private touch() {
    if (this.closed) return;
    this.sessionsTimer ??= setTimeout(() => {
      this.sessionsTimer = undefined;
      if (!this.current.project || this.current.status.state !== 'connected') return;
      const sessions = this.sessionsNow();
      if (sessions.length !== this.current.sessions.length || sessions.some((session, index) => session !== this.current.sessions[index])) this.emit({ sessions });
    }, SESSIONS_SETTLE);
    // Tras una lectura fallida, el siguiente evento relee todo.
    if (this.failed) this.schedule({});
  }
  private schedule(work: { state?: boolean; traces?: boolean; all?: boolean; chats?: Iterable<string> } = { state: true }) {
    this.want.state ||= work.state === true; this.want.traces ||= work.traces === true; this.want.all ||= work.all === true;
    for (const id of work.chats ?? []) this.want.chats.add(id);
    // Lo que una lectura fallida no pudo leer no se da por sabido.
    if (this.failed) { this.failed = false; this.want.all = true; }
    if (this.refreshTimer || this.refreshing || this.closed) return;
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      const next = this.want; this.want = noWork();
      this.refreshing = this.read(next).catch(error => this.failure(error)).finally(() => {
        this.refreshing = undefined;
        if (this.want.state || this.want.traces || this.want.all || this.want.chats.size > 0) this.schedule({});
      });
    }, 50);
  }
  async open(path: string) {
    // Una carpeta sin repositorio se rechaza antes de tocar nada: el proyecto abierto sigue como estaba.
    const root = await gitRoot(path);
    this.desired = path;
    const epoch = ++this.epoch;
    const workspace = workspaceSchema.parse(await this.rpc.request('workspace.open', { path: root }));
    const branch = await branchOf(root);
    if (epoch !== this.epoch || this.closed) return;
    const project = { id: workspace.id, name: workspace.name, path: root, branch };
    this.catalogs.clear(); this.sessionHost.reset();
    this.nodes.clear(); this.imagePaths.clear();
    this.feed.clear(); this.guard.clear(); this.docs.clear(); this.marks.clear(); this.order = []; this.want = noWork(); this.touched.clear(); this.failed = false;
    clearTimeout(this.sessionsTimer); this.sessionsTimer = undefined;
    const layout = readLayout(workspace as HostNodes); this.view = layout;
    this.emit({ project, sessions: [], models: {}, objects: [], comments: [], extras: EMPTY_SESSION_EXTRAS, layout: { ...layout, sessions: {} }, status: { state: 'connected' } });
    await this.projectChanged(project);
    if (epoch === this.epoch) await this.refresh();
    this.listProjects();
  }
  private layoutNow(): ProjectLayout { return readLayout({ ...this.view, nodes: [...this.nodes.values()] }); }
  /** Relee los proyectos del host (todos) y su rama; si falla, la lista anterior sigue valiendo. */
  private listProjects() {
    if (this.projectsTimer || this.closed) return;
    this.projectsTimer = setTimeout(() => {
      this.projectsTimer = undefined;
      void (async () => {
        const projects = await recentProjects(await this.rpc.request('state.get'), this.current.project?.id);
        if (!this.closed && JSON.stringify(projects) !== JSON.stringify(this.current.projects)) this.emit({ projects });
      })().catch(() => {});
    }, 300);
  }
  /** Carpeta de un proyecto que el host listó: el renderer solo nombra ids. */
  projectPath(id: string): string | undefined { return this.current.projects.find(project => project.id === id)?.path; }
  private selected() {
    if (this.current.status.state !== 'connected' || !this.current.project) throw new Error('Abre un proyecto con el host conectado');
    return this.current.project;
  }
  /** Relee el proyecto entero: estado, trazas y todas las conversaciones. Es lo que se hace al abrir y al reconectar. */
  refresh(): Promise<void> { return this.read({ ...noWork(), all: true }); }
  /** Encola una lectura detrás de las que haya en curso. */
  private read(work: ReadWork): Promise<void> {
    const run = () => this.readNow(work);
    const next = this.reads.then(run, run); this.reads = next.catch(() => {});
    return next;
  }
  /**
   * Una lectura del host, solo de lo pedido: `state.get` (una llamada), las trazas si cambiaron y `chat.get` de
   * las conversaciones que no se conocen, cuyo nodo cambió o que un evento no pudo aplicar. Lo demás sale de lo
   * guardado, que los eventos `chat.update` mantienen al día.
   */
  private async readNow(work: ReadWork) {
    const project = this.current.project, epoch = this.epoch, revision = ++this.readRevision;
    if (!project) return;
    let wanted: string[] = [];
    try {
      const whole = work.all || work.state || work.traces;
      let workspace: z.infer<typeof workspaceSchema> | undefined, nodes: HostNode[] | undefined;
      if (whole) {
        const state = stateSchema.parse(await this.rpc.request('state.get', { workspaceId: project.id }));
        workspace = state.workspaces.find(item => item.id === project.id);
        if (!workspace) throw new Error('El proyecto ya no está disponible en el host');
        nodes = workspace.nodes as HostNode[];
        wanted = workspace.nodes.filter(node => node.data.chat?.provider && (work.all || work.chats.has(node.id) || !this.feed.has(node.id) || this.marks.get(node.id) !== JSON.stringify(node.data))).map(node => node.id);
      } else wanted = [...work.chats].filter(id => this.order.includes(id));
      for (const id of wanted) { this.loading.add(id); this.touched.delete(id); }
      const chats = new Map<string, ChatDocument>();
      let next = 0;
      const reader = async () => {
        while (next < wanted.length) {
          const id = wanted[next++]!;
          chats.set(id, chatSchema.parse(await this.rpc.request('chat.get', { workspaceId: project.id, nodeId: id })));
        }
      };
      await Promise.all(Array.from({ length: Math.min(CHAT_READS, wanted.length) }, reader));
      const paths = new Map<string, string>();
      if (workspace && nodes) {
        await this.sessionHost.observe(project.id, workspace, { traces: work.all || work.traces || !this.sessionHost.observed() });
        if (nodes.some(node => node.type === 'reference' && node.data['kind'] === 'image')) {
          for (const reference of referencePathsSchema.parse(await this.rpc.request('reference.list', { workspaceId: project.id }))) if (reference.path) paths.set(reference.id, reference.path);
        }
      }
      if (epoch !== this.epoch || this.closed) return;
      for (const [id, chat] of chats) {
        this.feed.load(id, chat);
        // Llegó un evento mientras se leía: la respuesta pudo salir antes que él.
        if (this.touched.delete(id)) this.want.chats.add(id);
      }
      // Una escritura de objeto llegó entretanto: esta foto de nodos trae la caja vieja y se vuelve a pedir.
      if (workspace && nodes && revision !== this.readRevision) { this.want.state = true; this.want.traces ||= work.traces; workspace = undefined; }
      if (workspace && nodes) {
        const sessionIds = workspace.nodes.filter(node => node.data.chat?.provider).map(node => node.id), known = new Set(sessionIds);
        for (const node of workspace.nodes) if (chats.has(node.id)) this.marks.set(node.id, JSON.stringify(node.data));
        for (const id of this.feed.ids()) if (!known.has(id)) { this.feed.drop(id); this.docs.delete(id); this.marks.delete(id); }
        this.order = sessionIds;
        this.nodes = new Map(nodes.map(node => [node.id, node])); this.imagePaths = paths;
        const layout = readLayout(workspace as HostNodes); this.view = layout;
        const renamed = workspace.name !== project.name && this.current.project?.id === project.id;
        const sessions = this.sessionsNow();
        this.emit({ ...(renamed ? { project: { ...project, name: workspace.name } } : {}), sessions, objects: this.objectsNow(), comments: readComments((workspace as { comments?: unknown }).comments), extras: this.sessionHost.extras(), layout, status: { state: 'connected' } }); this.readModels(sessions);
        if (renamed) this.listProjects();
      } else this.emit({ sessions: this.sessionsNow(), status: { state: 'connected' } });
    } catch (error) {
      if (epoch === this.epoch) this.failed = true;
      throw error;
    } finally {
      // Hasta aquí, y no solo hasta que contesta `chat.get`: un evento que llegue entre la respuesta y su carga
      // quedaría pisado por ella sin que nadie lo vuelva a pedir.
      for (const id of wanted) this.loading.delete(id);
    }
  }
  /** Los documentos de sesión con lo guardado. El que no cambió es el mismo objeto de la foto anterior. */
  private sessionsNow(): SessionDocument[] {
    const sessions: SessionDocument[] = [];
    for (const id of this.order) {
      const node = this.nodes.get(id), chat = this.feed.get(id);
      if (!node || !chat) continue;
      const before = this.docs.get(id), side = this.sessionHost.side(node), context = this.guard.observe(id, chat);
      const doc = before && before.chat === chat && before.title === node.title && before.context === context && sameJson(before.side, side) ? before : { id, title: node.title, chat, side, ...(context ? { context } : {}) };
      this.docs.set(id, doc); sessions.push(doc);
    }
    return sessions;
  }
  private objectsNow(): CanvasObjectDocument[] {
    return [...this.nodes.values()].flatMap(node => fromHostNode(node, this.imagePaths) ?? []);
  }
  /** Una escritura de objeto: en cola, descarta la lectura en vuelo (traería la caja vieja) y publica el resultado. */
  private write<T>(work: (project: ProjectDocument) => Promise<T>): Promise<T> {
    const run = async () => {
      const project = this.selected(), epoch = this.epoch;
      const value = await work(project);
      if (epoch !== this.epoch) throw new Error('El proyecto cambió; el objeto se conserva en su proyecto original');
      ++this.readRevision; this.emit({ objects: this.objectsNow(), layout: this.layoutNow() }); this.schedule();
      return value;
    };
    const next = this.objectQueue.then(run, run); this.objectQueue = next.catch(() => {});
    return next;
  }
  private owner(id: string | null | undefined) {
    if (id && !this.current.sessions.some(session => session.id === id)) throw new Error('La sesión no pertenece al proyecto abierto');
  }
  private document(node: HostNode): CanvasObjectDocument {
    const doc = fromHostNode(node, this.imagePaths);
    if (!doc) throw new Error('El host devolvió un nodo que no es un objeto del lienzo');
    return doc;
  }
  createObject(input: NewCanvasObject): Promise<CanvasObjectDocument> {
    return this.write(async project => {
      if (input.kind === 'note') this.owner(input.owner);
      const node = nodeSchema.parse(await this.rpc.request('node.create', { workspaceId: project.id, ...hostCreate(input, new Date().toISOString()) })) as HostNode;
      this.nodes.set(node.id, node);
      return this.document(node);
    });
  }
  addImage(input: NewCanvasImage): Promise<CanvasObjectDocument> {
    return this.write(async project => {
      this.owner(input.owner);
      const { add, extra } = hostImage(input, new Date().toISOString());
      const created = nodeSchema.parse(await this.rpc.request('reference.add', { workspaceId: project.id, ...add })) as HostNode;
      this.nodes.set(created.id, created);
      const node = nodeSchema.parse(await this.rpc.request('node.update', { workspaceId: project.id, id: created.id, patch: { data: { ...created.data, ...extra } } })) as HostNode;
      this.nodes.set(node.id, node);
      for (const reference of referencePathsSchema.parse(await this.rpc.request('reference.list', { workspaceId: project.id }))) if (reference.path) this.imagePaths.set(reference.id, reference.path);
      return this.document(node);
    });
  }
  updateObject(id: string, change: CanvasObjectPatch): Promise<CanvasObjectDocument> {
    return this.write(async project => {
      const current = this.nodes.get(id);
      if (!current) throw new Error('El objeto no pertenece al proyecto abierto');
      this.owner(change.owner);
      const { patch } = hostUpdate(current, change, new Date().toISOString());
      if (Object.keys(patch).length === 0) return this.document(current);
      const node = nodeSchema.parse(await this.rpc.request('node.update', { workspaceId: project.id, id, patch })) as HostNode;
      this.nodes.set(node.id, node);
      return this.document(node);
    });
  }
  removeObject(id: string): Promise<void> {
    return this.write(async project => {
      const current = this.nodes.get(id);
      if (!current || !fromHostNode(current)) throw new Error('El objeto no pertenece al proyecto abierto');
      await this.rpc.request('node.remove', { workspaceId: project.id, id });
      this.nodes.delete(id); this.imagePaths.delete(id);
    });
  }
  async readImage(id: string): Promise<{ bytes: Uint8Array; mime: string }> {
    this.selected();
    const node = this.nodes.get(id), doc = node ? fromHostNode(node, this.imagePaths) : null;
    if (doc?.kind !== 'image' || !doc.path) throw new Error('La imagen no pertenece al proyecto abierto');
    return { bytes: await readImageFile(doc.path), mime: doc.mime };
  }
  /**
   * Catálogo de modelos por proveedor, con `chat.models` de una de sus sesiones. No frena la foto de sesiones
   * (Codex y OpenCode lanzan su CLI para listarlo) y un fallo deja al proveedor sin lista: no se inventa.
   */
  private readModels(sessions: SessionDocument[]) {
    const project = this.current.project, epoch = this.epoch, now = Date.now();
    if (!project) return;
    for (const session of sessions) {
      const provider = session.chat.provider, known = this.catalogs.get(provider);
      if (known && now - known.at < (known.ok ? CATALOG_TTL : CATALOG_RETRY)) continue;
      this.catalogs.set(provider, { at: now, ok: known?.ok ?? false });
      void this.rpc.request('chat.models', { workspaceId: project.id, nodeId: session.id }).then(value => {
        if (epoch !== this.epoch || this.closed) return;
        const ids = [...new Set(modelsSchema.parse(value).items.map(item => item.id))];
        this.catalogs.set(provider, { at: Date.now(), ok: true }); this.sessionHost.catalog(provider, value);
        this.emit({ models: { ...this.current.models, [provider]: ids }, extras: this.sessionHost.extras() });
      }).catch(error => {
        if (epoch !== this.epoch || this.closed) return;
        this.catalogs.set(provider, { at: Date.now(), ok: false }); this.sessionHost.catalogFailed(provider, error);
        const { [provider]: _gone, ...models } = this.current.models; this.emit({ models, extras: this.sessionHost.extras() });
      });
    }
  }
  /**
   * El nodo `id` del proyecto abierto. Una terminal recién creada la conoce antes `TerminalController` (y la mesa,
   * por su canal) que esta foto, que se relee con retraso tras `state.changed`: antes de darla por ajena se relee.
   */
  private async known(id: string): Promise<HostNode | undefined> {
    if (!this.nodes.has(id)) await this.read({ ...noWork(), state: true });
    return this.nodes.get(id);
  }
  /** Mueve o redimensiona una sesión o una terminal: su caja es la del nodo del host, la misma que ve la app anterior. */
  moveSession(id: string, box: Partial<Box>): Promise<void> {
    return this.write(async project => {
      const current = await this.known(id);
      if (!current || current.type !== 'terminal') throw new Error('La sesión no pertenece al proyecto abierto');
      const patch = boxPatch(current, box);
      if (Object.keys(patch).length === 0) return;
      const node = nodeSchema.parse(await this.rpc.request('node.update', { workspaceId: project.id, id, patch })) as HostNode;
      this.nodes.set(node.id, node);
    });
  }
  /** Cámara, espacios y nombre del proyecto `projectId`, que debe ser el abierto (`workspace.update`). Devuelve el espacio creado o renombrado. */
  changeLayout(projectId: string, change: LayoutChange): Promise<SpaceDocument | undefined> {
    return this.write(async project => {
      // Una cámara que se guarda con retraso no debe caer en el proyecto al que se cambió entretanto.
      if (project.id !== projectId) throw new Error('El proyecto cambió; el cambio no se guardó');
      if (change.type === 'camera') {
        const saved = change.spaceId === MAIN_SPACE ? this.view.camera : this.view.spaces.find(space => space.id === change.spaceId)?.camera;
        if (saved && sameCamera(saved, change.camera)) return undefined;
      }
      const { patch, space } = layoutPatch(this.view, change, randomUUID);
      // Antes de borrar un espacio, lo que tiene dentro pasa al principal: si algo falla, el espacio sigue ahí y nada se pierde.
      if (change.type === 'space-remove') await this.moveNodes(project.id, [...this.nodes.values()].filter(node => node.data['spaceId'] === change.id).map(node => node.id), MAIN_SPACE, false);
      if (change.type === 'nodes-space') { await this.moveNodes(project.id, change.ids, change.spaceId); return undefined; }
      const saved = workspaceSchema.parse(await this.rpc.request('workspace.update', { id: project.id, patch }));
      this.view = readLayout(saved as HostNodes);
      if (patch.name !== undefined && this.current.project?.id === project.id) { this.current = { ...this.current, project: { ...this.current.project, name: saved.name } }; this.listProjects(); }
      return space;
    });
  }
  /** Cambia el espacio de sesiones y objetos del proyecto abierto (`data.spaceId` del nodo), conservando el resto de `data`. */
  private async moveNodes(projectId: string, ids: readonly string[], spaceId: string, known = true) {
    for (const id of ids) {
      const current = await this.known(id);
      if (!current || known && !(fromHostNode(current) || this.current.sessions.some(session => session.id === id))) throw new Error('Eso no pertenece al proyecto abierto');
      const data = spacePatch(current.data, spaceId);
      if (!data) continue;
      const node = nodeSchema.parse(await this.rpc.request('node.update', { workspaceId: projectId, id, patch: { data } })) as HostNode;
      this.nodes.set(node.id, node);
    }
  }
  /**
   * Proveedor de una sesión nueva sin proveedor pedido: el motor de chats de los ajustes del host si está habilitado;
   * si no, el primer proveedor habilitado. Sin lectura del host, Claude (lo que hacía siempre).
   */
  private async defaultProvider(): Promise<ChatProvider> {
    try { return chatProviderOf(await this.rpc.request('state.get')); } catch { return 'claude'; }
  }
  async createSession(title: string, place?: SessionPlace, requested?: ChatProvider): Promise<SessionDocument> {
    const project = this.selected(), epoch = this.epoch;
    const provider = requested ?? await this.defaultProvider();
    if (place?.spaceId && !this.view.spaces.some(space => space.id === place.spaceId)) throw new Error('Ese espacio ya no existe en el proyecto');
    const box = place ? { x: Math.round(place.x), y: Math.round(place.y), width: Math.round(place.width), height: Math.round(place.height) } : {};
    const node = nodeSchema.parse(await this.rpc.request('node.create', { workspaceId: project.id, type: 'terminal', title, ...box, data: { chat: { provider }, ...(place?.spaceId ? { spaceId: place.spaceId } : {}) } }));
    // Como la app anterior: el host solo da worktree y rama propios en `terminal.create` (no hay orden que los
    // reserve sin PTY). Se espera: un mensaje enviado antes correría en la carpeta del proyecto. Si falla, el
    // host deja el motivo en el nodo (`launchError`) y la mesa lo enseña con reintentar (`worktree-setup.ts`).
    await this.rpc.request('terminal.create', { workspaceId: project.id, nodeId: node.id, ...SESSION_PTY_SIZE }).catch(() => {});
    const chat = chatSchema.parse(await this.rpc.request('chat.get', { workspaceId: project.id, nodeId: node.id }));
    if (epoch !== this.epoch) throw new Error('El proyecto cambió; la sesión creada se conserva en su proyecto original');
    await this.read({ ...noWork(), state: true, chats: new Set([node.id]) }); return { id: node.id, title: node.title, chat };
  }
  /**
   * El primer mensaje de una sesión que aún se llama «Nueva sesión» le da nombre (`claude -p`, en segundo plano).
   * Una vez por sesión y por arranque; si entretanto la renombraste, no se toca. Un fallo deja el nombre como está.
   */
  private nameSession(id: string, message: string) {
    const session = this.current.sessions.find(item => item.id === id);
    if (!session || session.title !== DEFAULT_SESSION_TITLE || this.naming.has(id) || !message.trim()) return;
    this.naming.add(id);
    const epoch = this.epoch, projectId = this.selected().id;
    const provider = session.chat.provider;
    void this.titleEngines().then(engines => proposeTitle(message, titleRunnerFor(provider, engines))).then(async title => {
      if (epoch !== this.epoch || this.current.sessions.find(item => item.id === id)?.title !== DEFAULT_SESSION_TITLE) return;
      await this.rpc.request('node.update', { workspaceId: projectId, id, patch: { title } });
    }).catch(error => console.warn(`No se pudo nombrar la sesión ${id}:`, error instanceof Error ? error.message : error));
  }
  async command(id: string, command: SessionCommand) {
    const project = this.selected();
    if (!this.current.sessions.some(session => session.id === id)) throw new Error('La sesión no pertenece al proyecto abierto');
    const base = { workspaceId: project.id, nodeId: id };
    if (command.type === 'send') { await this.rpc.request('chat.send', { ...base, text: command.text }); this.nameSession(id, command.text); }
    else if (command.type === 'stop') await this.rpc.request('chat.stop', base);
    // `terminal.close` y no `node.remove`: termina antes el PTY que acompaña al worktree (con él en marcha el host
    // rechaza quitar el nodo) y libera la copia y la rama solo si no se pierde nada.
    else if (command.type === 'close') await this.rpc.request('terminal.close', { workspaceId: project.id, nodeId: id });
    else if (command.type === 'configure') {
      const { effort, ...change } = command.change;
      await this.rpc.request('chat.configure', { ...base, ...change, ...(effort ? { reasoning: effort } : {}) });
    }
    else if (command.type === 'removeQueued') await this.rpc.request('chat.queue.remove', { ...base, id: command.id });
    else if (command.type === 'permission') await this.rpc.request('chat.permission.answer', { ...base, requestId: command.requestId, decision: command.decision });
    else await this.rpc.request('chat.question.answer', { ...base, requestId: command.requestId, answers: command.answers });
    // La orden se confirma con el estado nuevo: el del proyecto y el de esta conversación, no el de todas.
    await this.read({ ...noWork(), state: true, chats: new Set([id]) });
  }
  /** Órdenes de sesión fuera del turno (renombrar, archivar, cola, contexto): las traduce `session-host.ts`. */
  async sessionAction(id: string, action: SessionAction) {
    const project = this.selected(), node = this.nodes.get(id);
    if (!node || !this.current.sessions.some(session => session.id === id)) throw new Error('La sesión no pertenece al proyecto abierto');
    try { return await this.sessionHost.action(project.id, node, action); } finally { await this.read({ ...noWork(), state: true, chats: new Set([id]) }); }
  }
  /** La compactación que pide el tope de contexto: la misma orden que el botón, sin pasar por la ventana. */
  private async autoCompact(id: string) {
    const project = this.current.project, node = this.nodes.get(id);
    if (!project || !node) throw new Error('La sesión ya no está en el proyecto abierto');
    await this.sessionHost.action(project.id, node, { type: 'compact' });
    this.schedule({ chats: [id] });
  }
  async setDefaultPermissionMode(mode: PermissionModeId | null) {
    await this.sessionHost.setDefaultPermissionMode(this.selected().id, mode); await this.read({ ...noWork(), state: true });
  }
  /**
   * Enlace para los módulos del main que actúan sobre el proyecto abierto (la revisión de sesiones): el mismo
   * socket y el mismo proyecto, sin dar acceso al resto del controlador.
   */
  link() {
    return {
      request: (method: string, payload: Record<string, unknown>, timeoutMs?: number) => this.rpc.request(method, payload, timeoutMs),
      project: () => this.selected(),
      node: (id: string) => this.nodes.get(id),
      session: (id: string) => this.current.sessions.find(session => session.id === id),
      comments: () => this.current.comments,
    };
  }
  async runTask(id: string) { await this.controlTask({ id, action: 'run' }); }
  /** Una orden de `phantom.control` ya validada (`task-actions.ts`): el host la ejecuta con su política y su controlador. */
  async controlTask(order: { id: string; action: string; reason?: string }) {
    const project = this.selected();
    await this.rpc.request('phantom.control', { workspaceId: project.id, ...order });
  }
  close() { this.closed = true; ++this.epoch; clearTimeout(this.refreshTimer); clearTimeout(this.sessionsTimer); clearTimeout(this.projectsTimer); this.rpc.close(); }
}
