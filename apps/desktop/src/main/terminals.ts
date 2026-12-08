/**
 * Terminales (PTY) del proyecto abierto. El proceso, la pantalla y el historial son del host (`terminal.*`); el
 * main solo traduce: valida lo que pide el renderer, resuelve el nodo a su sesión vigente y reenvía la salida de
 * las terminales que tienen la vista montada. No guarda salida ni lanza procesos: sin vista, una terminal no
 * cuesta nada aquí salvo su fila en la foto.
 */
import { z } from 'zod';
import type { HostStatus } from '../shared/workspace';
import { isBox, type SessionPlace } from '../shared/layout';
import {
  clampFont, TERMINAL_INPUT_CHUNK, TERMINAL_LIMITS, TERMINAL_SIZE,
  type TerminalAttachment, type TerminalChange, type TerminalDecision, type TerminalDocument, type TerminalProcess, type TerminalSnapshot, type TerminalStreamEvent,
} from '../shared/terminal';

const text = z.string().min(1);
const nodeSchema = z.object({ id: text, title: z.string(), type: text, x: z.number().optional(), y: z.number().optional(), width: z.number().optional(), height: z.number().optional(), data: z.record(z.string(), z.unknown()) }).passthrough();
const stateSchema = z.object({ workspaces: z.array(z.object({ id: text, nodes: z.array(nodeSchema) }).passthrough()) }).passthrough();
const permissionSchema = z.object({ id: text, tool: z.string().optional(), detail: z.string().optional(), held: z.boolean().optional(), count: z.number().optional() }).passthrough();
const sessionSchema = z.object({
  id: text, nodeId: z.string().nullable().optional(), status: z.string(), exitCode: z.number().nullable().optional(),
  cwd: z.string().nullable().optional(), worktree: z.object({ branch: z.string().nullable().optional() }).passthrough().nullable().optional(), worktreeReason: z.string().nullable().optional(),
  cols: z.number().optional(), rows: z.number().optional(),
  screenState: z.string().nullable().optional(), screenReason: z.string().nullable().optional(), permission: permissionSchema.nullable().optional(),
}).passthrough();
const attachSchema = z.object({ session: sessionSchema, data: z.string(), seq: z.number().int().nonnegative(), truncated: z.boolean().optional() }).passthrough();
const tailSchema = z.object({ lines: z.array(z.string()) }).passthrough();

type HostNode = z.infer<typeof nodeSchema>;
type HostSession = z.infer<typeof sessionSchema>;

const sizeSchema = z.object({
  cols: z.number().int().min(TERMINAL_LIMITS.cols[0]).max(TERMINAL_LIMITS.cols[1]),
  rows: z.number().int().min(TERMINAL_LIMITS.rows[0]).max(TERMINAL_LIMITS.rows[1]),
}).strict();
export const terminalSizeSchema = sizeSchema;
export const terminalInputSchema = z.string().min(1).max(4 * 1024 * 1024);
export const terminalChangeSchema = z.object({ fontSize: z.number().int().min(1).max(200).optional(), viewClosed: z.boolean().optional() }).strict();
export const terminalDecisionSchema = z.enum(['allow', 'always', 'deny']);

const SCREENS = ['working', 'awaiting_approval', 'awaiting_input'] as const;
const screenOf = (value: unknown) => SCREENS.find(item => item === value) ?? null;
const reasonOf = (value: unknown) => value === 'trust' || value === 'permission' ? value : null;
const processOf = (status: string): TerminalProcess => status === 'running' ? 'running' : status === 'exited' ? 'exited' : 'lost';
const permissionOf = (value: HostSession['permission']): TerminalDocument['permission'] =>
  value ? { id: value.id, tool: (value.tool ?? '').slice(0, 120), detail: (value.detail ?? '').slice(0, 240), held: value.held === true, count: value.count ?? 1 } : null;

/** ¿Es una terminal del lienzo? Un nodo `terminal` con `data.chat.provider` es una conversación, no un PTY. */
export const isTerminalNode = (node: HostNode): boolean => {
  const chat = node.data['chat'];
  return node.type === 'terminal' && !(chat && typeof chat === 'object' && (chat as Record<string, unknown>)['provider']);
};

const placeOf = (node: HostNode): SessionPlace | null => {
  const box = { x: node.x, y: node.y, width: node.width, height: node.height }, space = node.data['spaceId'];
  return isBox(box) ? { ...box, ...(typeof space === 'string' && space ? { spaceId: space } : {}) } : null;
};

/** Del nodo y sus sesiones a lo que pinta la mesa. Función pura. */
export function toTerminalDocument(node: HostNode, sessions: readonly HostSession[]): TerminalDocument {
  const own = sessions.filter(session => session.nodeId === node.id);
  const session = own.find(item => item.id === node.data['sessionId']) ?? own.at(-1);
  const launch = node.data['launchState'];
  const running = session?.status === 'running';
  const process: TerminalProcess = launch === 'creating' ? 'creating' : session ? processOf(session.status) : launch === 'failed' ? 'failed' : 'none';
  const branch = session?.worktree?.branch ?? (node.data['worktree'] as { branch?: unknown } | undefined)?.branch;
  const error = node.data['launchError'];
  return {
    id: node.id, title: node.title || 'Terminal', sessionId: session?.id ?? null, process,
    ...(session?.exitCode != null ? { exitCode: session.exitCode } : {}),
    ...(process === 'failed' && typeof error === 'string' && error ? { launchError: error.slice(0, 400) } : {}),
    // Una sesión perdida o cerrada ya no pide nada: su último estado de pantalla no es de fiar.
    screen: running ? screenOf(session.screenState) : null,
    screenReason: running ? reasonOf(session.screenReason) : null,
    permission: running ? permissionOf(session.permission) : null,
    cwd: session?.cwd ?? (typeof node.data['cwd'] === 'string' ? node.data['cwd'] : null),
    branch: typeof branch === 'string' && branch ? branch : null,
    ownWorktree: Boolean(session?.worktree ?? node.data['worktree']),
    worktreeReason: session?.worktreeReason ?? (typeof node.data['worktreeReason'] === 'string' ? node.data['worktreeReason'] : null),
    cols: session?.cols ?? TERMINAL_SIZE.cols, rows: session?.rows ?? TERMINAL_SIZE.rows,
    fontSize: clampFont(node.data['fontSize']), viewClosed: node.data['viewClosed'] === true,
    place: placeOf(node),
  };
}

export interface TerminalRpc {
  request(method: string, payload?: Record<string, unknown>): Promise<unknown>;
}

const SETTLE_MS = 50;

export class TerminalController {
  private current: TerminalSnapshot = { revision: 0, status: { state: 'connecting' }, projectId: null, terminals: [] };
  /** Sesiones con la vista montada → su nodo. Solo su salida cruza al renderer. */
  private readonly attached = new Map<string, string>();
  private connected = false;
  private closed = false;
  private epoch = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private reading = false;
  private dirty = false;
  constructor(
    private readonly rpc: TerminalRpc,
    private readonly publish: (snapshot: TerminalSnapshot) => void,
    private readonly stream: (event: TerminalStreamEvent) => void,
    private readonly settleMs = SETTLE_MS,
  ) {}

  snapshot() { return this.current; }
  private emit(change: Partial<TerminalSnapshot>) {
    if (this.closed) return;
    this.current = { ...this.current, ...change, revision: this.current.revision + 1 }; this.publish(this.current);
  }
  private status(): HostStatus { return this.connected ? { state: 'connected' } : this.current.status.state === 'off' ? this.current.status : { state: 'connecting' }; }

  /** Cambió el proyecto abierto: lo anterior deja de valer y ninguna vista sigue suscrita. */
  setProject(project: { id: string } | null) {
    const id = project?.id ?? null;
    if (id === this.current.projectId) return;
    ++this.epoch; this.attached.clear();
    this.emit({ projectId: id, terminals: [], status: this.status() });
    this.schedule();
  }
  connection(connected: boolean, message?: string) {
    this.connected = connected;
    this.stream({ type: 'connection', connected, ...(message ? { message } : {}) });
    if (!connected) { this.emit({ status: { state: 'off', message: message || 'Host sin conexión' } }); return; }
    this.emit({ status: { state: 'connected' } }); this.schedule();
  }
  /** Un evento del host. La salida solo se reenvía si esa sesión tiene la vista montada. */
  event(event: Record<string, unknown>) {
    const type = event['type'], sessionId = event['sessionId'];
    if (type === 'terminal.output') {
      const nodeId = typeof sessionId === 'string' ? this.attached.get(sessionId) : undefined;
      if (nodeId && typeof event['data'] === 'string' && Number.isSafeInteger(event['seq'])) this.stream({ type: 'output', nodeId, sessionId: sessionId as string, seq: event['seq'] as number, data: event['data'] });
      return;
    }
    const project = this.current.projectId;
    if (!project || (event['workspaceId'] && event['workspaceId'] !== project)) return;
    if (type === 'terminal.resync' && typeof sessionId === 'string') {
      const nodeId = this.attached.get(sessionId);
      if (nodeId) this.stream({ type: 'resync', nodeId, sessionId, seq: Number.isSafeInteger(event['seq']) ? event['seq'] as number : 0 });
    } else if (type === 'session.changed' && typeof sessionId === 'string') {
      const permission = permissionSchema.nullable().safeParse(event['permission'] ?? null);
      this.patch(sessionId, doc => doc.process !== 'running' ? doc : { ...doc, screen: screenOf(event['screenState']), screenReason: reasonOf(event['screenReason']), permission: permission.success ? permissionOf(permission.data) : null });
    } else if (type === 'terminal.exit' && typeof sessionId === 'string') {
      const exitCode = typeof event['exitCode'] === 'number' ? event['exitCode'] : null, nodeId = this.attached.get(sessionId);
      this.patch(sessionId, ({ exitCode: _previous, ...doc }) => ({ ...doc, process: 'exited', ...(exitCode != null ? { exitCode } : {}), screen: null, screenReason: null, permission: null }));
      if (nodeId) this.stream({ type: 'exit', nodeId, sessionId, exitCode });
    } else if (type === 'state.changed') this.schedule();
  }
  private patch(sessionId: string, change: (doc: TerminalDocument) => TerminalDocument) {
    const at = this.current.terminals.findIndex(doc => doc.sessionId === sessionId);
    if (at < 0) { this.schedule(); return; }
    const next = change(this.current.terminals[at]!);
    if (JSON.stringify(next) !== JSON.stringify(this.current.terminals[at])) this.emit({ terminals: this.current.terminals.with(at, next) });
  }
  private schedule() {
    this.dirty = true;
    if (this.timer || this.reading || this.closed || !this.connected || !this.current.projectId) return;
    this.timer = setTimeout(() => {
      this.timer = undefined; this.dirty = false; this.reading = true;
      void this.refresh().catch(error => this.emit({ status: { state: 'off', message: error instanceof Error ? error.message : String(error) } }))
        .finally(() => { this.reading = false; if (this.dirty) this.schedule(); });
    }, this.settleMs);
  }
  /** Relee nodos y sesiones del proyecto. `terminal.list` solo se pide si hay alguna terminal. */
  async refresh() {
    const project = this.current.projectId, epoch = this.epoch;
    if (!project) return;
    const state = stateSchema.parse(await this.rpc.request('state.get', { workspaceId: project }));
    const nodes = (state.workspaces.find(item => item.id === project)?.nodes ?? []).filter(isTerminalNode);
    const sessions = nodes.length ? z.array(sessionSchema).parse(await this.rpc.request('terminal.list', { workspaceId: project })) : [];
    if (epoch !== this.epoch || this.closed) return;
    const terminals = nodes.map(node => toTerminalDocument(node, sessions));
    // Una vista suscrita a una sesión que el nodo ya no usa deja de recibir.
    for (const [sessionId, nodeId] of this.attached) if (!terminals.some(doc => doc.id === nodeId && doc.sessionId === sessionId)) this.attached.delete(sessionId);
    if (JSON.stringify(terminals) !== JSON.stringify(this.current.terminals) || this.current.status.state !== 'connected') this.emit({ terminals, status: { state: 'connected' } });
  }

  private project() {
    if (!this.connected || !this.current.projectId) throw new Error('Abre un proyecto con el host conectado');
    return this.current.projectId;
  }
  private doc(nodeId: string) {
    const doc = this.current.terminals.find(item => item.id === nodeId);
    if (!doc) throw new Error('La terminal no pertenece al proyecto abierto');
    return doc;
  }
  private session(nodeId: string, running = true) {
    const doc = this.doc(nodeId);
    if (!doc.sessionId) throw new Error('Esta terminal no tiene una sesión');
    if (running && doc.process !== 'running') throw new Error('El proceso de esta terminal no está en ejecución');
    return doc.sessionId;
  }
  private async settled<T>(work: Promise<T>): Promise<T> {
    const epoch = this.epoch;
    try { return await work; } finally { if (epoch === this.epoch && !this.closed) await this.refresh().catch(() => this.schedule()); }
  }

  /** Terminal nueva: el host le da carpeta (worktree propio si el proyecto es un repositorio con commits) y lanza la shell. */
  async create(size: { cols: number; rows: number } = TERMINAL_SIZE, place?: SessionPlace): Promise<TerminalDocument> {
    const workspaceId = this.project(), epoch = this.epoch;
    const title = `Terminal ${this.current.terminals.length + 1}`;
    // Con sitio (el hueco que eligió la mesa), nace ahí y en su espacio; sin él, donde la ponga el host.
    const box = place ? { x: Math.round(place.x), y: Math.round(place.y), width: Math.round(place.width), height: Math.round(place.height), ...(place.spaceId ? { data: { spaceId: place.spaceId } } : {}) } : {};
    const node = nodeSchema.parse(await this.rpc.request('node.create', { workspaceId, type: 'terminal', title, ...box }));
    // Si el arranque falla, el nodo queda con el motivo del host (`launchError`): se ve, no se esconde.
    await this.settled(this.rpc.request('terminal.create', { workspaceId, nodeId: node.id, ...size }));
    if (epoch !== this.epoch) throw new Error('El proyecto cambió; la terminal creada se conserva en su proyecto original');
    return this.doc(node.id);
  }
  /** Sesión nueva en el mismo nodo (y en su mismo worktree) cuando la anterior terminó o se perdió. */
  async restart(nodeId: string, size: { cols: number; rows: number } = TERMINAL_SIZE): Promise<TerminalDocument> {
    const workspaceId = this.project(), doc = this.doc(nodeId);
    if (doc.process === 'running' || doc.process === 'creating') throw new Error('La terminal ya tiene un proceso en marcha');
    await this.settled(this.rpc.request('terminal.create', { workspaceId, nodeId, ...size }));
    return this.doc(nodeId);
  }
  /** Monta la vista: desde aquí la salida de esa sesión cruza al renderer. Devuelve la pantalla que guarda el host. */
  async attach(nodeId: string): Promise<TerminalAttachment> {
    this.project();
    const sessionId = this.session(nodeId, false), epoch = this.epoch;
    for (const [id, node] of this.attached) if (node === nodeId && id !== sessionId) this.attached.delete(id);
    // Antes de pedir la captura: lo que salga mientras llega ya se reenvía y la vista lo ordena por secuencia.
    this.attached.set(sessionId, nodeId);
    try {
      const result = attachSchema.parse(await this.rpc.request('terminal.attach', { sessionId }));
      if (epoch !== this.epoch) throw new Error('El proyecto cambió');
      return { sessionId, data: result.data, seq: result.seq, cols: result.session.cols ?? TERMINAL_SIZE.cols, rows: result.session.rows ?? TERMINAL_SIZE.rows, process: processOf(result.session.status), truncated: result.truncated === true };
    } catch (error) { if (this.attached.get(sessionId) === nodeId) this.attached.delete(sessionId); throw error; }
  }
  detach(nodeId: string) { for (const [sessionId, node] of this.attached) if (node === nodeId) this.attached.delete(sessionId); }
  /** Últimas líneas de la pantalla, para la banda media del lienzo (sin xterm). */
  async tail(nodeId: string, lines: number): Promise<string[]> {
    this.project();
    return tailSchema.parse(await this.rpc.request('terminal.tail', { sessionId: this.session(nodeId, false), lines: Math.min(40, Math.max(1, Math.trunc(lines))) })).lines.slice(-lines);
  }
  /** Lo tecleado o pegado. Las peticiones salen en orden por el mismo socket; lo largo se parte. */
  async write(nodeId: string, data: string) {
    this.project();
    const sessionId = this.session(nodeId);
    const parts: Promise<unknown>[] = [];
    for (let at = 0; at < data.length; at += TERMINAL_INPUT_CHUNK) parts.push(this.rpc.request('terminal.write', { sessionId, data: data.slice(at, at + TERMINAL_INPUT_CHUNK) }));
    await Promise.all(parts);
  }
  async resize(nodeId: string, size: { cols: number; rows: number }) {
    this.project();
    const sessionId = this.session(nodeId);
    await this.rpc.request('terminal.resize', { sessionId, ...size });
    this.patch(sessionId, doc => ({ ...doc, ...size }));
  }
  /** Termina el proceso (SIGHUP, como cerrar una terminal). El nodo y su historial se quedan. */
  async stop(nodeId: string) { this.project(); await this.rpc.request('terminal.stop', { sessionId: this.session(nodeId) }); }
  /** Termina el proceso y quita el nodo. El host libera el worktree solo si no se pierde nada. */
  async remove(nodeId: string) {
    const workspaceId = this.project(); this.doc(nodeId);
    await this.settled(this.rpc.request('terminal.close', { workspaceId, nodeId }));
    this.detach(nodeId);
  }
  /** Confía en la carpeta del proyecto y acepta el diálogo de Claude. El host lo rechaza si no lo está pidiendo. */
  async trust(nodeId: string) {
    this.project();
    if (this.doc(nodeId).screenReason !== 'trust') throw new Error('La terminal no está pidiendo confiar en la carpeta');
    await this.rpc.request('terminal.trust', { sessionId: this.session(nodeId) });
  }
  /** Decisión sobre el permiso que el host retiene (hook `PermissionRequest`). */
  async answerPermission(nodeId: string, requestId: string, decision: TerminalDecision) {
    this.project();
    await this.rpc.request('terminal.permission.answer', { sessionId: this.session(nodeId), requestId, decision });
  }
  /**
   * Contesta la pregunta que está en la pantalla cuando el host no retiene un permiso: «1» acepta la primera
   * opción y Esc la rechaza, como en el TUI. Solo si la terminal sigue pidiendo aprobación ahora mismo.
   */
  async answerScreen(nodeId: string, accept: boolean) {
    this.project();
    const doc = this.doc(nodeId);
    if (doc.screen !== 'awaiting_approval') throw new Error('La terminal ya no está pidiendo una aprobación');
    if (doc.screenReason === 'trust' && accept) return this.trust(nodeId);
    await this.rpc.request('terminal.write', { sessionId: this.session(nodeId), data: accept ? '1' : '\x1b' });
  }
  /** Tamaño de texto y vista cerrada: se guardan en el nodo del host, partiendo de su `data` vigente. */
  async configure(nodeId: string, change: TerminalChange) {
    const workspaceId = this.project(); this.doc(nodeId);
    await this.settled((async () => {
      // `node.update` sustituye `data` entero: se relee justo antes para no pisar lo que el host cambió.
      const state = stateSchema.parse(await this.rpc.request('state.get', { workspaceId }));
      const node = state.workspaces.find(item => item.id === workspaceId)?.nodes.find(item => item.id === nodeId);
      if (!node || !isTerminalNode(node)) throw new Error('La terminal ya no está en el proyecto');
      const data = { ...node.data, ...(change.fontSize !== undefined ? { fontSize: clampFont(change.fontSize) } : {}), ...(change.viewClosed !== undefined ? { viewClosed: change.viewClosed } : {}) };
      await this.rpc.request('node.update', { workspaceId, id: nodeId, patch: { data } });
    })());
    if (change.viewClosed) this.detach(nodeId);
  }
  close() { this.closed = true; clearTimeout(this.timer); this.attached.clear(); }
}
