import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { boundedPath, bootstrapParents } from './workspace.mjs';
import { canonicalArguments, skillMcpResponse } from './skills-mcp.mjs';
import { decideRun } from './permission-policy.mjs';
import { compactionContext } from '../integrations/opencode/compaction.mjs';
import { opencodeDialect } from '../integrations/opencode/dialect.mjs';

const possibleWrite = action => action?.kind === 'write' || action?.kind === 'shell';
const permitsBash = spec => spec.lane === 'direct' && Boolean(spec.shell?.commands?.length);

// La decisión vive en la política única (permission-policy.mjs); authorize conserva su contrato:
// devuelve las rutas autorizadas o lanza el error original (mensaje y guidance) de la denegación.
export async function authorize(root, spec, tool, args, dialect = opencodeDialect) {
  const result = await decideRun({ root, spec, tool, args, dialect });
  if (result.decision !== 'allow') throw result.error;
  return result.paths;
}

export async function startGate({ store, runId, root, spec, knowledge, policyStamp, skills, assertAuthority, inheritedRules = [], dialect = opencodeDialect, clock = Date.now, idleMs = 120000 }) {
  const token = randomBytes(32).toString('hex');
  const capabilities = { knowledge: Boolean(knowledge) && !spec.readScope, skills: Boolean(skills), bash: permitsBash(spec) };
  let sessionId = null, ready = false;
  const calls = new Map();
  const writes = new Map();
  const edited = new Set();
  const toolOutput = Object.create(null);
  const pendingSkills = new Map();
  const pending = new Set();
  let turns = 0;
  const compactions = [];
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
        // Claude Code (trae trigger): la llamada de resumen no pasa por /model, así que se autoriza aquí con la
        // misma autoridad y presupuesto de tokens, sin consumir turno. OpenCode conserva el aviso sin autorización.
        if (data.trigger !== undefined) {
          await assertAuthority?.();
          if (spec.budget.maxTokens !== undefined) {
            if (!medidor) throw new Error('Presupuesto de tokens sin medidor');
            const spent = await medidor();
            if (!Number.isSafeInteger(spent) || spent < 0) throw new Error('Consumo de tokens no medible');
            if (spent >= spec.budget.maxTokens) throw new Error('Presupuesto de tokens agotado');
          }
        }
        store?.patchRun(runId, { compacted: true });
        store?.event(taskId, runId, 'session.compacting', { edited: edited.size, ...(data.trigger !== undefined ? { trigger: data.trigger } : {}) });
        res.end(JSON.stringify({ context: compactionContext({ goal: spec.goal, scope: spec.scope, checks: spec.checks, edited }) })); return;
      } else if (req.url === '/compacted') {
        // Gasto de la petición de resumen de Claude Code (no aparece en el stream); el motor lo suma a su contador.
        const usage = data.usage && typeof data.usage === 'object' ? data.usage : null;
        compactions.push({ trigger: data.trigger ?? null, usage, tokensBefore: data.tokensBefore ?? null, tokensAfter: data.tokensAfter ?? null });
        store?.event(taskId, runId, 'session.compacted', { trigger: data.trigger ?? null, tokensBefore: data.tokensBefore ?? null, tokensAfter: data.tokensAfter ?? null, usage });
      } else if (req.url === '/context') {
        if (!knowledge) throw new Error('Servicio de contexto no disponible');
        if (spec.readScope) throw new Error('Lectura limitada por readScope: el servicio de contexto no está disponible');
        await assertAuthority?.();
        const within = data.path ? (await boundedPath(root, data.path)).relative || '.' : '.';
        const packet = await knowledge.contextPacket(root, { query: data.query ?? '', within, scopes: data.path ? [within] : spec.scope, maxBytes: 14000, signal: abort.signal, inheritedRules });
        await assertAuthority?.();
        abort.signal.throwIfAborted(); store?.active(runId);
        store?.event(taskId, runId, 'context.retrieved', { bytes: packet.metrics.bytes, sources: packet.sources.map(s => ({ citation: s.citation, path: s.path, hash: s.hash })), memories: [...packet.memory.rules, ...packet.memory.observations].map(m => ({ id: m.id, revision: m.revision })), indexStatus: packet.index.status });
        res.end(JSON.stringify(packet)); return;
      } else if (req.url === '/source') {
        if (!knowledge) throw new Error('Servicio de contexto no disponible');
        if (spec.readScope) throw new Error('Lectura limitada por readScope: el servicio de contexto no está disponible');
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
    // Tope de turnos del contrato: Claude Code lo pasa al motor (--max-turns) además de contarlo aquí.
    get maxTurns() { return spec.budget?.maxTurns; },
    get compactions() { return compactions.map(item => ({ ...item })); },
    bind(id) { if (sessionId) throw new Error('La sesión ya está vinculada'); sessionId = id; },
    async close() {
      closed = true; clearTimeout(idleTimer);
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
      await Promise.allSettled([...pending]);
    },
  };
}
