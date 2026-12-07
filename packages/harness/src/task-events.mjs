// Actividad durable de tareas como evento MCP `phantom.task.activity` (extensión Events, SEP-3415).
//
// API EXPORTADA (para el toolkit/Workspace; este módulo no habla JSON-RPC ni conoce terminalId/chatId):
//
//   ACTIVITY_EVENT_NAME   = 'phantom.task.activity'
//   ACTIVITY_TYPES        tipos de journal expuestos (lista cerrada; el resto del journal nunca sale)
//   ActivityError         Error con { code: -32602, reason: 'invalid_params'|'invalid_cursor'|'not_found'|'forbidden' }
//   activityDescriptor()  entrada para events/list: { name, description, inputSchema, payloadSchema, delivery:['poll','push'] }
//   new TaskActivityFeed(store, { authorize?, now?, pollIntervalMs? })
//     .descriptor()                      = activityDescriptor()
//     .poll({ name, arguments, cursor, maxAgeMs?, maxEvents? })
//         -> { resultType:'complete', events, cursor, truncated, hasMore, nextPollMs }
//     .stream({ name, arguments, cursor, requestId, send, signal, heartbeatMs?, maxEvents? })
//         -> Promise<{}> que se resuelve al cancelar (signal.abort) o terminar; envía por send(notification):
//            notifications/events/active    { cursor, truncated, heartbeatMs, _meta }
//            notifications/events/event     { eventId, name, timestamp, data, cursor, _meta }
//            notifications/events/heartbeat { cursor, _meta }
//            notifications/events/terminated{ error:{code,message}, _meta }   (acceso revocado / cursor inválido tras empezar)
//         _meta = { 'io.modelcontextprotocol/subscriptionId': requestId }
//
// Argumentos del evento: { workspace (ruta absoluta de un repo), taskId?, includeChildren? (def. true), types? }.
//   - Sin taskId: todo el proyecto del workspace. Con taskId: esa tarea y, si includeChildren, sus descendientes
//     (se resuelven dinámicamente en cada lectura: hijos creados después aparecen sin reconectar).
// Evento: { eventId, name, timestamp, cursor, data:{ taskId, runId, parentTaskId, type, payload } }.
//   payload es una proyección acotada y saneada (lista blanca por tipo, strings ≤300, rutas absolutas ocultas).
//   Los cierres llevan payload.closure = { execution, acceptance, integration }: 'integration' es siempre
//   'not_recorded' (el harness no registra integración; nunca se infiere). No hay razonamiento ni prompts.
// Cursor: opaco, ligado a (origen del store, proyecto, taskId, includeChildren, types) y firmado con un checksum de
//   integridad (no secreto). poll con cursor null empieza AHORA: events [] y un cursor al final del journal.
// Semántica: seq crece en orden de commit (escritores BEGIN IMMEDIATE); solo se ve lo confirmado. Replay desde
//   cualquier cursor válido; truncated=true si maxAgeMs descartó eventos coincidentes; hasMore=true si quedan filas.
// Observación entre procesos: stream consulta MAX(seq) del SQLite compartido cada pollIntervalMs (def. 250 ms), una
//   consulta barata y acotada; no depende del polling del LLM ni de notificaciones en memoria.
// Acceso: el proyecto se deriva de `workspace` (identidad git común) y se revalida antes de cada entrega no vacía y
//   en cada heartbeat; `authorize(filter, project)` opcional puede añadir política (lanzar o devolver false = denegar).
// Backpressure: stream espera cada send() antes de leer más; lecturas acotadas a maxEvents (≤500) y 5000 filas.
import { createHash } from 'node:crypto';
import path from 'node:path';
import { projectIdentity } from './workspace.mjs';

export const ACTIVITY_EVENT_NAME = 'phantom.task.activity';

const CLOSURE = {
  'task.completed': { acceptance: 'accepted' },
  'task.blocked': { acceptance: 'rejected' },
  'task.cancelled': { acceptance: 'not_applicable' }
};
// Lista blanca: tipo -> claves primitivas permitidas del `data` del journal.
const ALLOWED = {
  'task.created': [], 'task.running': [], 'task.verifying': [], 'task.completed': ['reason'], 'task.blocked': ['reason', 'next'], 'task.cancelled': ['reason'],
  'task.admission_blocked': ['reason'], 'run.started': [], 'run.error': ['reason'],
  'task.budget_amended': [], 'task.contract_revised': [], 'task.expired': ['reason'], 'task.superseded': ['supersededBy'],
  'run.progress': ['tools', 'lastTool', 'turns'], 'run.loop_suspected': ['tool', 'repetitions'], 'run.idle': ['idleMs'], 'verification.recorded': ['name', 'stage', 'kind', 'passed'],
  'child.created': ['key', 'taskId'], 'child.started': ['key', 'taskId'], 'child.reused': ['key', 'taskId'], 'child.settled': ['key', 'taskId', 'status', 'runId', 'reason'],
  'child.delivery_accepted': ['key', 'taskId', 'runId', 'reused'], 'child.failed_local': ['key', 'taskId', 'runId', 'reason'], 'child.skipped': ['key', 'taskId', 'blockedBy', 'reason'],
  'preflight.admitted': [], 'judge.started': [], 'judge.verdict': ['passed'], 'integration.publication_intended': [], 'git.committed': ['revision'],
  'coordination.failed': ['reason', 'failureMode'], 'recovery.claimed': [], 'recovery.unresolved': ['reason'], 'recovery.abandoned': ['reason'], 'recovery.reconciled': [],
  'quota.queue': []
};
export const ACTIVITY_TYPES = Object.freeze(Object.keys(ALLOWED));

const MAX_EVENTS = 500, DEFAULT_EVENTS = 100, SCAN_ROWS = 5000, TEXT = 300, MAX_TYPES = 32;
const SUB = 'io.modelcontextprotocol/subscriptionId';
const hash = text => createHash('sha256').update(text).digest('hex');

export class ActivityError extends Error {
  constructor(reason, message) { super(message); this.name = 'ActivityError'; this.code = -32602; this.reason = reason; }
}
const invalid = message => new ActivityError('invalid_params', message);

export function activityDescriptor() {
  return {
    name: ACTIVITY_EVENT_NAME,
    description: 'Actividad durable de tareas Phantom (estado, hijos, verificación y cierres) con replay por cursor.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['workspace'],
      properties: {
        workspace: { type: 'string', description: 'Ruta absoluta de un repositorio; define el proyecto autorizado.' },
        taskId: { type: 'string', maxLength: 100 },
        includeChildren: { type: 'boolean', default: true },
        types: { type: 'array', maxItems: MAX_TYPES, uniqueItems: true, items: { type: 'string', enum: ACTIVITY_TYPES } }
      }
    },
    payloadSchema: {
      type: 'object', required: ['taskId', 'runId', 'parentTaskId', 'type', 'payload'],
      properties: {
        taskId: { type: 'string' }, runId: { type: ['string', 'null'] }, parentTaskId: { type: ['string', 'null'] },
        type: { type: 'string', enum: ACTIVITY_TYPES }, payload: { type: 'object' }
      }
    },
    delivery: ['poll', 'push']
  };
}

function normalizeArguments(args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw invalid('arguments debe ser un objeto');
  for (const key of Object.keys(args)) if (!['workspace', 'taskId', 'includeChildren', 'types'].includes(key)) throw invalid(`Argumento desconocido: ${key}`);
  const { workspace, taskId, includeChildren = true, types } = args;
  if (typeof workspace !== 'string' || !path.isAbsolute(workspace) || workspace.includes('\0')) throw invalid('workspace debe ser una ruta absoluta');
  if (taskId !== undefined && (typeof taskId !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(taskId))) throw invalid('taskId inválido');
  if (typeof includeChildren !== 'boolean') throw invalid('includeChildren debe ser booleano');
  if (types !== undefined && (!Array.isArray(types) || types.length > MAX_TYPES || types.some(t => !ACTIVITY_TYPES.includes(t)))) throw invalid('types contiene tipos no soportados');
  return { workspace, taskId, includeChildren, types: types ? [...new Set(types)].sort() : undefined };
}

function limit(value, name, fallback, max) {
  if (value === undefined || value === null) return fallback;
  if (!Number.isSafeInteger(value) || value < 1 || value > max) throw invalid(`${name} debe ser un entero entre 1 y ${max}`);
  return value;
}

const scrub = text => text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/(?:[A-Za-z]:)?(?:[\\/][^\s\\/'"`:;,)]+){2,}/g, '<path>').slice(0, TEXT);

const taskIdentifier = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const secretPrefix = /(?:^|\/)(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza|AKIA)/i;

function quotaTarget(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { client, model } = value;
  if (typeof client !== 'string' || client.length > TEXT || !/^[a-z0-9][a-z0-9_-]*$/i.test(client)) return null;
  if (typeof model !== 'string' || model.length > TEXT || !/^[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)?$/i.test(model)) return null;
  if (secretPrefix.test(model) || secretPrefix.test(client)) return null;
  return { client, model };
}

function quotaPayload(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const { state, taskId, notBefore, nextTaskId, attempt } = data;
  if (!['waiting', 'rerouted', 'resumed'].includes(state) || !taskIdentifier(taskId)) return null;
  const from = quotaTarget(data.from), to = quotaTarget(data.to);
  if (!from || (data.to !== null && !to)) return null;
  if (notBefore !== null) {
    if (typeof notBefore !== 'string' || notBefore.length > 29 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(notBefore)) return null;
    const day = Date.parse(`${notBefore.slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== notBefore.slice(0, 10) ||
        !Number.isFinite(Date.parse(notBefore)) || notBefore.slice(11, 13) >= '24') return null;
  }
  const out = { state, taskId, from, to, notBefore };
  if (taskIdentifier(nextTaskId) && nextTaskId !== taskId) out.nextTaskId = nextTaskId;
  if (Number.isSafeInteger(attempt) && attempt >= 0) out.attempt = attempt;
  return out;
}

export function safePayload(type, data) {
  if (type === 'quota.queue') return quotaPayload(data);
  const out = {};
  if (data && typeof data === 'object') for (const key of ALLOWED[type] ?? []) {
    const value = data[key];
    if (typeof value === 'string') out[key] = scrub(value);
    else if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) out[key] = value;
  }
  if (type === 'task.created' && data?.contract) {
    if (typeof data.kind === 'string') out.kind = scrub(data.kind);
    if (typeof data.contract.lane === 'string') out.lane = scrub(data.contract.lane);
    if (typeof data.contract.goal === 'string') out.goal = scrub(data.contract.goal);
  }
  if (CLOSURE[type]) out.closure = { execution: 'ended', ...CLOSURE[type], integration: 'not_recorded' };
  return out;
}

export class TaskActivityFeed {
  #store; #authorize; #now; #interval; #origin;
  constructor(store, { authorize, now = Date.now, pollIntervalMs = 250 } = {}) {
    this.#store = store; this.#authorize = authorize; this.#now = now;
    this.#interval = limit(pollIntervalMs, 'pollIntervalMs', 250, 60000);
    this.#origin = hash(path.resolve(String(store.file))).slice(0, 16);
  }
  descriptor() { return activityDescriptor(); }

  // Revalida acceso y devuelve el ámbito {projectId, filter, key}. Mismo error para "no existe" y "otro proyecto".
  #scope(rawArgs) {
    const filter = normalizeArguments(rawArgs);
    let project;
    try { project = projectIdentity(filter.workspace); }
    catch { throw new ActivityError('forbidden', 'workspace no autorizado'); }
    if (this.#authorize) {
      let allowed;
      try { allowed = this.#authorize(filter, { id: project.id }); } catch { allowed = false; }
      if (allowed === false) throw new ActivityError('forbidden', 'workspace no autorizado');
    }
    if (filter.taskId && this.#store.taskLineage(filter.taskId)?.projectId !== project.id) throw new ActivityError('not_found', 'tarea no encontrada');
    const key = hash(JSON.stringify([project.id, filter.taskId ?? null, filter.taskId ? filter.includeChildren : true, filter.types ?? null]));
    return { projectId: project.id, filter, key, lineage: new Map() };
  }
  #mac(key, seq) { return hash(`${this.#origin}|${key}|${seq}`).slice(0, 16); }
  #encode(key, seq) { return Buffer.from(JSON.stringify({ v: 1, o: this.#origin, s: seq, m: this.#mac(key, seq) })).toString('base64url'); }
  #decode(cursor, key) {
    const bad = () => new ActivityError('invalid_cursor', 'cursor inválido para este filtro u origen');
    if (typeof cursor !== 'string' || cursor.length > 200 || !/^[A-Za-z0-9_-]+$/.test(cursor)) throw bad();
    let c;
    try { c = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')); } catch { throw bad(); }
    if (c?.v !== 1 || c.o !== this.#origin || !Number.isSafeInteger(c.s) || c.s < 0 || c.m !== this.#mac(key, c.s)) throw bad();
    if (c.s > this.#store.eventHead()) throw bad();
    return c.s;
  }
  #eventCursor(scope, seq) { return this.#encode(scope.key, seq); }

  #resolve(scope, taskId) {
    let entry = scope.lineage.get(taskId);
    if (!entry) { entry = this.#store.taskLineage(taskId); if (entry?.projectId) scope.lineage.set(taskId, entry); }
    return entry;
  }
  #inScope(scope, row) {
    if (!row.taskId) return false;
    const { filter, projectId } = scope;
    if (filter.types && !filter.types.includes(row.type)) return false;
    let entry = this.#resolve(scope, row.taskId);
    if (entry?.projectId !== projectId) return false;
    if (!filter.taskId) return true;
    for (let depth = 0; entry && depth < 64; depth++) {
      if (entry.id === filter.taskId) return entry.id === row.taskId || filter.includeChildren;
      entry = entry.parentTaskId ? this.#resolve(scope, entry.parentTaskId) : undefined;
    }
    return false;
  }
  #shape(scope, row) {
    let data; try { data = JSON.parse(row.data); } catch { data = {}; }
    const payload = safePayload(row.type, data);
    if (row.type === 'quota.queue') {
      if (!payload || payload.taskId !== row.taskId) return null;
      if (payload.nextTaskId && this.#resolve(scope, payload.nextTaskId)?.projectId !== scope.projectId) delete payload.nextTaskId;
    }
    return {
      eventId: `${this.#origin}-${row.seq}`, name: ACTIVITY_EVENT_NAME, timestamp: row.at, cursor: this.#eventCursor(scope, row.seq),
      data: { taskId: row.taskId, runId: row.runId ?? null, parentTaskId: this.#resolve(scope, row.taskId)?.parentTaskId ?? null, type: row.type, payload }
    };
  }
  // Lee desde `after`: { events, position, truncated, hasMore }. position = último seq procesado (devuelto u omitido).
  #read(scope, after, maxEvents, maxAgeMs) {
    const head = this.#store.eventHead(), events = [], minAt = maxAgeMs ? this.#now() - maxAgeMs : -Infinity;
    let position = after, truncated = false, scanned = 0, full = false;
    while (!full && position < head && scanned < SCAN_ROWS) {
      const rows = this.#store.eventsAfter(position, Math.min(500, SCAN_ROWS - scanned));
      if (!rows.length) break;
      for (const row of rows) {
        scanned++;
        if (row.seq > head) { position = head; break; }
        if (ACTIVITY_TYPES.includes(row.type) && this.#inScope(scope, row)) {
          const event = this.#shape(scope, row);
          if (event) {
            if (Date.parse(row.at) < minAt) truncated = true;
            else if (events.length >= maxEvents) { full = true; break; }
            else events.push(event);
          }
        }
        position = row.seq;
      }
    }
    return { events, position, truncated, hasMore: position < head };
  }

  poll(request) {
    if (!request || typeof request !== 'object') throw invalid('params inválido');
    const { name, arguments: args, cursor, maxAgeMs, maxEvents } = request;
    if (name !== ACTIVITY_EVENT_NAME) throw invalid(`Evento desconocido: ${name}`);
    const max = limit(maxEvents, 'maxEvents', DEFAULT_EVENTS, MAX_EVENTS);
    const age = limit(maxAgeMs, 'maxAgeMs', undefined, 31536000000);
    const scope = this.#scope(args);
    if (cursor === null || cursor === undefined) return { resultType: 'complete', events: [], cursor: this.#eventCursor(scope, this.#store.eventHead()), truncated: false, hasMore: false, nextPollMs: this.#interval * 4 };
    const read = this.#read(scope, this.#decode(cursor, scope.key), max, age);
    return { resultType: 'complete', events: read.events, cursor: this.#eventCursor(scope, read.position), truncated: read.truncated, hasMore: read.hasMore, nextPollMs: read.hasMore ? 0 : this.#interval * 4 };
  }

  async stream(request) {
    if (!request || typeof request !== 'object') throw invalid('params inválido');
    const { name, arguments: args, cursor, requestId, send, signal, heartbeatMs = 15000 } = request;
    if (name !== ACTIVITY_EVENT_NAME) throw invalid(`Evento desconocido: ${name}`);
    if (typeof send !== 'function' || requestId === undefined || requestId === null) throw invalid('stream requiere requestId y send');
    const beat = limit(heartbeatMs, 'heartbeatMs', 15000, 3600000), max = limit(request.maxEvents, 'maxEvents', DEFAULT_EVENTS, MAX_EVENTS);
    const scope = this.#scope(args), meta = { [SUB]: requestId };
    let position = cursor === null || cursor === undefined ? this.#store.eventHead() : this.#decode(cursor, scope.key);
    if (signal?.aborted) return {};
    // El journal no descarta filas, así que el replay desde un cursor válido nunca está truncado.
    await send({ method: 'notifications/events/active', params: { cursor: this.#eventCursor(scope, position), truncated: false, heartbeatMs: beat, _meta: meta } });
    let lastSent = this.#now(), wake, timer;
    const onAbort = () => { clearTimeout(timer); wake?.(); };
    signal?.addEventListener('abort', onAbort, { once: true });
    const sleep = ms => new Promise(resolve => { wake = resolve; timer = setTimeout(resolve, ms); });
    try {
      while (!signal?.aborted) {
        if (this.#store.eventHead() > position) {
          let batch = this.#read(scope, position, max, undefined);
          try { if (batch.events.length) this.#scope(args); }
          catch (error) { await send({ method: 'notifications/events/terminated', params: { error: { code: error.code ?? -32603, message: error.message }, _meta: meta } }); return {}; }
          for (const event of batch.events) {
            if (signal?.aborted) return {};
            await send({ method: 'notifications/events/event', params: { ...event, _meta: meta } });
            lastSent = this.#now();
          }
          position = batch.position;
          if (batch.hasMore) continue;
        }
        if (this.#now() - lastSent >= beat) {
          try { this.#scope(args); }
          catch (error) { await send({ method: 'notifications/events/terminated', params: { error: { code: error.code ?? -32603, message: error.message }, _meta: meta } }); return {}; }
          await send({ method: 'notifications/events/heartbeat', params: { cursor: this.#eventCursor(scope, position), _meta: meta } });
          lastSent = this.#now();
        }
        if (!signal?.aborted) await sleep(Math.min(this.#interval, beat));
      }
      return {};
    } finally {
      clearTimeout(timer); signal?.removeEventListener('abort', onAbort);
    }
  }
}
