/**
 * Copia de trabajo e instalación de dependencias de los nodos del proyecto abierto. Todo es del host: el
 * worktree y la rama los crea `terminal.create`, y la instalación (`terminal.setup`: clonar `node_modules` o
 * `npm ci`) la lanza él mismo al terminar. El main solo lee en qué está cada nodo, lo publica para que la mesa
 * lo enseñe y traduce «reintentar» a la orden que toca. No instala nada ni lanza procesos.
 * Diseño: docs/arquitectura/sesion-worktree.md.
 */
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { SESSION_PTY_SIZE, SETUP_TEXT_LIMIT, setupReason, setupTail, type WorktreeSetupDocument, type WorktreeSetupSnapshot } from '../shared/worktree-setup';

const text = z.string().min(1);
const nodeSchema = z.object({ id: text, type: text, data: z.record(z.string(), z.unknown()) }).passthrough();
const stateSchema = z.object({ workspaces: z.array(z.object({ id: text, nodes: z.array(nodeSchema) }).passthrough()) }).passthrough();
const setupSchema = z.object({ status: z.string(), output: z.string().optional(), error: z.string().optional() }).passthrough();
const sessionSchema = z.object({ id: text, nodeId: z.string().nullable().optional(), status: z.string(), worktree: z.unknown().optional(), setup: setupSchema.nullable().optional() }).passthrough();

type HostNode = z.infer<typeof nodeSchema>;
type HostSession = z.infer<typeof sessionSchema>;
type HostSetup = z.infer<typeof setupSchema>;

const WORKING = ['queued', 'checking', 'installing'];
const FAILED = ['failed', 'cancelled'];
const isChat = (node: HostNode) => { const chat = node.data['chat']; return Boolean(chat && typeof chat === 'object' && (chat as Record<string, unknown>)['provider']); };

/** La sesión PTY vigente de un nodo: la que nombra el nodo o, si no, la última. */
const sessionOf = (node: HostNode, sessions: readonly HostSession[]) => {
  const own = sessions.filter(session => session.nodeId === node.id);
  return own.find(session => session.id === node.data['sessionId']) ?? own.at(-1);
};

function fromSetup(id: string, setup: HostSetup | null | undefined): WorktreeSetupDocument | null {
  if (!setup) return null;
  if (WORKING.includes(setup.status)) {
    const output = setupTail(setup.output ?? '').slice(-SETUP_TEXT_LIMIT.output);
    return { id, state: 'installing', stage: 'install', ...(output ? { output } : {}) };
  }
  if (FAILED.includes(setup.status)) return { id, state: 'failed', stage: 'install', error: setupReason(setup.error ?? '').slice(0, SETUP_TEXT_LIMIT.error) };
  return null;
}

/**
 * De los nodos y sus sesiones PTY a lo que la mesa enseña. Función pura. Un nodo con todo en orden (o que
 * no es una sesión ni una terminal) no produce documento.
 */
export function toSetupDocuments(nodes: readonly HostNode[], sessions: readonly HostSession[]): WorktreeSetupDocument[] {
  const out: WorktreeSetupDocument[] = [];
  for (const node of nodes) {
    if (node.type !== 'terminal') continue;
    const launch = node.data['launchState'];
    if (launch === 'creating') { out.push({ id: node.id, state: 'preparing', stage: 'worktree' }); continue; }
    if (launch === 'failed') {
      // Una terminal ya enseña su arranque fallido en su propio nodo; aquí se cuenta el de las conversaciones.
      if (!isChat(node)) continue;
      const error = typeof node.data['launchError'] === 'string' && node.data['launchError'] ? node.data['launchError'].slice(0, SETUP_TEXT_LIMIT.error) : 'El host no dio el motivo';
      // El host guarda la carpeta antes de lanzar el proceso: si ya la tiene, lo que falta es instalar.
      out.push({ id: node.id, state: 'failed', stage: node.data['worktree'] ? 'install' : 'worktree', error });
      continue;
    }
    const doc = fromSetup(node.id, sessionOf(node, sessions)?.setup);
    if (doc) out.push(doc);
  }
  return out;
}

export interface WorktreeSetupRpc {
  request(method: string, payload?: Record<string, unknown>): Promise<unknown>;
}

const SETTLE_MS = 50;

export class WorktreeSetupController {
  private current: WorktreeSetupSnapshot = { revision: 0, projectId: null, setups: [] };
  /** Sesión PTY vigente de cada nodo leído: `terminal.setup` llega por sesión y reintentar depende de si corre. */
  private sessions = new Map<string, { sessionId: string; running: boolean }>();
  private connected = false;
  private closed = false;
  private epoch = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private reading = false;
  private dirty = false;
  constructor(private readonly rpc: WorktreeSetupRpc, private readonly publish: (snapshot: WorktreeSetupSnapshot) => void, private readonly settleMs = SETTLE_MS) {}

  snapshot() { return this.current; }
  private emit(change: Partial<WorktreeSetupSnapshot>) {
    if (this.closed) return;
    this.current = { ...this.current, ...change, revision: this.current.revision + 1 }; this.publish(this.current);
  }
  private replace(setups: WorktreeSetupDocument[]) { if (JSON.stringify(setups) !== JSON.stringify(this.current.setups)) this.emit({ setups }); }

  setProject(project: { id: string } | null) {
    const id = project?.id ?? null;
    if (id === this.current.projectId) return;
    ++this.epoch; this.sessions.clear();
    this.emit({ projectId: id, setups: [] });
    this.schedule();
  }
  connection(connected: boolean) { this.connected = connected; if (connected) this.schedule(); }
  event(event: Record<string, unknown>) {
    const project = this.current.projectId, type = event['type'];
    if (!project || (event['workspaceId'] && event['workspaceId'] !== project)) return;
    if (type === 'terminal.setup' && typeof event['sessionId'] === 'string') {
      const sessionId = event['sessionId'], setup = setupSchema.safeParse(event['setup']);
      const nodeId = [...this.sessions].find(([, session]) => session.sessionId === sessionId)?.[0];
      // De una sesión que aún no se leyó (recién creada) o con un payload raro: se relee todo.
      if (!nodeId || !setup.success) { this.schedule(); return; }
      const doc = fromSetup(nodeId, setup.data), rest = this.current.setups.filter(item => item.id !== nodeId);
      this.replace(doc ? [...rest, doc] : rest);
    } else if (type === 'state.changed' || type === 'terminal.exit') this.schedule();
  }
  private schedule() {
    this.dirty = true;
    if (this.timer || this.reading || this.closed || !this.connected || !this.current.projectId) return;
    this.timer = setTimeout(() => {
      this.timer = undefined; this.dirty = false; this.reading = true;
      // Una lectura fallida no borra lo que se sabía: la siguiente señal del host vuelve a intentarlo.
      void this.refresh().catch(() => {}).finally(() => { this.reading = false; if (this.dirty) this.schedule(); });
    }, this.settleMs);
  }
  /** Relee nodos y sesiones PTY del proyecto. `terminal.list` solo se pide si hay algún nodo que pueda tener una. */
  async refresh() {
    const project = this.current.projectId, epoch = this.epoch;
    if (!project) return;
    const state = stateSchema.parse(await this.rpc.request('state.get', { workspaceId: project }));
    const nodes = (state.workspaces.find(item => item.id === project)?.nodes ?? []).filter(node => node.type === 'terminal');
    const sessions = nodes.length ? z.array(sessionSchema).parse(await this.rpc.request('terminal.list', { workspaceId: project })) : [];
    if (epoch !== this.epoch || this.closed) return;
    this.sessions = new Map(nodes.flatMap(node => { const session = sessionOf(node, sessions); return session ? [[node.id, { sessionId: session.id, running: session.status === 'running' }] as const] : []; }));
    this.replace(toSetupDocuments(nodes, sessions));
  }

  /**
   * Reintenta lo que falló en un nodo. Con su PTY en marcha y la carpeta ya reservada, el host repite solo la
   * instalación (`terminal.setup.retry`). Sin PTY (falló el arranque, se terminó o el host se reinició), la única
   * puerta del host es `terminal.create`, que reutiliza el worktree guardado, lanza la shell e instala.
   */
  async retry(nodeId: string) {
    const workspaceId = this.current.projectId, epoch = this.epoch;
    if (!this.connected || !workspaceId) throw new Error('Abre un proyecto con el host conectado');
    const doc = this.current.setups.find(item => item.id === nodeId);
    if (!doc || doc.state !== 'failed') throw new Error('Este nodo no tiene una preparación fallida que reintentar');
    const session = this.sessions.get(nodeId);
    try {
      if (doc.stage === 'install' && session?.running) await this.rpc.request('terminal.setup.retry', { sessionId: session.sessionId });
      else await this.rpc.request('terminal.create', { workspaceId, nodeId, ...SESSION_PTY_SIZE });
    } finally { if (epoch === this.epoch && !this.closed) await this.refresh().catch(() => this.schedule()); }
  }
  close() { this.closed = true; clearTimeout(this.timer); }
}

export interface WorktreeSetupIpc {
  ipc: Pick<IpcMain, 'handle'>;
  /** Rechaza remitentes ajenos a las ventanas de la app. */
  requireSender(event: IpcMainInvokeEvent): void;
  identifier(id: unknown): string;
  controller(): WorktreeSetupController | undefined;
}

/** Canales `setup:*`: la foto y reintentar por nodo. El renderer nunca nombra una sesión PTY ni un RPC. */
export function registerWorktreeSetupIpc({ ipc, requireSender, identifier, controller }: WorktreeSetupIpc) {
  ipc.handle('setup:snapshot', event => { requireSender(event); return controller()?.snapshot() ?? null; });
  ipc.handle('setup:retry', (event, id: unknown) => {
    requireSender(event);
    const current = controller();
    if (!current) throw new Error('El host aún no arrancó');
    return current.retry(identifier(id));
  });
}
