import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { boundedPath, bootstrapParents } from './workspace.mjs';
import { canonicalArguments, skillMcpResponse } from './skills-mcp.mjs';
import { compactionContext } from '../integrations/opencode/compaction.mjs';
import { opencodeDialect } from '../integrations/opencode/dialect.mjs';

const possibleWrite = action => action?.kind === 'write' || action?.kind === 'shell';
const permitsBash = spec => spec.lane === 'direct' && Boolean(spec.shell?.commands?.length);

const withGuidance = async (guidance, run) => {
  try { return await run(); } catch (error) { if (error && typeof error === 'object' && !error.guidance) error.guidance = guidance; throw error; }
};
const readGuidance = root => `Lectura: root vigente de este intento: ${root}. Repite la llamada con una ruta dentro de ese root (relativa o bajo él); no reutilices rutas absolutas del checkout padre/original. Si el archivo no está en el root, devuelve el bloqueo.`;
const writeGuidance = (root, scope) => `Escritura: root vigente: ${root}. Solo se editan archivos exactos del scope (${scope.join(', ') || 'ninguno'}) con ruta dentro del root. Corrige la ruta; si el archivo requerido no está autorizado, solicita revisión del contrato en lugar de repetir la llamada.`;

export async function authorize(root, spec, tool, args, dialect = opencodeDialect) {
  if (spec.lane === 'conversation') throw new Error('La conversación no ejecuta herramientas');
  const action = dialect.classify(tool, args);
  if (action?.kind === 'shell') {
    if (!permitsBash(spec) || typeof action.command !== 'string' || !spec.shell.commands.includes(action.command)) throw new Error('Comando bash no autorizado: se requiere coincidencia exacta con shell.commands');
    const workdir = action.workdir === undefined ? root : action.workdir;
    if (typeof workdir !== 'string' || !workdir || workdir.includes('\\') || workdir.split('/').includes('..')) throw new Error('workdir inválido');
    const { absolute, relative } = await boundedPath(root, workdir);
    if (relative !== '' || await realpath(absolute) !== root) throw new Error('workdir debe ser el root real del run');
    return [...spec.scope];
  }
  if (action?.kind === 'knowledge') return [];
  if (action?.kind === 'skill') return [];
  if (action?.kind !== 'read' && action?.kind !== 'write') throw new Error(`Herramienta fuera del contrato de etapa 1: ${tool}`);
  if (action.kind === 'read') {
    await withGuidance(readGuidance(root), () => boundedPath(root, action.path));
    return [];
  }
  if (spec.lane !== 'direct') throw new Error('El mandato solo permite lectura');
  const paths = action.paths();
  for (const file of paths) {
    const guidance = writeGuidance(root, spec.scope);
    const { absolute, relative } = await withGuidance(guidance, () => boundedPath(root, file, { write: true }));
    if (!spec.scope.includes(relative)) throw Object.assign(new Error(`Edición fuera del alcance: ${relative}`), { guidance });
    try {
      if (!(await lstat(absolute)).isFile()) throw new Error('Se requiere un archivo exacto, no un directorio u otro tipo');
      if (action.create) throw new Error('Usa edit para modificar un archivo existente');
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return paths;
}

export async function startGate({ store, runId, root, spec, knowledge, policyStamp, skills, assertAuthority, inheritedRules = [], dialect = opencodeDialect, clock = Date.now, idleMs = 120000 }) {
  const token = randomBytes(32).toString('hex');
  const capabilities = { knowledge: Boolean(knowledge), skills: Boolean(skills), bash: permitsBash(spec) };
  let sessionId = null, ready = false;
  const calls = new Map();
  const writes = new Map();
  const edited = new Set();
  const toolOutput = Object.create(null);
  const pendingSkills = new Map();
  const pending = new Set();
  let turns = 0;
  let medidor;
  let toolsUsed = 0, lastProgress = null, lastSignature = null, streak = 0, lastActivity = clock(), idleTimer = null, closed = false;
  const notice = (type, data) => {
    try { const run = store?.run(runId); if (run) store.event(run.taskId, runId, type, data); } catch { /* Aviso informativo: nunca bloquea el run. */ }
  };
  const armIdle = () => {
    clearTimeout(idleTimer);
    if (closed || !store) return;
    idleTimer = setTimeout(() => { notice('run.idle', { idleMs: clock() - lastActivity }); armIdle(); }, idleMs);
    idleTimer.unref?.();
  };
  armIdle();
  const handle = async (req, res) => {
    lastActivity = clock(); armIdle();
    const abort = new AbortController();
    res.once('close', () => { if (!res.writableEnded) abort.abort(new Error('context_cancelled')); });
    res.setHeader('Content-Type', 'application/json');
    try {
      const auth = Buffer.from(req.headers.authorization ?? '');
      const expected = Buffer.from(`Bearer ${token}`);
      if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) { res.writeHead(401); res.end('{}'); return; }
      if (req.url === '/mcp/skills') {
        if (!skills) { res.writeHead(404); res.end('{}'); return; }
        if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); res.writeHead(405); res.end('{}'); return; }
        let raw = ''; for await (const chunk of req) { raw += chunk; if (Buffer.byteLength(raw) > 2 * 1024 * 1024) throw new Error('Mensaje MCP excesivo'); }
        let request;
        try { request = JSON.parse(raw); }
        catch { res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })); return; }
        const response = await skillMcpResponse(request, (name, args) => {
          if (!sessionId) throw new Error('skill_session_unbound: todavía no hay sesión ejecutora');
          const active = store?.active(runId);
          if (active && active.task.status !== 'running') throw new Error('El intento ya no admite herramientas');
          const signature = canonicalArguments(args);
          const entry = [...pendingSkills.entries()].find(([, p]) => !p.consumed && p.method === name && p.arguments === signature);
          if (!entry) throw new Error('skill_request_unauthorized: falta la autorización previa de la herramienta');
          entry[1].consumed = true;
          skills.assertReady();
          const result = name === 'resolve' ? skills.resolve(args) : skills[name](args, 'mcp_pending');
          entry[1].result = result;
          return result;
        });
        if (response === null) { res.writeHead(202); res.end(); } else res.end(JSON.stringify(response));
        return;
      }
      if (req.method !== 'POST') throw new Error('Método no permitido');
      let body = '';
      for await (const chunk of req) { body += chunk; if (Buffer.byteLength(body) > 2 * 1024 * 1024) throw new Error('Evento demasiado grande'); }
      const data = JSON.parse(body);
      if (req.url === '/hello') { res.end(JSON.stringify({ ok: true, capabilities })); return; }
      if (req.url === '/ready') { ready = true; res.end('{"ok":true}'); return; }
      store?.active(runId);
      if (!sessionId || data.sessionID !== sessionId) throw new Error('Sesión no vinculada al intento vigente');
      const taskId = store?.run(runId).taskId;
      if (req.url === '/model') {
        await assertAuthority?.();
        skills?.assertReady();
        if (turns >= spec.budget.maxTurns) throw new Error('Presupuesto de turnos agotado');
        turns++;
        try {
          const aggregateLimit = typeof store?.aggregateTokenLimit === 'function' ? store.aggregateTokenLimit(runId) : null;
          if (spec.budget.maxTokens !== undefined || aggregateLimit !== null) {
            if (!medidor) throw new Error('Presupuesto de tokens sin medidor');
            const spent = await medidor();
            if (!Number.isSafeInteger(spent) || spent < 0) throw new Error('Consumo de tokens no medible');
            const charge = typeof store?.chargeTokens === 'function' ? store.chargeTokens(runId, spent) : null;
            if (spec.budget.maxTokens !== undefined && spent >= spec.budget.maxTokens) throw new Error('Presupuesto de tokens agotado');
            if (charge && charge.aggregateLimit !== null && charge.aggregate >= charge.aggregateLimit) throw new Error('Presupuesto agregado de tokens agotado');
          }
          store?.consume(runId, 'model');
          store?.event(taskId, runId, 'model.requested', { model: data.model });
        } catch (error) { turns--; throw error; }
      } else if (req.url === '/before') {
        await assertAuthority?.();
        if (!data.callID || calls.has(data.callID)) throw new Error('Acción duplicada o sin identidad');
        const action = dialect.classify(data.tool, data.args ?? {});
        if (action?.kind === 'knowledge' && !knowledge) throw new Error('La sesión no tiene servicio de contexto');
        if (action?.kind === 'skill' && !skills) throw new Error('La sesión no tiene catálogo de skills');
        if (possibleWrite(action) || action?.kind === 'skill') skills?.assertReady();
        if (knowledge && possibleWrite(action)) await knowledge.assertPolicy(root, spec.scope, policyStamp);
        const paths = await authorize(root, spec, data.tool, data.args ?? {}, { classify: () => action });
        if (calls.has(data.callID)) throw new Error('Acción duplicada');
        store?.consume(runId, 'tool');
        calls.set(data.callID, action);
        if (action?.kind === 'skill') pendingSkills.set(data.callID, { method: action.method, arguments: canonicalArguments(data.args ?? {}), args: structuredClone(data.args ?? {}), consumed: false });
        if (possibleWrite(action)) writes.set(data.callID, paths.map(file => path.relative(root, path.resolve(root, file))));
        // Durabilidad antes del efecto; la confirmación llega por separado.
        toolsUsed++;
        const signature = `${data.tool}\0${canonicalArguments(data.args ?? {})}`;
        streak = signature === lastSignature ? streak + 1 : 1; lastSignature = signature;
        if (streak === 5) notice('run.loop_suspected', { tool: data.tool, repetitions: streak });
        const now = clock();
        if (lastProgress === null || now - lastProgress >= 5000) { lastProgress = now; notice('run.progress', { tools: toolsUsed, lastTool: data.tool, turns }); }
        store?.event(taskId, runId, 'action.intended', data);
        if (action?.kind === 'write') {
          for (const file of paths) {
            const created = await bootstrapParents(root, file, spec);
            if (created.length) store?.event(taskId, runId, 'workspace.parents_created', { file, directories: created });
          }
          store?.active(runId);
          await authorize(root, spec, data.tool, data.args ?? {}, { classify: () => action });
        }
      } else if (req.url === '/after') {
        if (!calls.has(data.callID)) throw new Error('Resultado de acción desconocida');
        store?.event(taskId, runId, 'action.observed', data);
        const bytes = Buffer.byteLength(typeof data.output === 'string' ? data.output : '', 'utf8');
        const output = toolOutput[data.tool] ??= { calls: 0, outputBytes: 0, deliveredBytes: 0 };
        output.calls++;
        output.outputBytes += data.delivery?.originalBytes ?? bytes;
        output.deliveredBytes += data.delivery?.deliveredBytes ?? bytes;
        store?.patchRun(runId, { toolOutput });
        if (calls.get(data.callID)?.kind === 'write') for (const file of writes.get(data.callID) ?? []) edited.add(file);
        const pendingSkill = pendingSkills.get(data.callID);
        if (pendingSkill?.result && typeof data.output === 'string') {
          let observed;
          try { observed = JSON.parse(data.output); } catch { /* Una respuesta fallida o perdida no acredita entrega. */ }
          if (canonicalArguments(observed) === canonicalArguments(pendingSkill.result)) skills.acknowledge(pendingSkill.method, pendingSkill.args);
        }
        pendingSkills.delete(data.callID);
        if (knowledge && writes.has(data.callID)) await knowledge.invalidate(root, writes.get(data.callID));
      } else if (req.url === '/compacting') {
        store?.patchRun(runId, { compacted: true });
        store?.event(taskId, runId, 'session.compacting', { edited: edited.size });
        res.end(JSON.stringify({ context: compactionContext({ goal: spec.goal, scope: spec.scope, checks: spec.checks, edited }) })); return;
      } else if (req.url === '/context') {
        if (!knowledge) throw new Error('Servicio de contexto no disponible');
        await assertAuthority?.();
        const within = data.path ? (await boundedPath(root, data.path)).relative || '.' : '.';
        const packet = await knowledge.contextPacket(root, { query: data.query ?? '', within, scopes: data.path ? [within] : spec.scope, maxBytes: 14000, signal: abort.signal, inheritedRules });
        await assertAuthority?.();
        abort.signal.throwIfAborted(); store?.active(runId);
        store?.event(taskId, runId, 'context.retrieved', { bytes: packet.metrics.bytes, sources: packet.sources.map(s => ({ citation: s.citation, path: s.path, hash: s.hash })), memories: [...packet.memory.rules, ...packet.memory.observations].map(m => ({ id: m.id, revision: m.revision })), indexStatus: packet.index.status });
        res.end(JSON.stringify(packet)); return;
      } else if (req.url === '/source') {
        if (!knowledge) throw new Error('Servicio de contexto no disponible');
        const source = await knowledge.source(root, data.citation);
        abort.signal.throwIfAborted(); store?.active(runId);
        store?.event(taskId, runId, 'source.retrieved', { citation: data.citation, status: source.status, bytes: Buffer.byteLength(source.body ?? '') });
        res.end(JSON.stringify(source)); return;
      } else throw new Error('Ruta desconocida');
      res.end('{"ok":true}');
    } catch (error) {
      try { store?.event(store.run(runId).taskId, runId, 'control.rejected', { endpoint: req.url, reason: error.message }); } catch { /* El error original se devuelve al ejecutor. */ }
      if (!res.destroyed) { res.writeHead(403); res.end(JSON.stringify(error.guidance ? { error: error.message, guidance: error.guidance } : { error: error.message })); }
    }
  };
  const server = createServer((req, res) => {
    const operation = handle(req, res); pending.add(operation);
    operation.then(() => pending.delete(operation), () => pending.delete(operation));
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return {
    url: `http://127.0.0.1:${server.address().port}`, token,
    capabilities,
    meter(fn) {
      if (typeof fn !== 'function') throw new Error('El medidor de tokens requiere una función');
      if (medidor) throw new Error('El medidor de tokens ya está fijado');
      medidor = fn;
    },
    get ready() { return ready; },
    get turns() { return turns; },
    bind(id) { if (sessionId) throw new Error('La sesión ya está vinculada'); sessionId = id; },
    async close() {
      closed = true; clearTimeout(idleTimer);
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
      await Promise.allSettled([...pending]);
    },
  };
}
