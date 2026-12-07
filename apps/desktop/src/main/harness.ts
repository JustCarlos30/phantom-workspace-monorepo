/**
 * Conexión de la app con el harness: un cliente MCP por HTTP hacia el servidor compartido de la instancia
 * (`phantom mcp --http`, servicio de systemd de usuario). La app nunca carga el harness ni abre su SQLite: el
 * harness corre con el Node del sistema y aquí solo se habla JSON-RPC por loopback con su token Bearer.
 *
 * Solo lectura por ahora: tareas del proyecto (`tasks list` + `show detail:full`) y su actividad en vivo
 * (`events/poll` de `phantom.task.activity`, con cursor). El token y la URL se quedan en el main; el renderer
 * recibe documentos de tareas ya leídos.
 */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Lo que el renderer sabe de la conexión. */
export type HarnessStatus =
  | { state: 'connecting' }
  | { state: 'connected'; version: string; workspace: string }
  | { state: 'off'; message: string };

/** Documento de `tasks show detail:full`: la tarea y su último run tal como los guarda el harness. */
export type HarnessTaskDocument = Record<string, unknown> & { id: string };

export interface HarnessListener {
  status(status: HarnessStatus): void;
  /** Una tarea nueva o cambiada, con su documento completo. */
  task(document: HarnessTaskDocument): void;
}

const PROTOCOL = '2026-07-28';
const MAX_TASKS = 100;
const RETRY_MS = 5000;

/** Mismo directorio de estado que la CLI: PHANTOM_HOME, luego $XDG_STATE_HOME/phantom, luego ~/.local/state/phantom. */
export function harnessData(env = process.env): string {
  if (env['PHANTOM_HOME']) return env['PHANTOM_HOME'];
  return join(env['XDG_STATE_HOME'] || join(homedir(), '.local', 'state'), 'phantom');
}

/** El repo que muestra la mesa: PHANTOM_WORKSPACE o la raíz git del directorio de arranque. */
async function workspaceRoot(env = process.env): Promise<string> {
  const start = env['PHANTOM_WORKSPACE'] || process.cwd();
  const { stdout } = await run('git', ['rev-parse', '--show-toplevel'], { cwd: start });
  return stdout.trim();
}

class RpcError extends Error {}

/** Sesión MCP Streamable HTTP mínima: initialize, peticiones JSON y respuestas JSON o SSE. */
class McpSession {
  private id: string | null = null;
  private seq = 0;
  constructor(private readonly url: string, private readonly token: string) {}

  async open(): Promise<{ version: string }> {
    const result = (await this.request('initialize', {
      protocolVersion: PROTOCOL,
      capabilities: {},
      clientInfo: { name: 'phantom-desktop', version: '0.0.0' },
    })) as { serverInfo?: { version?: string } };
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    return { version: result.serverInfo?.version ?? '?' };
  }

  async close(): Promise<void> {
    if (!this.id) return;
    await fetch(this.url, { method: 'DELETE', headers: this.headers() }).catch(() => undefined);
    this.id = null;
  }

  async tool<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const result = (await this.request('tools/call', { name, arguments: args })) as {
      isError?: boolean;
      content?: { type: string; text?: string }[];
    };
    const text = result.content?.find((part) => part.type === 'text')?.text ?? '';
    if (result.isError) throw new RpcError(text || `${name} falló`);
    return JSON.parse(text) as T;
  }

  async request(method: string, params: unknown): Promise<unknown> {
    const id = ++this.seq;
    const body = await this.post({ jsonrpc: '2.0', id, method, params });
    const message = body.find((item) => item && typeof item === 'object' && (item as { id?: unknown }).id === id) as
      | { result?: unknown; error?: { message?: string } }
      | undefined;
    if (!message) throw new RpcError(`Sin respuesta a ${method}`);
    if (message.error) throw new RpcError(message.error.message ?? `${method} falló`);
    return message.result;
  }

  private headers(): Record<string, string> {
    return {
      authorization: `Bearer ${this.token}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(this.id ? { 'mcp-session-id': this.id } : {}),
    };
  }

  /** Envía un mensaje y devuelve los mensajes JSON-RPC de la respuesta (cuerpo JSON o eventos SSE). */
  private async post(message: unknown): Promise<unknown[]> {
    const response = await fetch(this.url, { method: 'POST', headers: this.headers(), body: JSON.stringify(message) });
    const session = response.headers.get('mcp-session-id');
    if (session) this.id = session;
    if (response.status === 202) return [];
    const text = await response.text();
    if (!response.ok && !text) throw new RpcError(`HTTP ${response.status}`);
    if ((response.headers.get('content-type') ?? '').startsWith('text/event-stream')) {
      return text
        .split('\n')
        .filter((line) => line.startsWith('data: '))
        .map((line) => JSON.parse(line.slice(6)) as unknown);
    }
    return [JSON.parse(text) as unknown];
  }
}

interface PollResult {
  events: { data?: { taskId?: string } }[];
  cursor: string;
  hasMore: boolean;
  nextPollMs: number;
}

/**
 * Mantiene la conexión: conecta, carga las tareas, sigue la actividad y relee la tarea que cambia. Si el
 * servidor no está o se cae, avisa `off` y reintenta cada pocos segundos. Devuelve la desconexión.
 */
export function connectHarness(listener: HarnessListener): () => void {
  let stopped = false;
  let session: McpSession | null = null;
  let wake: (() => void) | null = null;
  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });

  const loop = async () => {
    while (!stopped) {
      listener.status({ state: 'connecting' });
      try {
        const data = harnessData();
        const discovery = JSON.parse(await readFile(join(data, 'mcp-http.json'), 'utf8')) as { url?: string };
        const token = (await readFile(join(data, 'mcp-http.token'), 'utf8')).trim();
        if (!discovery.url) throw new Error('mcp-http.json sin url');
        const workspace = await workspaceRoot();
        session = new McpSession(discovery.url, token);
        const { version } = await session.open();

        // Cursor primero: lo que pase mientras se cargan las tareas llega luego por el poll.
        let cursor: string | null = (
          (await session.request('events/poll', { name: 'phantom.task.activity', arguments: { workspace }, cursor: null })) as PollResult
        ).cursor;
        const show = (id: string) => session!.tool<HarnessTaskDocument>('tasks', { workspace, operation: 'show', id, detail: 'full' });
        const listed = await session.tool<{ tasks: { id: string }[] }>('tasks', { workspace, operation: 'list', limit: MAX_TASKS });
        for (const { id } of listed.tasks) listener.task(await show(id));
        listener.status({ state: 'connected', version, workspace });

        while (!stopped) {
          const poll = (await session.request('events/poll', {
            name: 'phantom.task.activity',
            arguments: { workspace },
            cursor,
            maxEvents: 200,
          })) as PollResult;
          cursor = poll.cursor;
          const changed = new Set(poll.events.map((event) => event.data?.taskId).filter((id): id is string => Boolean(id)));
          for (const id of changed) listener.task(await show(id));
          if (!poll.hasMore) await sleep(Math.max(poll.nextPollMs, 500));
        }
      } catch (error) {
        if (stopped) break;
        const message = error instanceof Error ? error.message : String(error);
        listener.status({
          state: 'off',
          message: /ENOENT|ECONNREFUSED|fetch failed/.test(message)
            ? 'El harness no está corriendo: inicia el servicio con `phantom mcp-service install`.'
            : message,
        });
        await session?.close();
        session = null;
        await sleep(RETRY_MS);
      }
    }
  };
  void loop();

  return () => {
    stopped = true;
    wake?.();
    void session?.close();
  };
}
