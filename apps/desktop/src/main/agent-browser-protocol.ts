/**
 * El protocolo del navegador de agentes, tal como lo habla el host actual (`host/agent-browser.mjs` y
 * `scripts/workspace-browser.mjs` de phantom-workspace): una petición JSON por conexión a un socket local
 * privado, que la sesión encuentra por el descriptor `<datos del host>/agent-browser.json`. Aquí están las
 * piezas sin Electron: validación, credencial de la sesión, descriptor, servidor, espera de HTTP, capturas y
 * la única función que se ejecuta dentro de la página. Diseño: docs/adr/0021-navegador-de-agentes.md.
 */
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { randomUUID, timingSafeEqual } from 'node:crypto';

/* ---------- Petición ---------- */

export const AGENT_COMMANDS = ['context', 'status', 'preview', 'open', 'read', 'click', 'fill', 'screenshot', 'console'] as const;
export type AgentCommand = (typeof AGENT_COMMANDS)[number];

/** Campos que admite cada comando: uno de más rechaza la petición entera. */
const FIELDS: Record<AgentCommand, readonly string[]> = {
  context: [], status: ['key'], preview: ['url', 'key', 'timeoutMs'], open: ['url', 'key', 'timeoutMs'],
  read: ['key', 'selector'], click: ['key', 'selector'], fill: ['key', 'selector', 'value'], screenshot: ['key'], console: ['key'],
};

export const LIMITS = {
  request: 65_536, payload: 32_768, url: 8192, selector: 2048, value: 16_384, text: 32_768, controls: 100,
  consoleEntries: 100, consoleMessage: 2048, connections: 16, socketMs: 75_000, operationMs: 10_000,
  capture: 8 * 1024 * 1024, captures: 16, capturesTotal: 64 * 1024 * 1024, descriptor: 16_384,
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validId(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error('ID de sesión o proyecto no válido');
  return value;
}

/** Solo http(s) (localhost incluido), sin credenciales en la dirección ni caracteres de control. */
export function agentUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > LIMITS.url || /[\u0000- \u007f]/.test(value)) throw new Error('URL no válida');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Usa una URL http:// o https://'); }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) throw new Error('Solo se permite HTTP(S) sin credenciales');
  return url.href;
}

export function viewKey(value: unknown = 'preview'): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(value)) throw new Error('key no válida');
  return value;
}

export function timeoutValue(value: unknown = 15_000): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 100 || value > 60_000) throw new Error('timeoutMs debe estar entre 100 y 60000');
  return value;
}

export interface AgentRequest {
  command: AgentCommand;
  payload: { url?: string; key?: string; timeoutMs?: number; selector?: string; value?: string };
  key: string;
  sessionId: string;
  workspaceId: string;
  token: string;
}

const plain = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Valida la línea recibida entera. No existe un comando que evalúe código ni uno que elija rutas de archivo. */
export function parseRequest(raw: unknown): AgentRequest {
  if (!plain(raw)) throw new Error('Petición browser no válida');
  const command = raw['command'] as AgentCommand;
  if (typeof command !== 'string' || !Object.hasOwn(FIELDS, command)) throw new Error('Comando browser no permitido');
  const payload = raw['payload'] ?? {};
  if (!plain(payload) || Object.keys(payload).some(key => !FIELDS[command].includes(key)) || Buffer.byteLength(JSON.stringify(payload)) > LIMITS.payload) throw new Error('Opciones browser no válidas');
  const key = viewKey(payload['key']);
  if (command === 'preview' || command === 'open') { agentUrl(payload['url']); timeoutValue(payload['timeoutMs']); }
  const selector = payload['selector'];
  if (command === 'click' || command === 'fill' || selector !== undefined) {
    if (typeof selector !== 'string' || !selector.trim() || selector.length > LIMITS.selector || selector.includes('\0')) throw new Error('Selector CSS no válido');
  }
  const value = payload['value'];
  if (command === 'fill' && (typeof value !== 'string' || value.length > LIMITS.value || value.includes('\0'))) throw new Error('Valor de input no válido');
  if (typeof raw['token'] !== 'string') throw new Error('Acceso browser no autorizado');
  return { command, payload: payload as AgentRequest['payload'], key, sessionId: validId(raw['sessionId']), workspaceId: validId(raw['workspaceId']), token: raw['token'] };
}

/* ---------- Archivos privados del host ---------- */

export const endpointFile = (dataDir: string) => path.join(dataDir, 'agent-browser.json');
export const credentialFile = (dataDir: string, sessionId: string) => path.join(dataDir, 'browser-terminals', `${validId(sessionId)}.json`);

/** Lee un JSON privado: archivo regular del mismo usuario, sin permisos para otros, sin seguir enlaces y pequeño. */
export function privateJson(filename: string): unknown {
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.uid !== process.getuid?.() || (stat.mode & 0o077) || stat.size > LIMITS.descriptor) throw new Error('Descriptor privado no válido');
    return JSON.parse(fs.readFileSync(fd, 'utf8'));
  } finally { fs.closeSync(fd); }
}

export interface Capability { token: string; workspaceId: string; nodeId: string }

/**
 * La credencial que el host escribió al lanzar la sesión (`provisionBrowserTerminal`) y borra cuando termina.
 * Sin archivo, con otro token o de otro proyecto, no hay acceso.
 */
export function authorize(dataDir: string, request: Pick<AgentRequest, 'sessionId' | 'workspaceId' | 'token'>): Capability {
  let stored: unknown;
  try { stored = privateJson(credentialFile(dataDir, request.sessionId)); } catch { throw new Error('Acceso browser no autorizado'); }
  if (!plain(stored) || typeof stored['token'] !== 'string' || typeof stored['workspaceId'] !== 'string' || typeof stored['nodeId'] !== 'string') throw new Error('Acceso browser no autorizado');
  const given = Buffer.from(request.token), expected = Buffer.from(stored['token']);
  if (given.length !== expected.length || !timingSafeEqual(given, expected) || stored['workspaceId'] !== request.workspaceId) throw new Error('Acceso browser no autorizado');
  return { token: stored['token'], workspaceId: stored['workspaceId'], nodeId: stored['nodeId'] };
}

/* ---------- Descriptor: quién es «el navegador» ---------- */

export interface Descriptor { socketPath: string; instanceId: string; version: 1; app?: string }

function readDescriptor(dataDir: string): Descriptor | null {
  try {
    const value = privateJson(endpointFile(dataDir));
    return plain(value) && typeof value['socketPath'] === 'string' && path.isAbsolute(value['socketPath']) && typeof value['instanceId'] === 'string' ? (value as unknown as Descriptor) : null;
  } catch { return null; }
}

function writeDescriptor(dataDir: string, descriptor: Descriptor) {
  const target = endpointFile(dataDir), temporary = `${target}.${randomUUID()}`;
  fs.writeFileSync(temporary, JSON.stringify(descriptor), { mode: 0o600, flag: 'wx' });
  fs.renameSync(temporary, target);
}

/**
 * El descriptor es un único archivo que el host da a todas las sesiones: solo una app puede ser el navegador a la
 * vez y gana la última que escribe. Para convivir con la app anterior sin romperla:
 * - al registrarse guarda el descriptor que hubiera (el de la otra app);
 * - si la otra app escribe después, cede y no pelea; si el descriptor desaparece (la otra cerró), se vuelve a registrar;
 * - al cerrar, si el descriptor sigue siendo el suyo, devuelve el de la otra app (si la había) o lo borra.
 */
export class Registration {
  readonly instanceId = randomUUID();
  private displaced: Descriptor | null = null;
  private watcher: fs.FSWatcher | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private released = false;
  constructor(private readonly dataDir: string, private readonly socketPath: string, private readonly changed: (registered: boolean) => void = () => {}) {}

  private mine(descriptor: Descriptor | null) { return descriptor?.instanceId === this.instanceId; }
  private write() { writeDescriptor(this.dataDir, { socketPath: this.socketPath, instanceId: this.instanceId, version: 1, app: 'phantom-desktop' }); }
  /** ¿Las sesiones nos encuentran ahora mismo? */
  registered() { return this.mine(readDescriptor(this.dataDir)); }

  register() {
    const current = readDescriptor(this.dataDir);
    if (current && !this.mine(current)) this.displaced = current;
    this.write();
    this.watcher = fs.watch(this.dataDir, (_event, filename) => {
      if (filename !== path.basename(endpointFile(this.dataDir)) || this.released) return;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.reconcile(), 50);
    });
    this.watcher.on('error', () => {});
    this.changed(true);
  }

  private reconcile() {
    if (this.released) return;
    const current = readDescriptor(this.dataDir);
    if (this.mine(current)) return;
    if (current) { this.displaced = current; this.changed(false); return; }
    /* Nadie registrado: la otra app cerró y borró el suyo. */
    this.displaced = null;
    try { this.write(); this.changed(true); } catch { this.changed(false); }
  }

  /** Síncrono: se llama al salir la app, cuando ya no hay tiempo para esperar nada. */
  release() {
    this.released = true;
    clearTimeout(this.timer);
    this.watcher?.close();
    if (!this.registered()) return;
    try {
      if (this.displaced) writeDescriptor(this.dataDir, this.displaced);
      else fs.unlinkSync(endpointFile(this.dataDir));
    } catch { /* El descriptor ya no está. */ }
  }
}

/* ---------- Servidor: una petición por conexión ---------- */

export interface RpcServer { close(): Promise<void> }

export async function serveRpc(socketPath: string, perform: (request: unknown) => Promise<unknown>): Promise<RpcServer> {
  const sockets = new Set<net.Socket>();
  const server = net.createServer(socket => {
    if (sockets.size >= LIMITS.connections) { socket.destroy(); return; }
    sockets.add(socket); socket.setEncoding('utf8'); socket.setTimeout(LIMITS.socketMs, () => socket.destroy());
    let buffer = '', received = false;
    socket.on('error', () => {}); socket.on('close', () => sockets.delete(socket));
    socket.on('data', (chunk: string) => {
      if (received) { socket.destroy(); return; }
      buffer += chunk;
      if (Buffer.byteLength(buffer) > LIMITS.request) { socket.destroy(); return; }
      const index = buffer.indexOf('\n');
      if (index < 0) return;
      received = true;
      const reply = (value: unknown) => { if (!socket.destroyed) socket.end(`${JSON.stringify(value)}\n`); };
      Promise.resolve().then(() => {
        if (buffer.slice(index + 1).trim()) throw new Error('Una petición por conexión');
        return perform(JSON.parse(buffer.slice(0, index)));
      }).then(result => reply({ result }), (error: unknown) => reply({ error: error instanceof Error ? error.message : String(error) }));
    });
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(socketPath, resolve); });
  fs.chmodSync(socketPath, 0o600);
  return {
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>(resolve => server.close(() => resolve()));
    },
  };
}

/* ---------- Espera de HTTP ---------- */

/** Espera a que la dirección conteste 2xx o 3xx. No navega, no sigue redirecciones y comparte un único plazo. */
export async function waitForHttp(value: string, { timeoutMs = 15_000, signal }: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<string> {
  const url = agentUrl(value), end = Date.now() + timeoutValue(timeoutMs);
  do {
    signal?.throwIfAborted();
    const ready = await new Promise<boolean>(resolve => {
      const request = (url.startsWith('https:') ? https : http).get(url, { ...(signal ? { signal } : {}), headers: { 'User-Agent': 'Phantom-Workspace-Readiness' } }, response => {
        const status = response.statusCode ?? 0;
        response.destroy(); resolve(status >= 200 && status < 400);
      });
      request.setTimeout(Math.max(1, Math.min(1000, end - Date.now())), () => request.destroy());
      request.once('error', () => resolve(false));
    });
    if (ready) return url;
    signal?.throwIfAborted();
    if (Date.now() < end) await new Promise(resolve => setTimeout(resolve, Math.min(100, Math.max(1, end - Date.now()))));
  } while (Date.now() < end);
  throw new Error(`HTTP readiness timeout (${timeoutMs}ms): ${url}`);
}

/* ---------- Capturas ---------- */

const within = (candidate: string, root: string) => { const relative = path.relative(root, candidate); return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative)); };

/**
 * Guarda una captura donde la guardaba la app anterior: `<datos del host>/browser-artifacts/<proyecto>/<uuid>.png`.
 * La ruta no la elige quien llama; carpetas privadas, sin seguir enlaces, y como mucho 16 capturas o 64 MiB por proyecto.
 */
export function saveCapture(dataDir: string, workspaceId: string, bytes: Buffer): { path: string; bytes: number; mimeType: 'image/png' } {
  validId(workspaceId);
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > LIMITS.capture) throw new Error('Captura vacía o mayor que el límite de 8 MiB');
  const canonical = fs.realpathSync(dataDir);
  let dir = canonical;
  for (const name of ['browser-artifacts', workspaceId]) {
    dir = path.join(dir, name);
    try { fs.mkdirSync(dir, { mode: 0o700 }); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    const stat = fs.lstatSync(dir);
    if (!stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== process.getuid?.() || (stat.mode & 0o077) || !within(fs.realpathSync(dir), canonical)) throw new Error('Ruta de capturas no autorizada');
  }
  const files = fs.readdirSync(dir).map(name => {
    if (!/^[0-9a-f-]{36}\.png$/.test(name)) throw new Error('Contenido de capturas no válido');
    const filename = path.join(dir, name), stat = fs.lstatSync(filename);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Captura no válida');
    return { filename, size: stat.size, time: stat.mtimeMs };
  }).sort((a, b) => a.time - b.time);
  let total = files.reduce((sum, file) => sum + file.size, 0);
  while (files.length >= LIMITS.captures || total + bytes.length > LIMITS.capturesTotal) {
    const oldest = files.shift();
    if (!oldest) break;
    fs.unlinkSync(oldest.filename); total -= oldest.size;
  }
  const filename = path.join(dir, `${randomUUID()}.png`);
  const fd = fs.openSync(filename, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY | fs.constants.O_NOFOLLOW, 0o600);
  try { fs.writeFileSync(fd, bytes); } finally { fs.closeSync(fd); }
  return { path: filename, bytes: bytes.length, mimeType: 'image/png' };
}

/* ---------- Dentro de la página ---------- */

/**
 * La única función que corre dentro de la página. Es texto fijo: el selector y el valor entran como JSON, nunca
 * como código. Lee texto y controles (sin contraseñas), pulsa un elemento visible o rellena un campo de texto.
 */
const PAGE_OPERATION = `function ({ command, selector, value }) {
  try {
    const matches = selector ? document.querySelectorAll(selector) : null;
    if (command === 'read') {
      const element = selector ? matches[0] : document.body;
      if (!element) throw new Error('Selector sin coincidencias');
      const text = (element.innerText ?? element.textContent ?? '').slice(0, ${LIMITS.text});
      const controlSelector = 'input,textarea,select,button,a';
      const controls = [...(element.matches(controlSelector) ? [element] : []), ...element.querySelectorAll(controlSelector)].slice(0, ${LIMITS.controls}).map(el => ({
        tag: el.tagName.toLowerCase(), id: el.id.slice(0, 256), name: (el.getAttribute('aria-label') || el.getAttribute('name') || '').slice(0, 256),
        text: (el.innerText || '').slice(0, 256), value: el.type === 'password' ? '[redacted]' : String(el.value ?? '').slice(0, 512),
      }));
      return { url: location.href.slice(0, 8192), title: document.title.slice(0, 1024), text, controls, truncated: text.length === ${LIMITS.text} };
    }
    if (matches.length !== 1) throw new Error('El selector debe identificar exactamente un elemento');
    const el = matches[0];
    if (!(el instanceof HTMLElement) || !el.getClientRects().length || getComputedStyle(el).visibility !== 'visible' || el.disabled) throw new Error('Elemento no interactuable');
    el.scrollIntoView({ block: 'center', inline: 'center' });
    el.focus();
    if (command === 'click') { el.click(); return { clicked: true }; }
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || el.readOnly ||
      (el instanceof HTMLInputElement && !['text', 'search', 'email', 'url', 'tel', 'password', 'number', 'date', 'datetime-local', 'month', 'time', 'week'].includes(el.type))) throw new Error('El elemento no admite fill');
    const prototype = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { filled: true };
  } catch (error) { return { agentError: String(error.message || error).slice(0, 2048) }; }
}`;

/** El script que el main ejecuta en la página para `read`, `click` y `fill`. */
export function pageScript(command: 'read' | 'click' | 'fill', payload: { selector?: string; value?: string }): string {
  const args = { command, ...(payload.selector !== undefined ? { selector: payload.selector } : {}), ...(command === 'fill' ? { value: payload.value } : {}) };
  return `(${PAGE_OPERATION})(${JSON.stringify(args)})`;
}
