import { createReadStream, promises as fs } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const integer = value => Number.isFinite(Number(value)) ? Math.trunc(Number(value)) : 0;
const modelName = (provider, model) => model ? (model.includes('/') || !provider ? model : `${provider}/${model}`) : null;
const parse = value => {
  if (typeof value !== 'string') return value ?? null;
  try { return JSON.parse(value); } catch { return null; }
};
const bytes = value => value == null ? 0 : Buffer.byteLength(typeof value === 'string' ? value : JSON.stringify(value));
const iso = value => {
  if (value == null) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const localDay = timestamp => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

function record(source, sessionId, timestamp) {
  const startedAt = iso(timestamp) ?? new Date(0).toISOString();
  return {
    source, sessionId, parentId: null, kind: 'main', project: null, model: null,
    effort: null, startedAt, day: localDay(startedAt), calls: 0,
    tokens: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0 },
    maxContext: 0, compacted: null, outcome: null, durationMs: null,
    tools: {}, imageReads: 0, cost: null,
  };
}

function tool(record, name) {
  // Tool names come from logs and may include Object.prototype property names.
  if (!Object.hasOwn(record.tools, name)) {
    Object.defineProperty(record.tools, name, { value: { calls: 0, outputBytes: 0 }, enumerable: true });
  }
  return record.tools[name];
}

function finish(records, since) {
  return records.filter(item => !since || item.day >= since);
}

async function* jsonFiles(directory) {
  let entries;
  try { entries = await fs.readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* jsonFiles(filename);
    else if (entry.isFile() && entry.name.endsWith('.jsonl')) yield filename;
  }
}

// `marker`: texto que una línea debe contener, tal cual, para interesar al llamador; las demás no se parsean.
async function* jsonLines(filename, marker) {
  const stream = createReadStream(filename, { encoding: 'utf8' });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (marker && !line.includes(marker)) continue;
      const value = parse(line);
      if (value && typeof value === 'object') yield value;
    }
  } finally {
    lines.close();
    stream.destroy();
  }
}

/**
 * Un valor por archivo, en el orden de jsonFiles. `cache` (Map del llamador: ruta → { size, mtimeMs, value }) evita
 * releer un archivo con el mismo tamaño y mtime, y olvida los que ya no se visitan. `skip(stat)` lo salta sin leerlo.
 */
async function* fileValues(directory, extract, { cache, skip } = {}) {
  const visited = new Set();
  for await (const filename of jsonFiles(directory)) {
    let value;
    if (cache || skip) {
      const stat = await fs.stat(filename);
      if (skip?.(stat)) continue;
      visited.add(filename);
      const known = cache?.get(filename);
      if (known && known.size === stat.size && known.mtimeMs === stat.mtimeMs) value = known.value;
      else {
        value = await extract(filename);
        cache?.set(filename, { size: stat.size, mtimeMs: stat.mtimeMs, value });
      }
    } else value = await extract(filename);
    yield value;
  }
  if (cache) for (const filename of [...cache.keys()]) if (!visited.has(filename)) cache.delete(filename);
}

/** Read OpenCode's aggregate session counters without changing its database. */
export async function openCodeRecords(dbPath, { since, excludeSessionIds = new Set() } = {}) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const sessions = db.prepare('SELECT * FROM session').all();
    const byId = new Map(sessions.map(row => [row.id, row]));
    const records = new Map();
    for (const row of sessions) {
      let root = row;
      const visited = new Set([row.id]);
      let excluded = excludeSessionIds.has(row.id);
      while (root.parent_id && byId.has(root.parent_id) && !visited.has(root.parent_id)) {
        visited.add(root.parent_id);
        root = byId.get(root.parent_id);
        excluded ||= excludeSessionIds.has(root.id);
      }
      if (excluded || (root.parent_id && excludeSessionIds.has(root.parent_id))) continue;
      const item = record('opencode', row.id, row.time_created ?? row.started_at);
      item.parentId = row.parent_id ?? null;
      item.kind = item.parentId ? 'subagent' : 'main';
      item.project = row.directory ?? null;
      const model = parse(row.model);
      item.model = modelName(model?.providerID, model?.id);
      item.effort = row.effort ?? null;
      item.tokens = {
        input: integer(row.tokens_input), cacheRead: integer(row.tokens_cache_read),
        cacheWrite: integer(row.tokens_cache_write), output: integer(row.tokens_output),
        reasoning: integer(row.tokens_reasoning),
      };
      item.cost = row.cost == null ? null : Number(row.cost);
      item.compacted = row.time_compacting != null ? true : null;
      records.set(row.id, item);
    }
    for (const row of db.prepare('SELECT * FROM message').all()) {
      const data = parse(row.data) ?? {};
      const item = records.get(row.session_id);
      if (!item || (data.role ?? row.role) !== 'assistant') continue;
      item.calls++;
      const tokens = data.tokens;
      if (tokens) item.maxContext = Math.max(item.maxContext,
        integer(tokens.input) + integer(tokens.cache?.read) + integer(tokens.cache?.write));
    }
    for (const row of db.prepare('SELECT * FROM part').all()) {
      const data = parse(row.data);
      const item = records.get(row.session_id);
      if (!item || data?.type !== 'tool' || typeof data.tool !== 'string') continue;
      const entry = tool(item, data.tool);
      entry.calls++;
      entry.outputBytes += bytes(data.state?.output);
    }
    return finish([...records.values()], since);
  } finally { db.close(); }
}

/**
 * Límites del proveedor (HTTP 429) que OpenCode guardó en sus mensajes con error, por defecto solo de OpenRouter.
 * Solo lee (base en modo lectura) y filtra en SQL por fecha y por «429» antes de parsear: la base puede pesar GB.
 * Cada aviso: { class: 'rate', at, text, resetsAt, sessionId, model }. resetsAt sale de X-RateLimit-Reset (ms) o
 * Retry-After de la respuesta, o null.
 */
export async function openRouterLimitHits(dbPath, { since, providers = ['openrouter'] } = {}) {
  try { await fs.access(dbPath); } catch { return []; }
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const from = since ? new Date(`${since}T00:00:00`).getTime() : 0;
    const rows = db.prepare("SELECT id, session_id, time_created, data FROM message WHERE time_created >= ? AND data LIKE '%429%'").all(Number.isFinite(from) ? from : 0);
    const hits = [];
    for (const row of rows) {
      const data = parse(row.data);
      const error = data?.error;
      if (!error || !providers.includes(data.providerID)) continue;
      const status = error.data?.statusCode;
      if (status !== 429 && error.name !== 'RateLimitError') continue;
      const at = iso(data.time?.completed ?? data.time?.created ?? row.time_created);
      if (!at) continue;
      const headers = error.data?.responseHeaders ?? {};
      const get = name => headers[Object.keys(headers).find(key => key.toLowerCase() === name)];
      let resetsAt = null;
      const reset = get('x-ratelimit-reset');
      if (reset !== undefined && /^\d+(?:\.\d+)?$/.test(String(reset).trim())) resetsAt = iso(Number(reset) < 1e12 ? Number(reset) * 1000 : Number(reset));
      const after = get('retry-after');
      if (!resetsAt && after !== undefined) resetsAt = /^\d+$/.test(String(after).trim()) ? iso(Date.parse(at) + Number(after) * 1000) : iso(Date.parse(String(after)));
      hits.push({ class: 'rate', at, text: String(error.data?.message ?? error.name ?? '429').trim().split('\n')[0].slice(0, 160), resetsAt,
        sessionId: row.session_id, model: data.modelID ? `${data.providerID}/${data.modelID}` : null });
    }
    return hits.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
  } finally { db.close(); }
}

/** Read Codex rollout JSONL files, retaining the counters reported per call. */
export async function codexRecords(directory, { since } = {}) {
  const records = [];
  for await (const filename of jsonFiles(directory)) {
    let item = null;
    let provider = 'openai';
    const calls = new Map();
    const outputs = [];
    for await (const line of jsonLines(filename)) {
      const payload = line.payload ?? {};
      if (line.type === 'session_meta') {
        item = record('codex', payload.id ?? path.basename(filename, '.jsonl'), payload.timestamp ?? line.timestamp);
        provider = payload.model_provider ?? 'openai';
        item.project = payload.cwd ?? null;
        const source = payload.thread_source ?? payload.source;
        if (source && typeof source === 'object') {
          item.kind = 'subagent';
          item.parentId = source.subagent?.thread_spawn?.parent_thread_id
            ?? source.parent_thread_id ?? source.parent_id ?? null;
        }
        continue;
      }
      if (!item) continue;
      if (line.type === 'turn_context') {
        item.model = modelName(provider, payload.model) ?? item.model;
        item.effort = payload.effort ?? payload.reasoning_effort ?? item.effort;
      }
      if (line.type === 'token_usage_record' || payload.type === 'token_usage_record') {
        const usage = payload.usage;
        if (usage) {
          item.calls++;
          item.tokens.input += integer(usage.input_tokens) - integer(usage.cached_input_tokens);
          item.tokens.cacheRead += integer(usage.cached_input_tokens);
          item.tokens.output += integer(usage.output_tokens);
          item.tokens.reasoning += integer(usage.reasoning_output_tokens);
          item.maxContext = Math.max(item.maxContext, integer(usage.input_tokens));
        }
      }
      if (line.type === 'response_item') {
        if (['function_call', 'custom_tool_call'].includes(payload.type) && typeof payload.name === 'string') {
          tool(item, payload.name).calls++;
          calls.set(payload.call_id, payload.name);
        } else if (['function_call_output', 'custom_tool_call_output'].includes(payload.type)) {
          outputs.push(payload);
        }
      }
      if (line.type === 'compacted' || payload.type === 'context_compacted') item.compacted = true;
    }
    if (item) {
      for (const output of outputs) {
        const name = calls.get(output.call_id);
        if (name) tool(item, name).outputBytes += bytes(output.output);
      }
      records.push(item);
    }
  }
  return finish(records, since);
}

/** Return the newest timestamped primary quota snapshot across all rollouts. `cache`: see fileValues. */
export async function codexQuota(directory, { cache } = {}) {
  let latest = null;
  // Entre instantes iguales gana el último leído, dentro del archivo y entre archivos.
  const newest = async filename => {
    let found = null;
    for await (const line of jsonLines(filename, '"rate_limits"')) {
      const payload = line.payload;
      if (line.type !== 'event_msg' || payload?.type !== 'token_count' || !payload.rate_limits?.primary) continue;
      const at = iso(line.timestamp);
      if (!at || (found && at < found.at)) continue;
      const primary = payload.rate_limits.primary;
      found = {
        usedPercent: primary.used_percent,
        windowMinutes: primary.window_minutes,
        resetsAt: iso(typeof primary.resets_at === 'number' ? primary.resets_at * 1000 : primary.resets_at),
        planType: payload.rate_limits.plan_type ?? null,
        at,
      };
    }
    return found;
  };
  for await (const found of fileValues(directory, newest, { cache })) {
    if (found && !(latest && found.at < latest.at)) latest = found;
  }
  return latest && { ...latest };
}

const DAY_MS = 86400000;

/**
 * Limit notices ("You've hit your ... limit") in Claude transcripts, once per message.
 * Con `since`, un archivo cuya última modificación es más de un día anterior a esa fecha no se lee: una
 * transcripción solo crece, así que no contiene líneas de la ventana. `cache`: see fileValues.
 */
export async function claudeLimitHits(directory, { since, cache } = {}) {
  const hits = [];
  const seen = new Set();
  // Candidatos del archivo sin filtrar por fecha ni deduplicar: eso depende de la llamada, no del archivo.
  const candidates = async filename => {
    const found = [];
    for await (const line of jsonLines(filename, 'hit your')) {
      const content = line.message?.content;
      const text = typeof content === 'string' ? content
        : Array.isArray(content) ? content.map(block => typeof block?.text === 'string' ? block.text : '').join('\n') : '';
      if (line.isApiErrorMessage !== true && line.error !== 'rate_limit') continue;
      if (!text.includes("You've hit your") || !/limit/i.test(text)) continue;
      const at = iso(line.timestamp);
      if (!at) continue;
      const type = line.quotaLimits?.rateLimitType;
      const fromType = typeof type !== 'string' || !type ? null : type === 'five_hour' ? '5-hour' : /week|seven_day/i.test(type) ? 'weekly' : type;
      const epoch = line.quotaLimits?.resetsAt;
      const resetsAt = typeof epoch === 'number' && Number.isFinite(epoch) ? iso(epoch * 1000) : null;
      found.push({ key: line.message?.id ?? line.uuid ?? `${filename}:${at}:${text}`,
        hit: { class: fromType ?? (/5-hour/i.test(text) ? '5-hour' : /weekly/i.test(text) ? 'weekly' : /session/i.test(text) ? 'session' : 'other'),
          at, text: text.trim().split('\n')[0].slice(0, 160), resetsAt, sessionId: line.sessionId ?? path.basename(filename, '.jsonl') } });
    }
    return found;
  };
  const skip = since ? stat => localDay(stat.mtimeMs + DAY_MS) < since : undefined;
  for await (const found of fileValues(directory, candidates, { cache, skip })) {
    for (const { key, hit } of found) {
      if (since && localDay(hit.at) < since) continue;
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({ ...hit });
    }
  }
  return hits;
}

/** Claude transcripts are one session per file, including sidechain files. */
export async function claudeRecords(directory, { since, excludeSessionIds = new Set() } = {}) {
  const records = [];
  for await (const filename of jsonFiles(directory)) {
    let item = null;
    let hasSessionId = false;
    let hasTimestamp = false;
    const seen = new Set();
    const toolsSeen = new Set();
    const resultsSeen = new Set();
    const calls = new Map();
    const outputs = [];
    for await (const line of jsonLines(filename)) {
      if (!item) item = record('claude', line.sessionId ?? path.basename(filename, '.jsonl'), line.timestamp);
      if (!hasSessionId && typeof line.sessionId === 'string') {
        item.sessionId = line.sessionId;
        hasSessionId = true;
      }
      const timestamp = iso(line.timestamp);
      if (!hasTimestamp && timestamp) {
        item.startedAt = timestamp;
        item.day = localDay(timestamp);
        hasTimestamp = true;
      }
      item.project = line.cwd ?? item.project;
      if (filename.split(path.sep).includes('subagents') || line.isSidechain) item.kind = 'subagent';
      item.parentId = line.parentSessionId ?? item.parentId;
      const message = line.message;
      if (line.type === 'assistant' && message && message.model !== '<synthetic>') {
        const key = JSON.stringify([message.id ?? line.uuid, line.requestId ?? null]);
        // Usage is counted once per message/request; tools are deduplicated separately
        // because a split message carries its tool_use blocks in later fragments.
        item.model = modelName('anthropic', message.model) ?? item.model;
        const usage = message.usage;
        if (usage && !seen.has(key)) {
          seen.add(key);
          item.calls++;
          const input = integer(usage.input_tokens);
          const cacheWrite = integer(usage.cache_creation_input_tokens);
          const cacheRead = integer(usage.cache_read_input_tokens);
          item.tokens.input += input;
          item.tokens.cacheWrite += cacheWrite;
          item.tokens.cacheRead += cacheRead;
          item.tokens.output += integer(usage.output_tokens);
          item.tokens.reasoning += integer(usage.output_tokens_details?.thinking_tokens);
          item.maxContext = Math.max(item.maxContext, input + cacheWrite + cacheRead);
        }
        if (Array.isArray(message.content)) for (const block of message.content) {
          if (block?.type !== 'tool_use' || typeof block.name !== 'string') continue;
          // Blocks without an ID cannot be matched to results; only exact repeats within
          // the same message/request are collapsed, so identical calls in different messages count.
          const identity = typeof block.id === 'string' ? `id:${block.id}` : `anon:${key}:${block.name}:${JSON.stringify(block.input ?? null)}`;
          if (toolsSeen.has(identity)) continue;
          toolsSeen.add(identity);
          tool(item, block.name).calls++;
          if (typeof block.id === 'string') calls.set(block.id, block.name);
        }
      }
      if (line.type === 'user' && Array.isArray(message?.content)) {
        outputs.push(...message.content.filter(block => block?.type === 'tool_result'));
      }
      if (line.type === 'system' && line.subtype === 'compact_boundary') item.compacted = true;
    }
    if (item) {
      for (const output of outputs) {
        const name = calls.get(output.tool_use_id);
        if (!name || resultsSeen.has(output.tool_use_id)) continue;
        resultsSeen.add(output.tool_use_id);
        tool(item, name).outputBytes += bytes(output.content);
        if (name === 'Read' && Array.isArray(output.content) && output.content.some(block => block.type === 'image')) item.imageReads++;
      }
      records.push(item);
    }
  }
  const byId = new Map(records.map(item => [item.sessionId, item]));
  return finish(records.filter(item => {
    let current = item;
    const visited = new Set();
    while (current && !visited.has(current.sessionId)) {
      if (excludeSessionIds.has(current.sessionId) || excludeSessionIds.has(current.parentId)) return false;
      visited.add(current.sessionId);
      current = byId.get(current.parentId);
    }
    return true;
  }), since);
}
