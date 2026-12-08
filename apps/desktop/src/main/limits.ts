/** Uso de proveedores para la barra de sesiones: lo lee del harness (herramienta `limits`), cada minuto. */
import { setTimeout as sleep } from 'node:timers/promises';
import type { HarnessProviders } from '../shared/harness';
import { location } from './harness';
import { McpSession } from './mcp-session';

const NOTICE_KINDS = new Set(['5-hour', 'weekly', 'session', 'other']);
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('limits: se esperaba un objeto');
  return value as Record<string, unknown>;
};
const optionalNumber = (value: unknown, name: string): number | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`limits: ${name} no es un número`);
  return value;
};

/** Valida la respuesta de `limits` en la frontera; lo que no encaja se rechaza, no se corrige. */
export function parseProviders(value: unknown): HarnessProviders {
  const { providers } = object(value);
  if (!Array.isArray(providers)) throw new Error('limits: falta providers');
  return providers.map((raw) => {
    const item = object(raw);
    if (typeof item['id'] !== 'string' || typeof item['label'] !== 'string' || typeof item['connected'] !== 'boolean') throw new Error('limits: proveedor inválido');
    const usedPercent = optionalNumber(item['usedPercent'], 'usedPercent');
    const windowMinutes = optionalNumber(item['windowMinutes'], 'windowMinutes');
    const resetsAt = item['resetsAt'];
    if (resetsAt !== undefined && resetsAt !== null && typeof resetsAt !== 'string') throw new Error('limits: resetsAt inválido');
    if (item['notices'] !== undefined && !Array.isArray(item['notices'])) throw new Error('limits: notices inválido');
    const notices = (item['notices'] as unknown[] | undefined)?.map((notice) => {
      const entry = object(notice);
      if (typeof entry['kind'] !== 'string' || !NOTICE_KINDS.has(entry['kind']) || typeof entry['count'] !== 'number') throw new Error('limits: aviso inválido');
      const at = entry['resetsAt'] ?? null, active = entry['active'] ?? null;
      if ((at !== null && typeof at !== 'string') || (active !== null && typeof active !== 'boolean')) throw new Error('limits: aviso inválido');
      return { kind: entry['kind'] as 'weekly', count: entry['count'], resetsAt: at as string | null, active: active as boolean | null };
    });
    return {
      id: item['id'], label: item['label'], connected: item['connected'],
      ...(usedPercent !== undefined ? { usedPercent } : {}), ...(windowMinutes !== undefined ? { windowMinutes } : {}),
      ...(resetsAt !== undefined ? { resetsAt: resetsAt as string | null } : {}), ...(notices ? { notices } : {}),
    };
  });
}

export interface LimitsListener {
  /** `null`: el harness no da el uso (sin conexión o sin la herramienta); la barra no pinta límites. */
  providers(providers: HarnessProviders | null): void;
}
interface LimitsOptions { workspace?: string; locate?: typeof location; fetch?: typeof fetch; refreshMs?: number; retryMs?: number; requestTimeoutMs?: number }
/**
 * `limits` recorre las transcripciones de Claude de la semana: medido entre 2,7 y 13,5 s con 2 GB (2026-12-07).
 * Con los 15 s por defecto de `McpSession` la lectura caducaba bajo carga y la barra se quedaba sin uso.
 */
const LIMITS_TIMEOUT_MS = 60_000;

export function watchLimits(listener: LimitsListener, options: LimitsOptions = {}) {
  const abort = new AbortController(), signal = abort.signal;
  const done = (async () => {
    while (!signal.aborted) {
      let session: McpSession | undefined;
      try {
        const { url, token, workspace } = await (options.locate ?? location)(signal, options.workspace);
        session = new McpSession(url, token, signal, options.requestTimeoutMs ?? LIMITS_TIMEOUT_MS, options.fetch);
        await session.open();
        while (!signal.aborted) {
          signal.throwIfAborted();
          listener.providers(parseProviders(await session.tool('limits', { workspace })));
          await sleep(options.refreshMs ?? 60_000, undefined, { signal });
        }
      } catch {
        if (signal.aborted) break;
        listener.providers(null);
      } finally { await session?.close(); }
      if (!signal.aborted) {
        try { await sleep(options.retryMs ?? 30_000, undefined, { signal }); }
        catch { break; }
      }
    }
  })();
  return { done, async stop() { abort.abort(); await done; } };
}
