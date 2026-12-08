/**
 * Las páginas vivas de los agentes y su cableado con Electron. Cada vista despierta es un `<webview>` que el
 * renderer monta en una capa fija (fuera del culling del lienzo) con la partición de agentes; cuando existe, el
 * renderer avisa con el id de su `webContents` y el main lo maneja desde aquí: navegar, leer, pulsar, rellenar,
 * capturar y guardar su consola. El main decide qué vistas están despiertas (tope `AGENT_LIVE_CAP`).
 * Diseño: docs/adr/0021-navegador-de-agentes.md.
 */
import { session, webContents, type IpcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { AGENT_BROWSER_PARTITION, wakeView, type AgentBrowserSnapshot } from '../shared/agent-browser';
import { AgentBrowserBridge, type AgentHost, type AgentPageStatus, type AgentPagesPort } from './agent-browser';
import { agentUrl, LIMITS, pageScript } from './agent-browser-protocol';

interface ConsoleEntry { seq: number; level: string; message: string; source: string; line: number; timestamp: number }
interface Entry { id: string; url: string; contents?: WebContents; console: ConsoleEntry[]; seq: number }

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const ATTACH_MS = 10_000;

/** La partición de agentes no concede permisos ni dispositivos, no comparte pantalla y no descarga. Una vez. */
let hardened = false;
function agentSession() {
  const isolated = session.fromPartition(AGENT_BROWSER_PARTITION);
  if (!hardened) {
    hardened = true;
    isolated.setPermissionCheckHandler(() => false);
    isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    isolated.setDevicePermissionHandler(() => false);
    isolated.setDisplayMediaRequestHandler((_request, callback) => (callback as (streams: null) => void)(null));
    isolated.on('will-download', event => event.preventDefault());
  }
  return isolated;
}

/**
 * Lo que vale para toda página de la partición de agentes desde que nace, antes de que el renderer la enlace:
 * una ventana nueva se carga en la misma vista y nunca sale al navegador del sistema ni a otra ventana.
 */
function keepInView(contents: WebContents) {
  contents.setWindowOpenHandler(({ url }) => {
    try { const safe = agentUrl(url); setImmediate(() => { if (!contents.isDestroyed()) void contents.loadURL(safe).catch(() => {}); }); } catch { /* Dirección no web: se ignora. */ }
    return { action: 'deny' };
  });
}

export class AgentPages implements AgentPagesPort {
  /** Vistas despiertas, de la usada más recientemente a la más antigua. */
  private order: string[] = [];
  private readonly entries = new Map<string, Entry>();
  private revision = 0;
  enabled = false;
  constructor(private readonly publish: (snapshot: AgentBrowserSnapshot) => void) {}

  snapshot(): AgentBrowserSnapshot {
    return { enabled: this.enabled, revision: this.revision, pages: this.order.flatMap(id => { const entry = this.entries.get(id); return entry ? [{ id, url: entry.url, state: this.usable(entry) ? 'ready' as const : 'starting' as const }] : []; }) };
  }
  changed() { ++this.revision; this.publish(this.snapshot()); }
  private usable(entry: Entry | undefined): entry is Entry & { contents: WebContents } { return Boolean(entry?.contents && !entry.contents.isDestroyed()); }

  /** Despierta la vista (o la pasa al frente). Si se supera el tope, se duermen las que llevan más sin usarse. */
  wake(id: string, url: string): Entry {
    const next = wakeView(this.order, id);
    this.order = next.order;
    for (const gone of next.asleep) this.entries.delete(gone);
    let entry = this.entries.get(id);
    if (!entry) { entry = { id, url, console: [], seq: 0 }; this.entries.set(id, entry); }
    this.changed();
    return entry;
  }
  sleep(id: string) {
    if (!this.entries.delete(id)) return;
    this.order = this.order.filter(item => item !== id);
    this.changed();
  }
  sleepAll() {
    if (this.order.length === 0) return;
    this.order = []; this.entries.clear(); this.changed();
  }
  awake(id: string) { return this.entries.has(id); }

  /**
   * El renderer dice que la página de la vista `id` ya existe. Solo vale un `<webview>` de la ventana que lo
   * dice, en la partición de agentes: cualquier otro `webContents` se rechaza.
   */
  attached(id: string, contentsId: number, sender: WebContents) {
    const entry = this.entries.get(id), contents = webContents.fromId(contentsId);
    if (!entry) throw new Error('La vista no está despierta');
    if (!contents || contents.isDestroyed() || contents.getType() !== 'webview' || contents.hostWebContents !== sender || contents.session !== agentSession()) throw new Error('La página no es una vista de agente de esta ventana');
    if (entry.contents === contents) return;
    entry.contents = contents; entry.console = []; entry.seq = 0;
    contents.on('console-message', details => {
      entry.console.push({ seq: ++entry.seq, level: String(details.level).slice(0, 32), message: String(details.message ?? '').slice(0, LIMITS.consoleMessage), source: String(details.sourceId ?? '').slice(0, 1024), line: Number(details.lineNumber) || 0, timestamp: Date.now() });
      while (entry.console.length > LIMITS.consoleEntries) entry.console.shift();
    });
    contents.once('destroyed', () => { if (entry.contents === contents) { delete entry.contents; if (this.entries.get(id) === entry) this.changed(); } });
    this.changed();
  }

  private page(id: string): WebContents {
    const entry = this.entries.get(id);
    if (!this.usable(entry)) throw new Error('Panel browser no disponible (vista dormida): ejecuta preview');
    this.order = wakeView(this.order, id).order;
    return entry.contents;
  }

  async open(id: string, url: string, signal: AbortSignal): Promise<AgentPageStatus> {
    const entry = this.wake(id, url), end = Date.now() + ATTACH_MS;
    while (!(this.usable(entry) && !entry.contents.isLoading() && entry.contents.getURL())) {
      signal.throwIfAborted();
      if (this.entries.get(id) !== entry) throw new Error('La vista se durmió mientras se abría');
      if (Date.now() > end) throw new Error('Timeout esperando la página de la vista');
      await sleep(100);
    }
    const contents = entry.contents;
    if (contents.getURL() !== url) {
      let timer: ReturnType<typeof setTimeout>;
      await Promise.race([contents.loadURL(url), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Operación navegador timeout')), LIMITS.operationMs); })]).finally(() => clearTimeout(timer));
    }
    return this.status(id);
  }

  status(id: string): AgentPageStatus {
    const entry = this.entries.get(id);
    if (!this.usable(entry)) return { id, available: false };
    const contents = entry.contents;
    return { id, available: true, url: contents.getURL().slice(0, LIMITS.url), title: contents.getTitle().slice(0, 1024), loading: contents.isLoading() };
  }

  private async operate(id: string, command: 'read' | 'click' | 'fill', payload: { selector?: string; value?: string }) {
    const result = await this.page(id).executeJavaScript(pageScript(command, payload), true) as Record<string, unknown> | null;
    if (typeof result?.['agentError'] === 'string') throw new Error(result['agentError']);
    return { id, ...result };
  }
  read(id: string, selector?: string) { return this.operate(id, 'read', selector === undefined ? {} : { selector }); }
  click(id: string, selector: string) { return this.operate(id, 'click', { selector }); }
  fill(id: string, selector: string, value: string) { return this.operate(id, 'fill', { selector, value }); }

  async screenshot(id: string): Promise<Buffer> {
    const image = await this.page(id).capturePage();
    if (image.isEmpty()) throw new Error('Sin captura renderizada: la ventana de la app debe estar visible');
    return image.toPNG();
  }

  console(id: string) {
    this.page(id);
    const entry = this.entries.get(id)!;
    return { id, messages: entry.console.map(item => ({ ...item })), retained: LIMITS.consoleEntries, lastSeq: entry.seq };
  }
}

export interface AgentBrowserShell {
  ipc: Pick<IpcMain, 'handle'>;
  requireSender(event: IpcMainInvokeEvent): void;
  identifier(id: unknown): string;
  send(channel: string, payload: unknown): void;
  /** Enlace del proyecto abierto (`WorkspaceController.link`): `project()` lanza si no hay proyecto conectado. */
  link(): { request(method: string, payload: Record<string, unknown>): Promise<unknown>; project(): { id: string }; node(id: string): { type: string; data: Record<string, unknown> } | undefined };
  /** Carpeta de datos del host. */
  dataDir: string;
  /** El interruptor (`PHANTOM_DESKTOP_AGENT_BROWSER=on`). Apagado, no se abre socket ni se toca el descriptor. */
  enabled: boolean;
}

/**
 * Registra los canales `agent-browser:*` y devuelve lo que el arranque de la app engancha: avisar del proyecto
 * abierto, admitir la partición en `will-attach-webview` y cerrar al salir.
 */
export function registerAgentBrowser({ ipc, requireSender, identifier, send, link, dataDir, enabled }: AgentBrowserShell) {
  const pages = new AgentPages(snapshot => send('agent-browser:update', snapshot));
  const host: AgentHost = {
    request: (method, payload) => link().request(method, payload),
    project: () => { try { return link().project(); } catch { return null; } },
  };
  const bridge = enabled ? new AgentBrowserBridge({ dataDir, host, pages }) : undefined;
  let starting: Promise<void> | undefined;
  let projectId: string | null = null;
  /* El socket se abre con el primer proyecto conectado: antes puede no existir la carpeta del host. */
  const start = () => {
    if (!bridge || bridge.started() || starting) return;
    starting = bridge.start().then(() => { agentSession(); pages.enabled = true; pages.changed(); }, (error: unknown) => {
      console.error(`Navegador de agentes sin registrar: ${error instanceof Error ? error.message : String(error)}`);
    }).finally(() => { starting = undefined; });
  };
  ipc.handle('agent-browser:snapshot', event => { requireSender(event); return pages.snapshot(); });
  ipc.handle('agent-browser:attached', (event, id: unknown, contentsId: unknown) => {
    requireSender(event);
    if (typeof contentsId !== 'number' || !Number.isInteger(contentsId)) throw new Error('Página inválida');
    pages.attached(identifier(id), contentsId, event.sender);
  });
  /* Despertar desde el nodo: solo una vista de agente del proyecto abierto, con la dirección que guarda el host. */
  ipc.handle('agent-browser:wake', (event, id: unknown) => {
    requireSender(event);
    if (!pages.enabled) throw new Error('El navegador de agentes está apagado en esta app');
    const node = link().node(identifier(id));
    if (node?.type !== 'browser' || typeof node.data['agentKey'] !== 'string') throw new Error('El nodo no es una vista de agente del proyecto abierto');
    pages.wake(identifier(id), agentUrl(node.data['url']));
  });
  ipc.handle('agent-browser:sleep', (event, id: unknown) => { requireSender(event); pages.sleep(identifier(id)); });
  return {
    /** Al cambiar de proyecto las vistas se duermen: sus nodos son del lienzo anterior. */
    setProject(project: { id: string } | null) {
      const next = project?.id ?? null;
      if (next === projectId) return;
      projectId = next; pages.sleepAll();
      if (next) start();
    },
    /** `will-attach-webview` admite la partición de agentes solo con el navegador encendido (y su sesión ya acotada). */
    allows: (partition: unknown) => pages.enabled && partition === AGENT_BROWSER_PARTITION,
    /** `web-contents-created`: si el `<webview>` es de la partición de agentes, se queda con sus reglas y devuelve `true`. */
    adopt(contents: WebContents) {
      if (!pages.enabled || contents.session !== agentSession()) return false;
      keepInView(contents);
      return true;
    },
    close() { void bridge?.close(); },
  };
}
