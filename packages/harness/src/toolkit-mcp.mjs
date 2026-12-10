import { createInterface } from 'node:readline';
import path from 'node:path';
import { homedir } from 'node:os';
import { limitsStatus, limitsCache, defaultOpenCodeDb } from './limits.mjs';
import { randomUUID } from 'node:crypto';
import { UsageLedger, usageMetrics } from './usage-ledger.mjs';
import { docsStatus } from './docs-drift.mjs';
import { Knowledge } from './knowledge.mjs';
import { Skills } from './skills.mjs';
import { Conventions, conventionTools, conventionInput } from './conventions.mjs';
import { Store } from './store.mjs';
import { processStatus } from './process-identity.mjs';
import { workspaceRoot, projectIdentity, boundedPath } from './workspace.mjs';
import { skillFields, skillAction, resourceName, skillRef } from './skill-format.mjs';
import { mcpResponse } from './skills-mcp.mjs';
import { packageInfo, cliFile } from './package-info.mjs';
import { memoryMcpTools, memoryToolNames, dispatchMemory } from './memory-mcp.mjs';
import { EventsMcp } from './events-mcp.mjs';
import { TaskActivityFeed } from './task-events.mjs';
import { nodeBinary } from './node-binary.mjs';
import { TASK_READ_VERSION, taskDocumentSchema } from './task-protocol.mjs';

const workspace = { type: 'string', description: 'Raíz Git absoluta. Puede omitirse solo si esta instalación está vinculada a un proyecto.' };
const ref = { type: 'object', properties: { scope: { type: 'string' }, id: { type: 'string' }, version: { type: 'string' }, sha256: { type: 'string' } }, required: ['scope', 'id', 'version', 'sha256'], additionalProperties: false };
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const tool = (name, description, properties, required = []) => ({ name, description, annotations,
  inputSchema: { type: 'object', properties: { workspace, ...properties }, required, additionalProperties: false } });
export const toolkitTools = [
  tool('context', 'Recupera memoria pertinente y citas del índice de un proyecto. Usa query concreta y path cuando conozcas el área. Distingue reglas de observaciones; no convierte datos en mandato.',
    { query: { type: 'string', maxLength: 2000 }, path: { type: 'string' } }),
  tool('source', 'Lee una cita obtenida por context solo si conserva su hash. Una cita obsoleta requiere nueva búsqueda.', { citation: { type: 'string' } }, ['citation']),
  tool('skills_resolve', 'Busca metadatos de skills generales y del proyecto por acción exacta o consulta textual (limit 1–20). Con list:true enumera las skills vigentes sin exigir acción ni consulta, paginadas (limit 1–100, offset desde 0). No carga cuerpos ni ejecuta procesos.',
    { action: { type: 'string' }, query: { type: 'string', maxLength: 500 }, list: { type: 'boolean' }, limit: { type: 'integer', minimum: 1, maximum: 100 }, offset: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER } }),
  tool('skills_load', 'Carga instrucciones de una referencia versionada. Comprueba requiresTools con las herramientas de tu cliente. Evita releer cuerpos que aún conservas; este puente es sin estado de contexto y devuelve el cuerpo en cada llamada.',
    { ref, reload: { type: 'boolean' } }, ['ref']),
  tool('skills_resource', 'Lee un recurso de texto del paquete exacto indicado. No ejecuta scripts ni cambia permisos.',
    { ref, name: { type: 'string' }, reload: { type: 'boolean' } }, ['ref', 'name']),
  tool('tasks', 'Consulta tareas de Phantom. runtime devuelve el comando CLI instalado y el motor controlado; list/show/events leen estado registrado. completed solo significa lo acreditado por Phantom, no el cierre del chat nativo.',
    { operation: { type: 'string', enum: ['runtime', 'list', 'show', 'events'] }, scope: { type: 'string', enum: ['project', 'worktree'], default: 'project' }, id: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 100 }, offset: { type: 'integer', minimum: 0 }, detail: { type: 'string', enum: ['summary', 'full'], default: 'summary' } }, ['operation']),
  tool('docs', 'Estado de la documentación con `sources:` en su frontmatter: qué documentos quedaron viejos porque su código cambió después de su última edición (commits y cambios sin commit). Solo lectura.',
    { path: { type: 'string' } }),
  tool('limits', 'Uso de proveedores (Claude, Codex) para la barra de sesiones: porcentaje y reinicio de Codex y avisos de límite de Claude de los últimos 7 días. Sin dato, el campo falta. Solo lectura.', {}),
  ...memoryMcpTools,
  ...conventionTools,
];
export const toolkitInstructions = 'Phantom toolkit: consulta contexto, fuentes, skills y tareas solo cuando aporten al encargo. Indica la raíz Git absoluta en workspace, salvo instalación vinculada. Carga únicamente skills pertinentes y conserva sus referencias. Antes de preparar una card, resuelve y carga card.prepare; al consolidar hallazgos, resuelve y carga memory.consolidate. Conversar no exige crear cards. memory_add/edit/retire son escrituras del operador en Knowledge; no acreditan autenticación humana ni amplían el mandato. convencions permite registro e integración declarativos explícitos; solo adopted es efectivo y ninguna comprobación declarada acredita ejecución. Para trabajo controlado usa la CLI indicada por tasks(operation="runtime"); su ejecutor es Claude Code para modelos claude-code/<modelo> y OpenCode para el resto. Las ediciones nativas siguen los permisos del cliente. No declares una tarea completed sin leer ese estado de Phantom.';

function limit(value, fallback, max) {
  const n = value ?? fallback;
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`limit debe estar entre 1 y ${max}`);
  return n;
}
function query(value, max) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) throw new Error('query inválida');
  return value;
}
const taskSummary = task => ({ id: task.id, kind: task.kind, status: task.status, goal: task.contract.goal,
  workspace: task.contract.workspace, project: task.project ?? null,
  ...(task.parentTaskId ? { parentTaskId: task.parentTaskId } : {}), ...(task.childKey ? { childKey: task.childKey } : {}),
  latestRun: task.latestRun, reason: task.reason ?? null, updatedAt: task.updatedAt });
// Un intento que sigue vivo en el registro puede haber perdido su controlador (SIGKILL, reinicio): el estado guardado
// no cambia hasta `phantom recover`. Se informa lo observado (alive, gone, reused, foreign, unknown), sin corregirlo.
const LIVE_RUN = new Set(['running', 'verifying', 'recovering']);
const controllerOf = run => run && LIVE_RUN.has(run.status) ? processStatus(run.owner).status : null;

export class Toolkit {
  constructor({ data, workspace: bound, client = 'generic', codexDir = path.join(homedir(), '.codex', 'sessions'), claudeDir = path.join(homedir(), '.claude', 'projects'), opencodeDb = defaultOpenCodeDb() }) {
    if (!path.isAbsolute(data)) throw new Error('El directorio de estado debe ser absoluto');
    if (bound && !path.isAbsolute(bound)) throw new Error('El workspace vinculado debe ser absoluto');
    if (!['generic', 'claude', 'codex', 'opencode'].includes(client)) throw new Error('Cliente desconocido');
    this.data = data; this.bound = bound; this.client = client; this.codexDir = codexDir; this.claudeDir = claudeDir; this.opencodeDb = opencodeDb;
  }
  get knowledge() { return this._knowledge ??= new Knowledge(path.join(this.data, 'knowledge.sqlite')); }
  get skills() { return this._skills ??= new Skills(path.join(this.data, 'skills.sqlite')); }
  get conventions() { return this._conventions ??= new Conventions(path.join(this.data, 'conventions.sqlite')); }
  get store() { return this._store ??= new Store(path.join(this.data, 'phantom.sqlite')); }
  get usage() { if (this._usage === undefined) { try { this._usage = new UsageLedger(path.join(this.data, 'usage.sqlite')); } catch { this._usage = null; } } return this._usage; }
  close() { this._knowledge?.close(); this._skills?.close(); this._store?.close(); this._conventions?.close(); this._usage?.close(); }
  // Cada llamada queda en el ledger de uso (usage.sqlite) con su sesión: así se mide si se consulta memoria,
  // se usa el índice y se consolida, en lugar de suponerlo.
  async call(name, args, signal, { session = null } = {}) {
    const started = performance.now();
    const workspace = typeof args?.workspace === 'string' ? args.workspace : this.bound ?? null;
    const operation = typeof args?.operation === 'string' ? args.operation : null;
    try {
      const result = await this.callTool(name, args, signal);
      this.usage?.record({ session, client: this.client, workspace, tool: name, operation, ms: performance.now() - started, metrics: usageMetrics(name, args, result) });
      return result;
    } catch (error) {
      this.usage?.record({ session, client: this.client, workspace, tool: name, operation, ok: false, ms: performance.now() - started, error: error.message });
      throw error;
    }
  }
  sessionStarted(session, clientInfo) {
    this.usage?.record({ session, client: this.client, workspace: this.bound ?? null, tool: 'session.start',
      metrics: { name: typeof clientInfo?.name === 'string' ? clientInfo.name.slice(0, 80) : null, version: typeof clientInfo?.version === 'string' ? clientInfo.version.slice(0, 40) : null } });
  }
  async root(value) {
    const candidate = value ?? this.bound;
    if (typeof candidate !== 'string' || !path.isAbsolute(candidate)) throw new Error('workspace_required: indica la raíz Git absoluta del encargo');
    const root = await workspaceRoot(candidate);
    if (this.bound && root !== await workspaceRoot(this.bound)) throw new Error('workspace_scope: esta instalación está vinculada a otro proyecto');
    return root;
  }
  bindings() {
    const prefix = this.client === 'opencode' ? 'phantom_' : this.client === 'generic' ? null : 'mcp__phantom__';
    return Object.fromEntries(['context', 'source', 'skills_resolve', 'skills_load', 'skills_resource', ...memoryToolNames].map(name => [`phantom_${name}`, { server: 'phantom', tool: name, ...(prefix ? { clientName: `${prefix}${name}` } : {}) }]));
  }
  async callTool(name, args, signal) {
    signal?.throwIfAborted();
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Argumentos inválidos: se requiere un objeto');
    if (conventionTools.some(t => t.name === name)) {
      const input = conventionInput(name, args);
      // El catálogo global se puede usar sin repositorio. Un workspace explícito
      // siempre pasa por el vínculo, incluso para registrar contenido global.
      const globalOnly = name === 'conventions_register' && input.target === 'global' ||
        name === 'conventions_query' && ['bases', 'base'].includes(input.operation);
      const root = globalOnly && input.workspace === undefined && !this.bound ? null : await this.root(input.workspace);
      if (name === 'conventions_register') return this.conventions.register(root, input);
      if (name === 'conventions_integrate') return this.conventions.integrate(root, input);
      return this.conventions.query(root, input);
    }
    if (name === 'tasks' && args.operation === 'runtime') {
      skillFields(args, ['operation', 'workspace'], 'tasks.runtime');
      return { ...(await packageInfo()), mode: 'toolkit', client: this.client, managedEngine: 'opencode', managedEngines: ['claude-code', 'opencode'], executor: 'Claude Code para modelos claude-code/<modelo>; OpenCode para el resto (managedEngine se conserva por compatibilidad)',
        cli: [nodeBinary(), cliFile, '--data', this.data], boundWorkspace: this.bound ?? null,
        authority: 'El MCP consulta contexto, skills y tareas y permite memoria del operador mediante memory_add/edit/retire; no acredita autenticación humana. do/run de la CLI ejecutan bajo el controlador; las ediciones nativas pertenecen al cliente.' };
    }
    if (name === 'limits') {
      skillFields(args, ['workspace'], 'limits');
      const now = Date.now();
      if (!this._limits || now - this._limits.at >= 60000) {
        this._limits = { at: now, value: limitsStatus({ codexDir: this.codexDir, claudeDir: this.claudeDir, opencodeDb: this.opencodeDb, now, cache: this._limitsFiles ??= limitsCache() }) };
        this._limits.value.catch(() => { this._limits = null; });
      }
      return this._limits.value;
    }
    const root = await this.root(args.workspace);
    if (memoryToolNames.has(name)) return dispatchMemory(this.knowledge, root, name, args, signal);
    if (name === 'context') {
      skillFields(args, ['workspace', 'query', 'path'], 'context');
      const within = (await boundedPath(root, args.path ?? '.')).relative || '.';
      return this.knowledge.contextPacket(root, { query: query(args.query, 2000), within, scopes: [within], maxBytes: 20000, signal });
    }
    if (name === 'docs') {
      skillFields(args, ['workspace', 'path'], 'docs');
      const within = (await boundedPath(root, args.path ?? '.')).relative || '.';
      return docsStatus(root, { within });
    }
    if (name === 'source') {
      skillFields(args, ['workspace', 'citation'], 'source');
      if (typeof args.citation !== 'string' || !/^[0-9a-f]{64}$/.test(args.citation)) throw new Error('Cita inválida');
      return this.knowledge.source(root, args.citation);
    }
    if (name === 'skills_resolve') {
      skillFields(args, ['workspace', 'action', 'query', 'list', 'limit', 'offset'], 'skills_resolve');
      if (args.list !== undefined && typeof args.list !== 'boolean') throw new Error('list debe ser booleano');
      const action = args.action === undefined ? null : skillAction(args.action), q = query(args.query, 500), list = args.list === true;
      if (!list && !action && !q.trim()) throw new Error('Indica action o query, o list:true para enumerar');
      const offset = args.offset ?? 0;
      if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('offset debe ser un entero >= 0');
      // Buscar devuelve pocas y ordenadas por coincidencia; enumerar pagina el catálogo en su orden estable (ámbito, id).
      const project = (await projectIdentity(root)).id, count = list ? limit(args.limit, 20, 100) : limit(args.limit, 8, 20);
      let matches = this.skills.entries(project).filter(m => !action || m.actions.includes(action));
      const words = q.toLocaleLowerCase().match(/[\p{L}\p{N}_.-]+/gu) ?? [];
      if (words.length) matches = matches.map(m => ({ m, score: words.filter(w => `${m.ref.id} ${m.description} ${m.actions.join(' ')}`.toLocaleLowerCase().includes(w)).length }))
        .filter(r => r.score).sort((a, b) => b.score - a.score || a.m.ref.id.localeCompare(b.m.ref.id)).map(r => r.m);
      const conflicts = [...new Set(matches.filter((m, i) => matches.some((other, j) => i !== j && other.ref.id === m.ref.id && other.ref.sha256 !== m.ref.sha256)).map(m => m.ref.id))];
      const page = matches.slice(offset, offset + count);
      return { project, skills: page, total: matches.length, offset, truncated: offset + page.length < matches.length, conflicts,
        compatibility: 'Comprueba requiresTools con las capacidades y permisos del cliente actual.' };
    }
    if (name === 'skills_load' || name === 'skills_resource') {
      skillFields(args, name === 'skills_load' ? ['workspace', 'ref', 'reload'] : ['workspace', 'ref', 'name', 'reload'], name);
      if (args.reload !== undefined && typeof args.reload !== 'boolean') throw new Error('reload debe ser booleano');
      const project = (await projectIdentity(root)).id;
      const { ref: fixed, manifest } = this.skills.get(project, skillRef(args.ref));
      if (name === 'skills_resource') {
        const resource = manifest.resources.find(r => r.name === resourceName(args.name));
        if (!resource) throw new Error('skill_resource_missing: recurso ausente en esa versión');
        return { status: 'loaded', ref: fixed, ...resource };
      }
      return { status: 'loaded', ref: fixed, body: manifest.body, requiresTools: manifest.requiresTools,
        ...(manifest.bodySource ? { bodySource: manifest.bodySource } : {}),
        resources: manifest.resources.map(({ content, ...r }) => ({ ...r, bytes: Buffer.byteLength(content) })),
        bindings: this.bindings(), execution: 'Instrucciones para el cliente; no acredita un intento controlado ni amplía permisos.' };
    }
    if (name === 'tasks') {
      skillFields(args, ['workspace', 'operation', 'scope', 'id', 'limit', 'offset', 'detail'], 'tasks');
      const count = limit(args.limit, 20, 100);
      const offset = args.offset ?? 0;
      if (!Number.isInteger(offset) || offset < 0) throw new Error('offset debe ser un entero >= 0');
      if (args.detail !== undefined && !['summary', 'full'].includes(args.detail)) throw new Error('detail debe ser summary o full');
      const inScope = await this.store.taskScope(root, args.scope);
      const live = task => LIVE_RUN.has(task.status) && task.latestRun ? { controller: controllerOf(this.store.run(task.latestRun)) } : {};
      const summary = task => ({ ...taskSummary({ ...task, project: this.store.resolveProject(task) }), ...live(task) });
      if (args.operation === 'list') {
        const rows = this.store.list().reverse().filter(inScope);
        const page = rows.slice(offset, offset + count).map(summary);
        return { tasks: page, total: rows.length, offset, truncated: offset + page.length < rows.length };
      }
      if (!['show', 'events'].includes(args.operation) || typeof args.id !== 'string') throw new Error('tasks requiere operation válido e id');
      const task = this.store.task(args.id);
      if (!inScope(task)) throw new Error('task_scope: la tarea no pertenece al ámbito pedido');
      if (args.operation === 'events') {
        const events = this.store.events(task.id);
        // Los eventos pueden contener textos extensos de herramientas. La CLI
        // conserva el registro completo; el MCP devuelve una ventana acotada.
        const selected = events.slice(-count).map(e => ({ ...e, data: JSON.stringify(e.data).length <= 2000 ? e.data : { summary: 'Evento extenso; consultar phantom events por CLI', originalBytes: Buffer.byteLength(JSON.stringify(e.data)) } }));
        return { events: selected, total: events.length, truncated: selected.length < events.length };
      }
      const run = task.latestRun ? this.store.run(task.latestRun) : null;
      // full: el mismo documento que `phantom show` (tarea y run completos: evidencia, juez, tokens, causa, espera)
      // para una app que pinta la ficha; summary sigue siendo la vista acotada para el contexto de un agente.
      if (args.detail === 'full') return taskDocumentSchema.parse({ ...task, readVersion: TASK_READ_VERSION, project: this.store.resolveProject(task), run, controller: controllerOf(run) });
      return { ...summary(task), contract: task.contract, admission: task.admission ?? null, skillContext: task.skillContext ?? null,
        run: run ? { id: run.id, status: run.status, startedAt: run.startedAt, endedAt: run.endedAt, reason: run.reason,
          turns: run.turns, tools: run.tools, result: run.result, skills: run.skills ?? null,
          mode: run.mode ?? 'execution', recovery: run.recovery ?? null, recoveryOf: run.recoveryOf ?? null,
          children: (run.children ?? []).map(link => {
            const child = this.store.task(link.taskId);
            return { ...link, status: child.status, latestRun: child.latestRun, reason: child.reason ?? null };
          }) } : null };
    }
    throw new Error('Herramienta desconocida');
  }
}

export async function toolkitServerInfo() { const info = await packageInfo(); return { name: info.name, version: info.version }; }

// Una conexión MCP: su propio estado de negociación de Events y sus streams. stdio tiene una; HTTP, una por sesión.
export function toolkitConnection(backend, { serverInfo, events: eventOptions = {}, session = randomUUID() }) {
  // El acceso se revalida en cada entrega: una instalación vinculada solo sirve su propio proyecto.
  const events = new EventsMcp({ serverInfo, instructions: toolkitInstructions, maxStreams: eventOptions.maxStreams, heartbeatMs: eventOptions.heartbeatMs,
    feed: () => new TaskActivityFeed(backend.store, { pollIntervalMs: eventOptions.pollIntervalMs,
      authorize: (_filter, project) => !backend.bound || projectIdentity(backend.bound).id === project.id }) });
  return { events, session, dispatch: (request, { send, signal }) => {
    if (request?.method === 'initialize') backend.sessionStarted?.(session, request.params?.clientInfo);
    return events.handle(request, { signal, send,
      base: req => mcpResponse(req, { tools: toolkitTools, instructions: toolkitInstructions, serverInfo, call: (name, args) => backend.call(name, args, signal, { session }) }) });
  } };
}

export async function serveToolkit(options, { input = process.stdin, output = process.stdout } = {}) {
  const { events: eventOptions = {}, ...toolkitOptions } = options;
  const backend = new Toolkit(toolkitOptions), serverInfo = await toolkitServerInfo();
  const connection = toolkitConnection(backend, { serverInfo, events: eventOptions });
  const lines = createInterface({ input, crlfDelay: Infinity }), pending = new Map();
  let stopping = false;
  const send = value => { if (!stopping && !output.destroyed) output.write(JSON.stringify(value) + '\n'); };
  // Escritura con backpressure para streams: espera 'drain' (o cancelación/cierre) antes de producir más.
  const emit = async (value, signal) => {
    if (stopping || output.destroyed) return;
    if (output.write(JSON.stringify(value) + '\n')) return;
    await new Promise(resolve => {
      const done = () => { output.off('drain', done); output.off('close', done); signal?.removeEventListener('abort', done); resolve(); };
      output.once('drain', done); output.once('close', done); signal?.addEventListener('abort', done, { once: true });
    });
  };
  const stop = () => { stopping = true; for (const item of pending.values()) item.abort.abort(new Error('MCP connection closed')); lines.close(); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  try {
    for await (const line of lines) {
      if (!line.trim()) continue;
      if (Buffer.byteLength(line) > 256000) { send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request too large' } }); continue; }
      let request;
      try { request = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
      if (request?.method === 'notifications/cancelled') { pending.get(request.params?.requestId)?.abort.abort(new Error('MCP request cancelled')); continue; }
      if (pending.has(request?.id)) { send({ jsonrpc: '2.0', id: request.id, error: { code: -32600, message: 'Duplicate request id' } }); continue; }
      const abort = new AbortController();
      const operation = connection.dispatch(request, { signal: abort.signal, send: message => emit(message, abort.signal) })
        .then(response => { if (response) send(response); });
      pending.set(request?.id, { abort, operation });
      operation.then(() => pending.delete(request?.id), error => {
        send({ jsonrpc: '2.0', id: request?.id ?? null, error: { code: -32603, message: error.message } }); pending.delete(request?.id);
      });
    }
  } finally {
    stop(); await Promise.allSettled([...pending.values()].map(p => p.operation));
    process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop); backend.close();
  }
}
