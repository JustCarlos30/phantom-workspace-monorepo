/** Réplica de lectura: carga completa, replay desde antes de cargar y reemplazo atómico al reconectar. */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { taskDocumentSchema, taskPageSchema, taskPollSchema } from 'phantom-harness/task-protocol';
import type { HarnessStatus, HarnessTaskDocument } from '../shared/harness';
import { McpSession } from './mcp-session';

const run = promisify(execFile);
export function harnessData(env = process.env): string {
  return env['PHANTOM_HOME'] || join(env['XDG_STATE_HOME'] || join(homedir(), '.local', 'state'), 'phantom');
}

export async function location(signal: AbortSignal, workspace?: string) {
  const data = harnessData();
  const discovery = JSON.parse(await readFile(join(data, 'mcp-http.json'), 'utf8')) as { url?: string };
  const token = (await readFile(join(data, 'mcp-http.token'), 'utf8')).trim();
  if (!discovery.url) throw new Error('mcp-http.json sin url');
  const { stdout } = await run('git', ['rev-parse', '--show-toplevel'], { cwd: workspace || process.env['PHANTOM_WORKSPACE'] || process.cwd(), signal, timeout: 5000 });
  return { url: discovery.url, token, workspace: stdout.trim() };
}

export interface HarnessListener {
  status(status: HarnessStatus): void;
  replace(tasks: HarnessTaskDocument[], status: HarnessStatus): void;
  tasks(tasks: HarnessTaskDocument[]): void;
}
interface ConnectionOptions {
  workspace?: string;
  locate?: typeof location;
  fetch?: typeof fetch;
  retryMs?: number;
  pollFloorMs?: number;
  refreshMs?: number;
  requestTimeoutMs?: number;
}

export function connectHarness(listener: HarnessListener, options: ConnectionOptions = {}) {
  const abort = new AbortController(), signal = abort.signal;
  const notify = (fn: () => void) => { signal.throwIfAborted(); fn(); };
  const done = (async () => {
    while (!signal.aborted) {
      const attempt = new AbortController();
      let session: McpSession | undefined;
      try {
        notify(() => listener.status({ state: 'connecting' }));
        const { url, token, workspace } = await (options.locate ?? location)(signal, options.workspace);
        signal.throwIfAborted();
        session = new McpSession(url, token, AbortSignal.any([signal, attempt.signal]), options.requestTimeoutMs, options.fetch);
        const { version } = await session.open();
        const client = session;
        const poll = (cursor: string | null) => client.request('events/poll', { name: 'phantom.task.activity', arguments: { workspace }, cursor, maxEvents: 200 }).then((value) => taskPollSchema.parse(value));
        // Cursor antes de cualquier lectura: los cambios durante la carga se reproducen después.
        let cursor = (await poll(null)).cursor;
        const known = new Map<string, HarnessTaskDocument>();
        const read = async (ids: string[]) => {
          const pending = [...new Set(ids)], documents: HarnessTaskDocument[] = [];
          let index = 0;
          await Promise.all(Array.from({ length: Math.min(6, pending.length) }, async () => {
            while (index < pending.length) {
              signal.throwIfAborted();
              const id = pending[index++]!;
              const document = taskDocumentSchema.parse(await client.tool('tasks', { workspace, operation: 'show', id, detail: 'full' }));
              if (document.id !== id) throw new Error('El harness devolvió otra tarea');
              documents.push(document);
            }
          }));
          signal.throwIfAborted();
          return documents;
        };
        const apply = (documents: HarnessTaskDocument[]) => { for (const document of documents) known.set(document.id, document); };
        const ids = new Set<string>();
        for (let offset = 0; ;) {
          const page = taskPageSchema.parse(await client.tool('tasks', { workspace, operation: 'list', limit: 100, offset }));
          if (page.offset !== offset || page.truncated && !page.tasks.length) throw new Error('Paginación de tareas sin avance');
          for (const task of page.tasks) ids.add(task.id);
          offset += page.tasks.length;
          if (!page.truncated) break;
        }
        apply(await read([...ids]));
        const replay = async () => {
          const changed = new Map<string, HarnessTaskDocument>();
          let more: boolean, nextPollMs: number;
          do {
            const page = await poll(cursor);
            if (page.truncated) throw new Error('El feed truncó eventos; se requiere una nueva foto');
            const documents = await read(page.events.map((event) => event.data.taskId));
            apply(documents);
            for (const document of documents) changed.set(document.id, document);
            cursor = page.cursor; // Solo después de leer y validar todas las tareas de este lote.
            more = page.hasMore; nextPollMs = page.nextPollMs;
          } while (more);
          return { changed: [...changed.values()], nextPollMs };
        };
        await replay();
        notify(() => listener.replace([...known.values()], { state: 'connected', version, workspace }));
        let refreshed = Date.now();
        while (!signal.aborted) {
          const { changed, nextPollMs } = await replay();
          // La muerte de un controlador no escribe eventos: revalida las tareas activas con un solo reloj.
          if (Date.now() - refreshed >= (options.refreshMs ?? 15_000)) {
            const active = [...known.values()].filter((task) => ['running', 'verifying', 'recovering'].includes(task.status));
            const observed = await read(active.map((task) => task.id));
            for (const document of observed) if (JSON.stringify(document) !== JSON.stringify(known.get(document.id))) changed.push(document);
            apply(observed); refreshed = Date.now();
          }
          if (changed.length) notify(() => listener.tasks(changed));
          await sleep(Math.max(nextPollMs, options.pollFloorMs ?? 500), undefined, { signal });
        }
      } catch (error) {
        if (signal.aborted) break;
        const message = error instanceof Error ? error.message : String(error);
        listener.status({ state: 'off', message: /ENOENT|ECONNREFUSED|fetch failed/.test(message) ? 'El harness no está corriendo: inicia el servicio con `phantom mcp-service install`.' : message });
      } finally { attempt.abort(); await session?.close(); }
      if (!signal.aborted) {
        try { await sleep(options.retryMs ?? 5000, undefined, { signal }); }
        catch { break; }
      }
    }
  })();
  return { done, async stop() { abort.abort(); await done; } };
}
