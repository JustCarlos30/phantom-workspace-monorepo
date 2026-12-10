import { randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { zonedTimestamp } from './run-blockers.mjs';
import { executionRoute } from './engine-rules.mjs';

export const MAX_REROUTES = 3;
export const MAX_INHIBIT_MS = 12 * 60 * 60 * 1000;
export const WAIT_MARGIN_MS = 120_000;

const engines = new Set(['claude-code', 'opencode']);
const healthyStatuses = new Set(['ok', 'healthy', 'available']);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const counter = value => Number.isSafeInteger(value) && value >= 0;
const route = value => record(value) && text(value.client) && text(value.model);
// Misma regla que el resto del harness (engine-rules.executionRoute): openrouter/* es ejecutable aunque el modelo
// sea anthropic/claude-* u openai/codex-*; un claude/codex con proveedor directo no lo es en OpenCode.
const executable = value => route(value) && engines.has(value.client) && executionRoute(value.model)?.client === value.client;
const visitedRoutes = value => Array.isArray(value) && value.every(route);
const percent = value => Number.isFinite(value) && value >= 0;
const own = (value, key) => value && Object.hasOwn(value, key) ? value[key] : undefined;

// equivalents: { 'client:model': [{ client, model }, ...] }, in verified preference order.
// visited records prior routes; the caller records the old route and increments reroutes on dispatch.
// A route is advisory; dispatch still requires the original authorization, scope, budgets and checks.
export function decideRoute({ task, blocker, providers, enabledEngines, reroutes, now, equivalents }) {
  if (blocker?.category !== 'quota') return { action: 'notify', reason: 'not_quota' };
  if (!executable(task) || !counter(reroutes) || !Number.isFinite(now) ||
      (task.visited !== undefined && !visitedRoutes(task.visited))) return { action: 'notify', reason: 'invalid_route_state' };

  const enabled = enabledEngines instanceof Set ? enabledEngines : new Set(Array.isArray(enabledEngines) ? enabledEngines : []);
  const visited = new Set([task.client, ...(task.visited ?? []).map(({ client }) => client)]);
  const candidates = own(equivalents, `${task.client}:${task.model}`);
  if (reroutes < MAX_REROUTES && Array.isArray(candidates)) {
    for (const candidate of candidates) {
      if (!executable(candidate) || !enabled.has(candidate.client) || visited.has(candidate.client)) continue;
      const info = own(providers, candidate.client);
      if (info?.available === true && healthyStatuses.has(info.status) && Array.isArray(info.windows) &&
          info.windows.every(window => percent(window?.percent) && window.percent < 100)) {
        return { action: 'reroute', to: { client: candidate.client, model: candidate.model } };
      }
    }
  }

  if (!enabled.has(task.client)) return { action: 'notify', reason: 'engine_disabled' };
  const windows = own(providers, task.client)?.windows;
  const resets = Array.isArray(windows) ? windows.filter(window => percent(window?.percent) && window.percent >= 100)
    .map(window => zonedTimestamp(window.resetsAt)) : [];
  if (resets.some(at => !Number.isFinite(at))) return { action: 'notify', reason: 'unknown_quota_reset' };
  const retry = zonedTimestamp(blocker.retryAt);
  const at = Math.max(Number.isFinite(retry) ? retry : -Infinity, Math.max(...resets) + WAIT_MARGIN_MS);
  if (!(at > now) || !Number.isFinite(new Date(at).getTime())) return { action: 'notify', reason: 'unknown_quota_reset' };
  return { action: 'wait', notBefore: new Date(at).toISOString(), inhibit: at - now <= MAX_INHIBIT_MS };
}

function validate(entry) {
  if (!record(entry) || !text(entry.taskId) || !Number.isFinite(zonedTimestamp(entry.notBefore)) ||
      (Object.hasOwn(entry, 'lineage') && entry.lineage !== null && !record(entry.lineage)) ||
      (Object.hasOwn(entry, 'visited') && !visitedRoutes(entry.visited)) ||
      (Object.hasOwn(entry, 'reroutes') && (!counter(entry.reroutes) || entry.reroutes > MAX_REROUTES)) ||
      (Object.hasOwn(entry, 'attempt') && !counter(entry.attempt))) throw new TypeError('Invalid quota queue entry');
  return entry;
}

function atomicJSON(file, entries) {
  const dir = dirname(file), temporary = join(dir, `.${basename(file)}.${randomUUID()}.tmp`);
  const fd = openSync(temporary, 'wx', 0o600);
  try {
    try { writeFileSync(fd, JSON.stringify({ version: 1, entries }) + '\n'); fsyncSync(fd); }
    finally { closeSync(fd); }
    renameSync(temporary, file);
    const directory = openSync(dir, 'r');
    try { fsyncSync(directory); } finally { closeSync(directory); }
  } finally { rmSync(temporary, { force: true }); }
}

// Synchronous snapshots: list/due do not claim tasks. The dispatcher must serialize dispatch.
// enqueue upserts by taskId, preserving omitted metadata; complete removes by taskId.
// The caller supplies an existing state directory and one shared queue path for all writers.
// The SQLite sidecar is only a crash-released writer lock; JSON is the queue of record.
export function createQuotaQueue({ file, now = Date.now }) {
  file = resolve(file);
  function list() {
    let raw;
    try { raw = readFileSync(file, 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
    try {
      const data = JSON.parse(raw, (key, value) => {
        if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('Invalid JSON number');
        return value;
      });
      if (data?.version !== 1 || !Array.isArray(data.entries) || Object.keys(data).length !== 2) throw new Error('Invalid quota queue format');
      const entries = data.entries.map(validate);
      if (new Set(entries.map(({ taskId }) => taskId)).size !== entries.length) throw new Error('Duplicate taskId');
      return entries;
    } catch (error) { throw new Error(`Corrupt quota queue: ${file}`, { cause: error }); }
  }

  function change(update) {
    const lock = new DatabaseSync(`${file}.lock.sqlite`);
    try {
      lock.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
      const entries = list();
      const result = update(entries);
      if (result !== false) atomicJSON(file, entries);
      return result;
    } finally { lock.close(); }
  }

  return {
    enqueue(input) {
      validate(input);
      const entry = validate(JSON.parse(JSON.stringify(input, (key, value) => {
        if (value === undefined || typeof value === 'function' || typeof value === 'symbol' ||
            (typeof value === 'number' && !Number.isFinite(value))) throw new TypeError('Quota queue entry must be JSON data');
        return value;
      })));
      return change(entries => {
        const index = entries.findIndex(({ taskId }) => taskId === entry.taskId);
        if (index === -1) { entries.push(entry); return entry; }
        return (entries[index] = { ...entries[index], ...entry });
      });
    },
    due() {
      const at = now();
      return list().filter(({ notBefore }) => zonedTimestamp(notBefore) <= at);
    },
    complete(taskId) {
      if (!text(taskId)) throw new TypeError('Invalid taskId');
      return change(entries => {
        const index = entries.findIndex(entry => entry.taskId === taskId);
        if (index === -1) return false;
        entries.splice(index, 1);
        return true;
      });
    },
    list,
  };
}
