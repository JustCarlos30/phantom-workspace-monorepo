/**
 * El navegador que usan los agentes, del lado de la app: recibe las peticiones de `$PHANTOM_BROWSER_CLI`, comprueba
 * en cada una que la sesión sigue viva y es del proyecto abierto, guarda la página como nodo `browser` del host
 * (con su dueña) y la maneja a través de `AgentPages`. Sin Electron: las páginas y el host entran por interfaces,
 * así el protocolo se prueba con un cliente y unas páginas de mentira. Diseño: docs/adr/0021-navegador-de-agentes.md.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { AGENT_NODE_SIZE, AGENT_PANELS_PER_SESSION } from '../shared/agent-browser';
import { AGENT_COMMANDS, authorize, LIMITS, parseRequest, Registration, saveCapture, serveRpc, waitForHttp, type AgentRequest, type Capability, type RpcServer } from './agent-browser-protocol';

/** El enlace con el host: el mismo socket del proyecto abierto. */
export interface AgentHost {
  request(method: string, payload: Record<string, unknown>): Promise<unknown>;
  /** Proyecto abierto en la app, o `null`. Las vistas de un agente solo existen en el lienzo de su proyecto. */
  project(): { id: string } | null;
}

export interface AgentPageStatus {
  id: string;
  /** La página existe y el main puede manejarla. */
  available: boolean;
  url?: string;
  title?: string;
  loading?: boolean;
}

/** Las páginas vivas. En la app es `AgentPages` (un `<webview>` por vista); en las pruebas, un doble. */
export interface AgentPagesPort {
  /** Despierta la vista, espera a que su página exista y la lleva a `url`. */
  open(id: string, url: string, signal: AbortSignal): Promise<AgentPageStatus>;
  status(id: string): AgentPageStatus;
  read(id: string, selector?: string): Promise<Record<string, unknown>>;
  click(id: string, selector: string): Promise<Record<string, unknown>>;
  fill(id: string, selector: string, value: string): Promise<Record<string, unknown>>;
  /** PNG de lo que la página pinta ahora. */
  screenshot(id: string): Promise<Buffer>;
  console(id: string): Record<string, unknown>;
}

const nodeSchema = z.object({ id: z.string(), type: z.string(), title: z.string().optional(), x: z.number().optional(), y: z.number().optional(), width: z.number().optional(), height: z.number().optional(), data: z.record(z.string(), z.unknown()).optional() }).passthrough();
const stateSchema = z.object({ workspaces: z.array(z.object({ id: z.string(), nodes: z.array(nodeSchema) }).passthrough()) }).passthrough();
const terminalsSchema = z.array(z.object({ id: z.string(), nodeId: z.string().optional(), status: z.string().optional() }).passthrough());
type Node = z.infer<typeof nodeSchema>;

const limited = <T>(promise: Promise<T>, ms: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([promise, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Operación navegador timeout')), ms); })]).finally(() => clearTimeout(timer));
};

export interface AgentBrowserOptions {
  /** Carpeta de datos del host: ahí están el descriptor, las credenciales de las sesiones y las capturas. */
  dataDir: string;
  host: AgentHost;
  pages: AgentPagesPort;
  /** Avisa cuando la app pasa a ser (o deja de ser) el navegador registrado. */
  registered?: (registered: boolean) => void;
}

export class AgentBrowserBridge {
  private server: RpcServer | undefined;
  private registration: Registration | undefined;
  private socketDir: string | undefined;
  private readonly abort = new AbortController();
  private readonly busy = new Set<string>();
  constructor(private readonly options: AgentBrowserOptions) {}

  /** Abre el socket y solo entonces publica el descriptor. La carpeta del host debe existir: no se crea desde aquí. */
  async start() {
    if (this.server) return;
    if (!fs.statSync(this.options.dataDir).isDirectory()) throw new Error('La carpeta de datos del host no existe');
    const socketDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phantom-browser-'));
    fs.chmodSync(socketDir, 0o700);
    const socketPath = path.join(socketDir, 'rpc.sock');
    try {
      const server = await serveRpc(socketPath, request => this.perform(request));
      try {
        const registration = new Registration(this.options.dataDir, socketPath, this.options.registered);
        registration.register();
        this.registration = registration;
      } catch (error) { await server.close(); throw error; }
      this.server = server; this.socketDir = socketDir;
    } catch (error) { fs.rmSync(socketDir, { recursive: true, force: true }); throw error; }
  }

  started() { return this.server !== undefined; }
  /** ¿Las sesiones del host llegan a esta app ahora mismo? (Otra app pudo registrarse después.) */
  registered() { return this.registration?.registered() === true; }

  /** Lo que las sesiones ven (descriptor y socket) se retira de forma síncrona: la app puede estar saliendo. */
  async close() {
    this.abort.abort();
    this.registration?.release();
    const server = this.server;
    this.server = undefined; this.registration = undefined;
    if (this.socketDir) fs.rmSync(this.socketDir, { recursive: true, force: true });
    this.socketDir = undefined;
    await server?.close();
  }

  /** Credencial válida, sesión viva y proyecto abierto. Se repite antes de cada paso que toca una página. */
  private async authenticate(request: AgentRequest): Promise<{ capability: Capability; nodes: Node[] }> {
    const { host, dataDir } = this.options;
    const capability = authorize(dataDir, request);
    const base = { workspaceId: request.workspaceId };
    const terminals = terminalsSchema.parse(await host.request('terminal.list', base));
    let live = terminals.some(item => item.id === request.sessionId && item.nodeId === capability.nodeId && item.status === 'running');
    if (!live) {
      /* Una conversación (Claude, Codex, OpenCode) con un turno en marcha. */
      const chat = await host.request('chat.browser.active', { ...base, sessionId: request.sessionId, nodeId: capability.nodeId }).catch(() => null);
      live = (chat as { active?: unknown } | null)?.active === true;
    }
    if (!live) throw new Error('Terminal browser no activa');
    if (host.project()?.id !== request.workspaceId) throw new Error('El navegador requiere que el proyecto de la sesión esté abierto en la app');
    const workspace = stateSchema.parse(await host.request('state.get', base)).workspaces.find(item => item.id === request.workspaceId);
    if (!workspace) throw new Error('El navegador requiere que el proyecto de la sesión esté abierto en la app');
    this.abort.signal.throwIfAborted();
    return { capability, nodes: workspace.nodes };
  }

  /** Las vistas de una sesión: las que abrió ella, y las que dejó su nodo en un arranque anterior del host. */
  private panels(nodes: readonly Node[], request: AgentRequest, capability: Capability) {
    return nodes.filter(node => node.type === 'browser' && typeof node.data?.['agentKey'] === 'string' && (node.data['agentTerminal'] === request.sessionId || node.data['owner'] === capability.nodeId));
  }

  async perform(raw: unknown): Promise<unknown> {
    const request = parseRequest(raw);
    const { command, payload, key, sessionId, workspaceId } = request;
    const { host, pages, dataDir } = this.options;
    let { capability, nodes } = await this.authenticate(request);
    if (command === 'context') {
      return { available: true, workspaceId, sessionId, app: 'phantom-desktop', cli: 'node "$PHANTOM_BROWSER_CLI" help', commands: AGENT_COMMANDS.filter(item => item !== 'context'),
        panels: this.panels(nodes, request, capability).map(node => ({ id: node.id, key: node.data!['agentKey'], url: node.data!['url'] })) };
    }
    if (this.busy.has(sessionId)) throw new Error('La terminal ya tiene una operación browser en curso');
    this.busy.add(sessionId);
    try {
      const find = () => this.panels(nodes, request, capability).find(node => node.data!['agentKey'] === key);
      let node = find();
      if (command === 'preview' || command === 'open') {
        const url = await waitForHttp(payload.url!, { ...(payload.timeoutMs !== undefined ? { timeoutMs: payload.timeoutMs } : {}), signal: this.abort.signal });
        ({ capability, nodes } = await this.authenticate(request));
        node = find();
        const reused = Boolean(node);
        if (!node) {
          if (this.panels(nodes, request, capability).length >= AGENT_PANELS_PER_SESSION) throw new Error('Límite de paneles browser por terminal');
          node = nodeSchema.parse(await host.request('node.create', { workspaceId, type: 'browser', title: `Vista · ${key}`, ...this.place(nodes, capability), data: this.data(nodes, capability, { url, agentTerminal: sessionId, agentKey: key }) }));
        } else if (node.data!['hidden'] || node.data!['agentTerminal'] !== sessionId || node.data!['owner'] !== capability.nodeId) {
          /* `node.update` sustituye `data` entero: se parte del vigente. La vista vuelve a ser de la sesión que la pide. */
          const { hidden: _hidden, ...data } = node.data!;
          node = nodeSchema.parse(await host.request('node.update', { workspaceId, id: node.id, patch: { data: { ...data, agentTerminal: sessionId, owner: capability.nodeId } } }));
        }
        const status = await pages.open(node.id, url, this.abort.signal);
        /* El nodo se llama como su página (lo que enseña la barra); si no se puede guardar, la vista sigue valiendo. */
        const title = status.title?.trim().slice(0, 200);
        if (title && title !== node.title) await host.request('node.update', { workspaceId, id: node.id, patch: { title } }).catch(() => {});
        return { ...status, workspaceId, key, reused, ready: true };
      }
      if (!node) throw new Error('Sin panel para terminal/key: ejecuta preview primero');
      if (command === 'status') return { ...pages.status(node.id), workspaceId, key };
      await this.authenticate(request);
      const id = node.id;
      if (command === 'console') return pages.console(id);
      if (command === 'screenshot') return { ...saveCapture(dataDir, workspaceId, await limited(pages.screenshot(id), LIMITS.operationMs)), id };
      if (command === 'read') return await limited(pages.read(id, payload.selector), LIMITS.operationMs);
      if (command === 'click') return await limited(pages.click(id, payload.selector!), LIMITS.operationMs);
      return await limited(pages.fill(id, payload.selector!, payload.value!), LIMITS.operationMs);
    } finally { this.busy.delete(sessionId); }
  }

  /** `data` del nodo nuevo: la dirección, la sesión que lo abrió, su nodo como dueña y el espacio de esta. */
  private data(nodes: readonly Node[], capability: Capability, base: Record<string, unknown>) {
    const space = nodes.find(node => node.id === capability.nodeId)?.data?.['spaceId'];
    return { ...base, owner: capability.nodeId, ...(typeof space === 'string' ? { spaceId: space } : {}) };
  }

  /** Junto a su dueña, a la derecha, bajando hasta no pisar otro nodo de su espacio; si la dueña no tiene caja, donde ponga el host. */
  private place(nodes: readonly Node[], capability: Capability) {
    const owner = nodes.find(node => node.id === capability.nodeId);
    if (!owner || owner.x === undefined || owner.y === undefined || !owner.width) return { ...AGENT_NODE_SIZE };
    const space = owner.data?.['spaceId'];
    const taken = nodes.filter(node => node.id !== owner.id && node.type !== 'zone' && node.x !== undefined && node.y !== undefined && node.width && node.height && node.data?.['hidden'] !== true && node.data?.['spaceId'] === space);
    const box = { x: Math.round(owner.x + owner.width + 64), y: Math.round(owner.y), ...AGENT_NODE_SIZE };
    for (let guard = 0; guard < 64; guard += 1) {
      const hit = taken.find(node => box.x < node.x! + node.width! && node.x! < box.x + box.width && box.y < node.y! + node.height! && node.y! < box.y + box.height);
      if (!hit) break;
      box.y = Math.round(hit.y! + hit.height! + 32);
    }
    return box;
  }
}
