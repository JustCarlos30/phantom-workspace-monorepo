import fs from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { codexQuota, claudeLimitHits, openRouterLimitHits } from './ledger-sources.mjs';

const exists = async directory => {
  try { return (await fs.stat(directory)).isDirectory(); }
  catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false; throw error; }
};
const day = time => {
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const KINDS = new Set(['5-hour', 'weekly', 'session']);

export const limitsCache = () => ({ codex: new Map(), claude: new Map() });

/** Base de datos de OpenCode del usuario (XDG_DATA_HOME o ~/.local/share/opencode/opencode.db; OPENCODE_DB la sustituye). */
export function defaultOpenCodeDb(env = process.env, home = homedir()) {
  if (env.OPENCODE_DB) return path.resolve(env.OPENCODE_DB);
  return path.join(env.XDG_DATA_HOME ? path.resolve(env.XDG_DATA_HOME) : path.join(home, '.local/share'), 'opencode/opencode.db');
}

const exists_file = async file => {
  try { return (await fs.stat(file)).isFile(); }
  catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false; throw error; }
};

/**
 * Uso de proveedores para la barra de sesiones. Sin dato, el campo falta.
 * `cache` (limitsCache(), del llamador que repite la lectura) evita releer las transcripciones que no cambiaron.
 */
export async function limitsStatus({ codexDir, claudeDir, opencodeDb, now = Date.now(), cache }) {
  const providers = [];

  const codexConnected = await exists(codexDir);
  const codex = { id: 'codex', label: 'Codex', connected: codexConnected };
  if (codexConnected) {
    const quota = await codexQuota(codexDir, { cache: cache?.codex });
    if (quota) {
      if (Number.isFinite(quota.usedPercent)) codex.usedPercent = quota.usedPercent;
      if (Number.isFinite(quota.windowMinutes)) codex.windowMinutes = quota.windowMinutes;
      codex.resetsAt = quota.resetsAt ?? null;
    }
  }

  const claudeConnected = await exists(claudeDir);
  const claude = { id: 'claude', label: 'Claude', connected: claudeConnected };
  if (claudeConnected) {
    const hits = await claudeLimitHits(claudeDir, { since: day(now - 7 * 86400000), cache: cache?.claude });
    const classes = new Map();
    for (const hit of hits) {
      const kind = KINDS.has(hit.class) ? hit.class : 'other';
      const entry = classes.get(kind) ?? { kind, count: 0, resetsAt: null, active: null, last: null };
      entry.count++;
      if (!entry.last || hit.at > entry.last) { entry.last = hit.at; entry.resetsAt = hit.resetsAt ?? null; }
      classes.set(kind, entry);
    }
    claude.notices = [...classes.values()].map(({ kind, count, resetsAt }) => {
      const reset = resetsAt ? new Date(resetsAt).getTime() : NaN;
      return { kind, count, resetsAt, active: Number.isNaN(reset) ? null : reset > now };
    });
  }

  providers.push(claude, codex);

  // OpenRouter (vía OpenCode): avisos 429 de los últimos 7 días en la base de OpenCode. Sin `opencodeDb`, no se lee.
  if (opencodeDb) {
    const connected = await exists_file(opencodeDb);
    const openrouter = { id: 'openrouter', label: 'OpenRouter', connected };
    if (connected) {
      const hits = await openRouterLimitHits(opencodeDb, { since: day(now - 7 * 86400000) });
      if (hits.length) {
        const last = hits.at(-1), reset = last.resetsAt ? Date.parse(last.resetsAt) : NaN;
        openrouter.notices = [{ kind: 'rate', count: hits.length, resetsAt: last.resetsAt, active: Number.isNaN(reset) ? null : reset > now }];
      } else openrouter.notices = [];
    }
    providers.push(openrouter);
  }
  return { providers };
}
