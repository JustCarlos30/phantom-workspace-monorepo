// Ledger de uso: qué herramientas de Phantom se usan de verdad (memoria, índice, skills, tareas), desde qué
// cliente y en qué sesión. Mide si las sesiones consultan memoria al empezar, citan con el índice y guardan,
// corrigen o retiran memoria al cerrar. Archivo propio (usage.sqlite): no toca esquemas compartidos con harness
// anteriores. Registrar nunca rompe la llamada: si el ledger falla, se pierde la fila, no la respuesta.
// (src/ledger.mjs es otro: tokens y costo por intento.)
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const RETENTION_MS = 90 * 86_400_000;
export const MEMORY_WRITES = new Set(['memory_add', 'memory_edit', 'memory_retire']);
const INDEX_TOOLS = new Set(['context', 'source']);

export class UsageLedger {
  constructor(file) {
    if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=2000;
      CREATE TABLE IF NOT EXISTS usage(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, session TEXT, client TEXT NOT NULL,
        source TEXT NOT NULL, workspace TEXT, tool TEXT NOT NULL, operation TEXT, ok INTEGER NOT NULL, ms REAL, error TEXT, metrics TEXT);
      CREATE INDEX IF NOT EXISTS usage_at ON usage(at);
      CREATE INDEX IF NOT EXISTS usage_session ON usage(session);`);
    this.db.prepare('DELETE FROM usage WHERE at<?').run(new Date(Date.now() - RETENTION_MS).toISOString());
    this.insert = this.db.prepare('INSERT INTO usage(at,session,client,source,workspace,tool,operation,ok,ms,error,metrics) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  }
  record({ session = null, client = 'generic', source = 'mcp', workspace = null, tool, operation = null, ok = true, ms = null, error = null, metrics = null, at = new Date().toISOString() }) {
    try {
      this.insert.run(at, session, client, source, workspace, tool, operation, ok ? 1 : 0, ms === null ? null : Math.round(ms * 10) / 10,
        error ? String(error).slice(0, 300) : null, metrics ? JSON.stringify(metrics) : null);
    } catch { /* el ledger nunca rompe la llamada */ }
  }
  rows({ since = '', workspace = null } = {}) {
    return this.db.prepare('SELECT * FROM usage WHERE at>=? AND (? IS NULL OR workspace=? OR workspace IS NULL) ORDER BY id')
      .all(since, workspace, workspace).map(row => ({ ...row, ok: Boolean(row.ok), metrics: row.metrics ? JSON.parse(row.metrics) : null }));
  }
  close() { this.db.close(); }
}

// Métricas pequeñas por herramienta: lo justo para saber si sirvió, nunca el contenido.
export function usageMetrics(tool, args, result) {
  if (!result || typeof result !== 'object') return null;
  if (tool === 'context') return { sources: result.sources?.length ?? 0, stale: result.staleSourceCount ?? 0,
    memory: Array.isArray(result.memory) ? result.memory.length : Object.values(result.memory ?? {}).filter(Array.isArray).reduce((n, list) => n + list.length, 0),
    index: result.index?.status ?? null, query: typeof args?.query === 'string' && args.query.trim() !== '', path: args?.path ?? '.' };
  if (tool === 'source') return { status: result.status ?? null };
  if (tool === 'docs') return { total: result.total ?? 0, stale: result.stale ?? 0 };
  if (tool === 'memory_query') {
    const list = Array.isArray(result) ? result : ['memories', 'history', 'records', 'results'].map(k => result[k]).find(Array.isArray);
    return { operation: args?.operation ?? null, results: list ? list.length : null };
  }
  if (MEMORY_WRITES.has(tool)) return { id: result.id ?? args?.id ?? null, key: result.key ?? args?.key ?? null, kind: result.kind ?? null, revision: result.revision ?? null };
  if (tool === 'skills_load' || tool === 'skills_resource') return { skill: result.ref?.id ?? null };
  if (tool === 'skills_resolve') return { results: result.skills?.length ?? 0 };
  if (tool === 'tasks') return { total: result.total ?? null, status: result.status ?? null };
  return null;
}

export function sinceIso(value, now = Date.now()) {
  if (!value) return new Date(now - 7 * 86_400_000).toISOString();
  const match = /^(\d+)([hd])$/.exec(value);
  if (!match) throw new Error('--since: usa Nh o Nd (p. ej. 24h, 7d)');
  return new Date(now - Number(match[1]) * (match[2] === 'h' ? 3_600_000 : 86_400_000)).toISOString();
}

// Resumen de una pantalla: uso por herramienta y cuántas sesiones siguen el ciclo
// consultar → citar → consolidar que pide AGENTS.md.
export function usageSummary(ledger, { since, workspace } = {}) {
  const from = sinceIso(since), rows = ledger.rows({ since: from, workspace });
  const calls = rows.filter(row => row.tool !== 'session.start'), tools = {};
  for (const row of calls) {
    const entry = tools[row.tool] ??= { calls: 0, errors: 0, totalMs: 0 };
    entry.calls++; if (!row.ok) entry.errors++; entry.totalMs += row.ms ?? 0;
  }
  for (const entry of Object.values(tools)) { entry.avgMs = Math.round(entry.totalMs / entry.calls); delete entry.totalMs; }
  const sessions = new Map();
  for (const row of rows) {
    if (!row.session) continue;
    const s = sessions.get(row.session) ?? { client: row.client, calls: [] };
    if (row.tool !== 'session.start') s.calls.push(row);
    sessions.set(row.session, s);
  }
  const list = [...sessions.values()];
  const used = names => list.filter(s => s.calls.some(row => row.ok && names.has(row.tool))).length;
  const contexts = calls.filter(row => row.ok && row.tool === 'context');
  const writes = calls.filter(row => row.ok && MEMORY_WRITES.has(row.tool));
  return {
    since: from, workspace: workspace ?? null, calls: calls.length, tools,
    sessions: {
      total: list.length,
      byClient: list.reduce((acc, s) => ({ ...acc, [s.client]: (acc[s.client] ?? 0) + 1 }), {}),
      noPhantomUse: list.filter(s => !s.calls.length).length,
      memoryQueried: used(new Set(['memory_query'])),
      memoryFirst: list.filter(s => s.calls[0]?.tool === 'memory_query').length,
      indexUsed: used(INDEX_TOOLS),
      memoryWritten: used(MEMORY_WRITES),
    },
    index: { contextCalls: contexts.length, emptyResults: contexts.filter(row => !row.metrics?.sources).length,
      staleSources: contexts.reduce((sum, row) => sum + (row.metrics?.stale ?? 0), 0),
      citationsRead: calls.filter(row => row.ok && row.tool === 'source').length },
    memory: { added: writes.filter(r => r.tool === 'memory_add').length, edited: writes.filter(r => r.tool === 'memory_edit').length,
      retired: writes.filter(r => r.tool === 'memory_retire').length,
      recent: writes.slice(-20).map(row => ({ at: row.at, tool: row.tool, client: row.client, ...(row.metrics ?? {}) })) },
    errors: calls.filter(row => !row.ok).slice(-10).map(row => ({ at: row.at, tool: row.tool, error: row.error })),
  };
}
