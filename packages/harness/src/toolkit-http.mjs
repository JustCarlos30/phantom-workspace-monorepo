// Transporte HTTP del toolkit (MCP Streamable HTTP): un solo proceso por instancia sirve a todas las sesiones,
// en lugar de un `phantom mcp` stdio por cliente (ADR 0010 §3). Escucha solo en loopback, exige token Bearer y
// rechaza Host u Origin ajenos (rebinding de DNS). Cada sesión MCP tiene su propia conexión: negociación de
// Events, streams y peticiones pendientes; los backends (SQLite) se comparten por cliente y workspace vinculado.
import http from 'node:http';
import { randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, writeFile, mkdir, link, rm } from 'node:fs/promises';
import path from 'node:path';
import { Toolkit, toolkitConnection, toolkitServerInfo } from './toolkit-mcp.mjs';
import { docsStatus } from './docs-drift.mjs';
import { guardBash } from './git-guard.mjs';
import { analyzeTranscript, shouldGate, gateReason, readTranscript, defaultTranscriptRoots, gitChangedCode } from './consolidation.mjs';

export const DEFAULT_HTTP_PORT = 47817;
const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);
const MAX_BODY = 256000;
const TOKEN = /^[A-Za-z0-9_-]{32,}$/;

// Token compartido de la instancia, en <data>/mcp-http.token (0600). Se crea una vez; dos creadores a la vez
// convergen en el mismo archivo porque link() no sobrescribe.
export async function httpToken(data, { create = true } = {}) {
  const file = path.join(data, 'mcp-http.token');
  const current = async () => { try { const value = (await readFile(file, 'utf8')).trim(); if (TOKEN.test(value)) return value; throw new Error(`Token MCP inválido en ${file}`); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } };
  const existing = await current();
  if (existing || !create) return existing;
  await mkdir(data, { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, randomBytes(32).toString('base64url') + '\n', { mode: 0o600, flag: 'wx' });
    try { await link(temp, file); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  } finally { await rm(temp, { force: true }); }
  return current();
}

export function httpEndpoint({ host = '127.0.0.1', port = DEFAULT_HTTP_PORT, workspace, client } = {}) {
  const url = new URL(`http://${host.includes(':') ? `[${host}]` : host}:${port}/mcp`);
  if (workspace) url.searchParams.set('workspace', workspace);
  if (client && client !== 'generic') url.searchParams.set('client', client);
  return url.href;
}

const hostname = value => { try { return new URL(`http://${value}`).hostname.replace(/^\[|\]$/g, ''); } catch { return null; } };
const sameToken = (header, token) => {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? ''); if (!match) return false;
  const given = Buffer.from(match[1]), expected = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
};
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
const validId = id => typeof id === 'string' || typeof id === 'number' && Number.isFinite(id);

// Texto para SessionStart: normas del proyecto (rule/decision) y cuántos hechos de proyecto hay, con las
// herramientas exactas para consultarlos y el cierre que se espera. Acotado para no gastar contexto.
// Palabras que no distinguen un área: sin esto «para», «que» o «los» hacen relevante cualquier memoria.
const STOPWORDS = new Set('que los las del por para con una uno unos unas como más pero sus este esta esto ese esa eso hay ser son fue está están todo toda todos cada sin sobre entre cuando donde desde hasta muy ya también solo the and for with this that from are was not you'.split(' '));

// mode: full (normas completas hasta maxBytes + lista de hechos), relevant (solo lo que comparte términos con el
// prompt, con cuerpo) o pointer (una línea: cuántas hay y cómo consultarlas).
export async function sessionStartContext(backend, cwd, { maxBytes = 6000, prompt = '', mode = 'full' } = {}) {
  if (!cwd || !path.isAbsolute(cwd)) return null;
  let root; try { root = await backend.root(cwd); } catch { return null; }
  const records = (await backend.knowledge.list(root)).filter(r => r.state === 'active' && r.validity?.status === 'current');
  // Orden por relevancia frente al primer prompt (palabras compartidas con key, título y cuerpo); a igualdad, lo más
  // reciente. Así, con cientos de memorias, entra primero lo que toca el encargo y no «las primeras N».
  const words = new Set((String(prompt).normalize('NFC').toLowerCase().match(/[\p{L}\p{N}_]{3,}/gu) ?? []).filter(w => !STOPWORDS.has(w)));
  const score = r => { if (!words.size) return 0; const text = `${r.key} ${r.title} ${r.body}`.toLowerCase(); let n = 0; for (const w of words) if (text.includes(w)) n++; return n; };
  const ranked = list => list.map(r => ({ r, s: score(r) })).sort((a, b) => b.s - a.s || String(b.r.updatedAt).localeCompare(String(a.r.updatedAt))).map(x => ({ ...x.r, relevance: x.s }));
  const rules = ranked(records.filter(r => r.kind === 'rule' || r.kind === 'decision')), facts = ranked(records.filter(r => r.kind === 'fact' || r.kind === 'hypothesis'));
  const cycle = 'Ciclo: consulta con mcp__phantom__memory_query y mcp__phantom__context antes de Grep; al cerrar, guarda bugs o trampas con mcp__phantom__memory_add (kind fact, space project, evidence) o corrige con memory_edit, y termina con «memoria: add|edit|noop».';
  if (mode === 'pointer') return { root, rules: rules.length, facts: facts.length, text: [
    `Phantom: este repo tiene ${rules.length} normas del operador y ${facts.length} hechos (bugs, trampas) en memoria. Antes de cambiar código, búscalos con mcp__phantom__context (query con los términos del encargo; trae las memorias pertinentes y citas de código).`, cycle].join('\n') };
  if (mode === 'relevant') {
    const pick = list => list.filter(r => r.relevance >= Math.max(1, Math.ceil(words.size / 4))).slice(0, 8);
    const hits = [...pick(rules), ...pick(facts)], lines = [`Phantom: memoria del repo ${root} (${rules.length} normas, ${facts.length} hechos). Las que tocan este encargo:`];
    for (const r of hits) { const line = `- [${r.kind}] ${r.key}: ${r.title}. ${r.body.replace(/\s+/g, ' ').slice(0, 400)}`; if (Buffer.byteLength(lines.join('\n') + line) > maxBytes - 600) break; lines.push(line); }
    if (!hits.length) lines.push('- ninguna coincide con el encargo.');
    lines.push(`Las demás (${rules.length + facts.length - hits.length}) no se muestran: si el encargo cambia de área, búscalas con mcp__phantom__context (query del área).`, cycle);
    return { root, rules: rules.length, facts: facts.length, text: lines.join('\n') };
  }
  const lines = [`Phantom: memoria del repo ${root} (${rules.length} normas, ${facts.length} hechos vigentes).`,
    'Normas y decisiones del operador (mandan):'];
  for (const r of rules) {
    const line = `- [${r.kind}] ${r.key}: ${r.title}. ${r.body.replace(/\s+/g, ' ').slice(0, 220)}`;
    if (Buffer.byteLength(lines.join('\n') + line) > maxBytes - 600) { lines.push(`- … y ${rules.length - (lines.length - 2)} más: mcp__phantom__memory_query`); break; }
    lines.push(line);
  }
  if (facts.length) {
    const relevant = facts.filter(f => f.relevance > 0).slice(0, 6), rest = facts.filter(f => !relevant.includes(f));
    if (relevant.length) { lines.push('Hechos relacionados con este encargo (léelos con mcp__phantom__memory_query get antes de tocar el área):'); for (const f of relevant) lines.push(`- ${f.key}: ${f.title}`); }
    if (rest.length) lines.push(`Otros hechos: ${rest.slice(0, 10).map(f => f.key).join(', ')}${rest.length > 10 ? `, … (${rest.length})` : ''}.`);
  }
  try {
    const docs = await docsStatus(root);
    const stale = docs.docs.filter(d => d.status !== 'current');
    if (stale.length) lines.push(`Documentación desactualizada (${stale.length}): ${stale.slice(0, 6).map(d => `${d.path}${d.commits ? ` (por ${d.commits.slice(0, 3).map(c => c.hash).join(', ')})` : d.uncommitted ? ' (cambios sin commit)' : d.missing ? ' (sources borrados)' : ''}`).join('; ')}. Si tu encargo toca esa área, actualízala con la skill documentar (mcp__phantom__docs da el detalle).`);
  } catch { /* sin git o sin docs: nada que avisar */ }
  lines.push(cycle);
  return { root, rules: rules.length, facts: facts.length, text: lines.join('\n') };
}

export async function serveToolkitHttp({ data, host = '127.0.0.1', port = DEFAULT_HTTP_PORT, token, workspace, client = 'generic', idleMs = 3_600_000, events = {}, discovery = true, transcriptRoots = defaultTranscriptRoots() } = {}) {
  if (!data || !path.isAbsolute(data)) throw new Error('El directorio de estado debe ser absoluto');
  if (!LOOPBACK.has(host)) throw new Error('El servidor MCP HTTP solo escucha en loopback (127.0.0.1, ::1 o localhost)');
  token ??= await httpToken(data);
  if (!TOKEN.test(token ?? '')) throw new Error('Token MCP inválido');
  const serverInfo = await toolkitServerInfo();
  const backends = new Map(), sessions = new Map();
  const backendFor = (who, bound) => {
    const key = `${who}\0${bound ?? ''}`;
    let backend = backends.get(key);
    if (!backend) { backend = new Toolkit({ data, client: who, ...(bound ? { workspace: bound } : {}) }); backends.set(key, backend); }
    return backend;
  };
  const endSession = id => { const session = sessions.get(id); if (!session) return; sessions.delete(id); for (const item of session.pending.values()) item.abort.abort(new Error('Sesión MCP cerrada')); };

  const reply = (res, status, body, headers = {}) => {
    if (res.headersSent) return res.end();
    const text = body === undefined ? '' : JSON.stringify(body);
    res.writeHead(status, { ...(text ? { 'content-type': 'application/json' } : {}), ...headers }); res.end(text);
  };
  const readBody = req => new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    // Lo que excede el tope se drena sin guardarlo, para contestar 413 sin cortar la conexión.
    req.on('data', chunk => { size += chunk.length; if (size <= MAX_BODY) chunks.push(chunk); });
    req.on('end', () => size > MAX_BODY ? reject(Object.assign(new Error('Request too large'), { status: 413 })) : resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });

  // Hook http de Claude Code: inyecta las normas vigentes del repo de `cwd` y recuerda el ciclo de memoria, sin
  // depender de que el modelo llame a memory_query. Claude Code 2.1.337 no admite http en SessionStart, así que
  // se engancha a UserPromptSubmit y solo inyecta en el primer prompt de cada sesión. Nunca bloquea: ante fallo, {}.
  const primed = new Map();
  async function memoryHook(req, res, url) {
    if (req.method !== 'POST') return reply(res, 405, undefined, { allow: 'POST' });
    let payload;
    try { payload = JSON.parse(await readBody(req)); } catch (error) { return reply(res, error.status ?? 400, {}); }
    const who = url.searchParams.get('client') ?? 'claude';
    let backend; try { backend = backendFor(who, workspace); } catch { return reply(res, 200, {}); }
    const started = performance.now(), session = typeof payload?.session_id === 'string' ? payload.session_id.slice(0, 80) : null;
    if (payload?.hook_event_name === 'Stop') return stopGate(res, backend, who, session, payload, started);
    if (payload?.hook_event_name === 'PreToolUse') return bashGuard(res, backend, who, session, payload, started);
    const event = payload?.hook_event_name === 'SessionStart' ? 'SessionStart' : 'UserPromptSubmit';
    if (event === 'UserPromptSubmit') {
      if (!session || primed.has(session)) return reply(res, 200, {});
      primed.set(session, Date.now());
      if (primed.size > 5000) for (const [key, at] of primed) if (Date.now() - at > 86_400_000 || primed.size > 4000) primed.delete(key);
    }
    try {
      const context = await sessionStartContext(backend, typeof payload?.cwd === 'string' ? payload.cwd : null, { prompt: typeof payload?.prompt === 'string' ? payload.prompt.slice(0, 2000) : '', mode: ['full', 'relevant', 'pointer'].includes(url.searchParams.get('mode')) ? url.searchParams.get('mode') : 'full' });
      backend.usage?.record({ session, client: who, source: 'hook', workspace: context?.root ?? null, tool: 'hook.memory', ms: performance.now() - started,
        metrics: context ? { rules: context.rules, facts: context.facts, bytes: Buffer.byteLength(context.text) } : { skipped: true } });
      reply(res, 200, context ? { hookSpecificOutput: { hookEventName: event, additionalContext: context.text } } : {});
    } catch (error) {
      backend.usage?.record({ session, client: who, source: 'hook', tool: 'hook.memory', ok: false, ms: performance.now() - started, error: error.message });
      reply(res, 200, {});
    }
  }

  // PreToolUse/Bash: niega git destructivo en el checkout compartido. Ante fallo propio, {}.
  function bashGuard(res, backend, who, session, payload, started) {
    try {
      const verdict = payload.tool_name === 'Bash' ? guardBash({ command: payload.tool_input?.command, cwd: payload.cwd }) : null;
      backend.usage?.record({ session, client: who, source: 'hook', workspace: typeof payload.cwd === 'string' ? payload.cwd : null, tool: 'hook.guard', ms: performance.now() - started, metrics: { denied: Boolean(verdict) } });
      reply(res, 200, verdict ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: verdict.deny } } : {});
    } catch (error) {
      try { backend.usage?.record({ session, client: who, source: 'hook', tool: 'hook.guard', ok: false, ms: performance.now() - started, error: error.message }); } catch { /* sin ledger */ }
      reply(res, 200, {});
    }
  }

  // Stop: compuerta de consolidación. Una vez por sesión, y nunca si Claude ya sigue por un Stop anterior.
  const gated = new Set();
  async function stopGate(res, backend, who, session, payload, started) {
    try {
      if (!session || payload.stop_hook_active || gated.has(session)) return reply(res, 200, {});
      // Claude Code indica la ruta de su transcript; OpenCode no tiene uno en disco y su plugin (integrations/opencode/
      // hooks.mjs) manda el resumen de la sesión ya con la forma JSONL de Claude Code, acotado por MAX_BODY.
      const text = typeof payload.transcript === 'string' ? payload.transcript : await readTranscript(payload.transcript_path, { roots: transcriptRoots });
      if (text === null) return reply(res, 200, {});
      const summary = analyzeTranscript(text);
      // El transcript puede no traer aún el último mensaje: manda last_assistant_message si viene.
      if (typeof payload.last_assistant_message === 'string' && /memoria:\s*(add|edit|retire|noop)/i.test(payload.last_assistant_message)) summary.justified = true;
      if (summary.shell && typeof payload.cwd === 'string' && path.isAbsolute(payload.cwd)) summary.codeEdits = [...new Set([...summary.codeEdits, ...gitChangedCode(payload.cwd)])];
      const block = shouldGate(summary);
      if (block) { gated.add(session); if (gated.size > 5000) gated.delete(gated.values().next().value); }
      backend.usage?.record({ session, client: who, source: 'hook', workspace: typeof payload.cwd === 'string' ? payload.cwd : null, tool: 'hook.stop', ms: performance.now() - started,
        metrics: { blocked: block, codeEdits: summary.codeEdits.length, memoryWrites: summary.memoryWrites, justified: summary.justified, fixedFailingTest: summary.fixedFailingTest } });
      reply(res, 200, block ? { decision: 'block', reason: gateReason(summary) } : {});
    } catch (error) {
      backend.usage?.record({ session, client: who, source: 'hook', tool: 'hook.stop', ok: false, ms: performance.now() - started, error: error.message });
      reply(res, 200, {});
    }
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/mcp' && url.pathname !== '/hooks/memory') return reply(res, 404);
    if (!LOOPBACK.has(hostname(req.headers.host ?? ''))) return reply(res, 403, rpcError(null, -32000, 'Host no permitido'));
    if (req.headers.origin !== undefined) {
      let origin = null; try { origin = new URL(req.headers.origin).hostname.replace(/^\[|\]$/g, ''); } catch { /* origen ilegible */ }
      if (!LOOPBACK.has(origin)) return reply(res, 403, rpcError(null, -32000, 'Origin no permitido'));
    }
    if (!sameToken(req.headers.authorization, token)) return reply(res, 401, rpcError(null, -32000, 'Falta token válido'), { 'www-authenticate': 'Bearer' });
    if (url.pathname === '/hooks/memory') return memoryHook(req, res, url);
    const sessionId = req.headers['mcp-session-id'];
    if (req.method === 'DELETE') {
      if (!sessions.has(sessionId)) return reply(res, 404, rpcError(null, -32001, 'Sesión desconocida'));
      endSession(sessionId); return reply(res, 204);
    }
    // No hay mensajes iniciados por el servidor fuera de una petición: el stream GET no se ofrece.
    if (req.method !== 'POST') return reply(res, 405, undefined, { allow: 'POST, DELETE' });
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return reply(res, 415, rpcError(null, -32000, 'Content-Type debe ser application/json'));
    let message;
    try { message = JSON.parse(await readBody(req)); }
    catch (error) { return error.status ? reply(res, error.status, rpcError(null, -32600, error.message)) : reply(res, 400, rpcError(null, -32700, 'Parse error')); }
    if (!message || typeof message !== 'object' || Array.isArray(message)) return reply(res, 400, rpcError(null, -32600, 'Invalid Request'));

    let session = sessions.get(sessionId), created = null;
    if (message.method === 'initialize' && Object.hasOwn(message, 'id')) {
      let backend;
      try { backend = backendFor(url.searchParams.get('client') ?? client, url.searchParams.get('workspace') ?? workspace); }
      catch (error) { return reply(res, 400, rpcError(message.id, -32602, error.message)); }
      created = randomUUID();
      session = { connection: toolkitConnection(backend, { serverInfo, events, session: created }), pending: new Map(), seen: Date.now() };
      sessions.set(created, session);
    } else if (!sessionId) return reply(res, 400, rpcError(message.id, -32600, 'Falta Mcp-Session-Id; inicia con initialize'));
    else if (!session) return reply(res, 404, rpcError(message.id, -32001, 'Sesión desconocida o caducada'));
    session.seen = Date.now();
    const headers = created ? { 'mcp-session-id': created } : {};

    if (message.method === 'notifications/cancelled') session.pending.get(message.params?.requestId)?.abort.abort(new Error('MCP request cancelled'));
    // Notificaciones y respuestas del cliente no llevan cuerpo de vuelta.
    if (typeof message.method !== 'string' || !Object.hasOwn(message, 'id')) return reply(res, 202, undefined, headers);
    if (!validId(message.id)) return reply(res, 400, rpcError(null, -32600, 'Invalid id'));
    if (session.pending.has(message.id)) return reply(res, 400, rpcError(message.id, -32600, 'Duplicate request id'), headers);

    // La respuesta es JSON salvo que el manejador emita antes de terminar (events/stream): entonces pasa a SSE.
    const abort = new AbortController(), entry = { abort };
    session.pending.set(message.id, entry);
    res.on('close', () => { if (!res.writableFinished) abort.abort(new Error('Cliente desconectado')); });
    let streaming = false;
    const event = value => res.write(`event: message\ndata: ${JSON.stringify(value)}\n\n`);
    const send = async value => {
      if (abort.signal.aborted || res.destroyed) return;
      if (!streaming) { streaming = true; res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', ...headers }); }
      if (event(value)) return;
      await new Promise(resolve => {
        const done = () => { res.off('drain', done); res.off('close', done); abort.signal.removeEventListener('abort', done); resolve(); };
        res.once('drain', done); res.once('close', done); abort.signal.addEventListener('abort', done, { once: true });
      });
    };
    try {
      const response = await session.connection.dispatch(message, { send, signal: abort.signal });
      if (res.destroyed) return;
      if (streaming) { if (response) event(response); res.end(); }
      else if (response) reply(res, 200, response, headers);
      else reply(res, 202, undefined, headers);
    } catch (error) {
      const failure = rpcError(message.id, -32603, error.message);
      if (streaming) { event(failure); res.end(); } else reply(res, 500, failure, headers);
    } finally { session.pending.delete(message.id); session.seen = Date.now(); }
  }

  const server = http.createServer((req, res) => { handle(req, res).catch(error => reply(res, 500, rpcError(null, -32603, error.message))); });
  server.requestTimeout = 0; // events/stream mantiene la respuesta abierta; los latidos la sostienen.
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, () => { server.off('error', reject); resolve(); }); });
  const bound = server.address().port, url = httpEndpoint({ host, port: bound });
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [id, session] of sessions) if (!session.pending.size && now - session.seen > idleMs) endSession(id);
  }, Math.min(idleMs, 60_000)); sweep.unref();
  const discoveryFile = path.join(data, 'mcp-http.json');
  if (discovery) await writeFile(discoveryFile, JSON.stringify({ url, port: bound, pid: process.pid, startedAt: new Date().toISOString() }, null, 2) + '\n', { mode: 0o600 });
  let closing;
  const close = () => closing ??= (async () => {
    clearInterval(sweep);
    for (const id of [...sessions.keys()]) endSession(id);
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(() => resolve()));
    for (const backend of backends.values()) backend.close();
    if (discovery) {
      // Solo se borra el descubrimiento propio: otro servidor pudo ocupar el archivo después.
      try { if (JSON.parse(await readFile(discoveryFile, 'utf8')).pid === process.pid) await rm(discoveryFile, { force: true }); } catch { /* ya no existe */ }
    }
  })();
  return { url, port: bound, server, sessions, close };
}

// Punto de entrada de la CLI: sirve hasta SIGINT/SIGTERM.
export async function runToolkitHttp(options, { log = message => process.stderr.write(message + '\n') } = {}) {
  let served;
  try { served = await serveToolkitHttp(options); }
  catch (error) {
    if (error.code === 'EADDRINUSE') throw new Error(`El puerto ${options.port ?? DEFAULT_HTTP_PORT} ya está en uso: ¿hay otro servidor MCP de Phantom? Revisa ${path.join(options.data, 'mcp-http.json')}`);
    throw error;
  }
  log(`Phantom MCP HTTP en ${served.url} (token en ${path.join(options.data, 'mcp-http.token')})`);
  await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  await served.close();
}
