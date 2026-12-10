import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { stopProcess, spawnOwned } from './managed-process.mjs';

export function claudeModel(value) {
  if (typeof value !== 'string' || !value.startsWith('claude-code/')) return null;
  if (value.length === 'claude-code/'.length) throw new Error('Modelo claude-code/ sin nombre: usa claude-code/<modelo>');
  return value.slice('claude-code/'.length);
}

// Esfuerzos que admite Claude Code (--effort): única fuente de la lista para contratos y phantom.models.json.
export const CLAUDE_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);

// Traduce la variante declarada a argv de Claude Code. Sin variante no añade nada, así que el argv no cambia.
export function claudeEffort(variant) {
  if (variant === undefined) return [];
  if (!CLAUDE_EFFORTS.includes(variant)) throw new Error('claude_code_variant: ' + variant);
  return ['--effort', variant];
}

// Tope de contexto por turno (input + cache read + cache write) de toda sesión de Phantom. Debe coincidir con
// CONTEXT_CAP del módulo compartido que crea el lado OpenCode; hasta que exista se define aquí.
export const CLAUDE_CONTEXT_CAP = 140000;

// Alias que acepta `claude --model` y forma de los ids completos (claude-opus-5-5, claude-haiku-4-5-20251001).
export const CLAUDE_MODEL_ALIASES = Object.freeze(['haiku', 'sonnet', 'opus', 'fable', 'default', 'best', 'opusplan']);
const fullClaudeId = /^claude-[a-z]+(?:-[a-z0-9]+)*-\d+(?:-\d+)*(?:-\d{8})?$/;

// Comprobación barata, sin llamada al modelo: alias conocido (con [1m] opcional) o id completo bien formado.
// Acepta `claude-code/<modelo>` o el nombre pelado; los modelos de otro motor se ignoran.
export function claudeModelKnown(value) {
  const name = claudeModel(value) ?? value;
  if (typeof name !== 'string' || !name) return false;
  const bare = name.replace(/\[1m\]$/, '');
  return CLAUDE_MODEL_ALIASES.includes(bare) || fullClaudeId.test(bare);
}

export function assertClaudeModels(models) {
  const own = [...new Set(models)].filter(value => typeof value === 'string' && value.startsWith('claude-code/') && !claudeModelKnown(value));
  if (!own.length) return;
  const error = new Error(`claude_code_model_unknown: model_request_permanent: Claude Code no reconoce ${own.join(', ')}; usa un alias (${CLAUDE_MODEL_ALIASES.slice(0, 4).join(', ')}) o un id completo claude-*`);
  error.code = 'provider_permanent';
  throw error;
}

// Traduce el resultado de error de `claude -p` a la clasificación del runtime: permanente (cuenta, credenciales o
// modelo; sin reintento), límite del proveedor (statusCode 429, lo recoge la cuota) o transitorio.
export function claudeFailure(result, assistant = {}) {
  const status = Number(result?.api_error_status ?? assistant.api_error_status) || null;
  const type = String(result?.api_error_type ?? assistant.api_error_type ?? '');
  const kind = String(assistant.error ?? '');
  const text = [typeof result?.result === 'string' ? result.result : '', ...(Array.isArray(result?.errors) ? result.errors.map(String) : [])].join(' ').trim();
  const detail = `${result?.subtype ?? 'sin_subtype'} ${text}${status ? ` (status ${status})` : ''}${type ? ` [${type}]` : ''}${kind ? ` <${kind}>` : ''}`;
  if (result?.subtype === 'error_max_turns') return new Error('claude_code_error: Presupuesto de turnos agotado en el motor (error_max_turns)');
  const permanent = [401, 403, 404].includes(status) || ['authentication_error', 'permission_error', 'not_found_error'].includes(type) ||
    ['authentication_failed', 'billing_error'].includes(kind) ||
    /invalid api key|please run \/login|not logged in|issue with the selected model|model[^.]{0,80}(?:not found|does not exist|not available|not supported)|unknown model|invalid model/i.test(text);
  if (permanent) {
    const error = new Error('claude_code_error: model_request_permanent: revisa cuenta, credenciales y acceso al modelo; sin reintento automático: ' + detail);
    error.code = 'provider_permanent';
    return error;
  }
  const error = new Error('claude_code_error: ' + detail);
  if (status === 429 || type === 'rate_limit_error' || kind === 'rate_limit' || /rate[ _-]?limit|usage limit|hit your limit|limit reached/i.test(text)) error.statusCode = 429;
  else if (status) error.statusCode = status;
  return error;
}

export function claudeTools({ lane, capabilities }) {
  const builtin = lane === 'conversation' ? [] : ['Read', 'Glob', 'Grep', ...(lane === 'direct' ? ['Edit', 'Write'] : []), ...(capabilities?.bash ? ['Bash'] : [])];
  const own = [...(capabilities?.knowledge ? ['mcp__phantom__context', 'mcp__phantom__source'] : []),
    ...(capabilities?.skills ? ['mcp__phantom__skills_resolve', 'mcp__phantom__skills_load', 'mcp__phantom__skills_resource'] : [])];
  return { builtin, own };
}

export async function startClaudeCode({ root, gate, lane, model, binary = 'claude', env = {}, signal, tracker, tools, budget, diagnostics = false }) {
  signal?.throwIfAborted();
  const temp = await mkdtemp(path.join(tmpdir(), 'phantom-claude-'));
  try {
    await mkdir(path.join(temp, '.claude-plugin'));
    await mkdir(path.join(temp, 'hooks'));
    await writeFile(path.join(temp, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'phantom', version: '0.1.0', description: 'Control de Phantom', author: { name: 'phantom' } }));
    await writeFile(path.join(temp, 'hooks/hooks.json'), JSON.stringify({ description: 'Phantom gate', modules: ['./register.js'] }));
    await copyFile(new URL('../integrations/claude-code-mod.mjs', import.meta.url), path.join(temp, 'hooks/register.js'));
    signal?.throwIfAborted();
  } catch (error) { await rm(temp, { recursive: true, force: true }); throw error; }
  const sessionId = randomUUID();
  const childEnv = {};
  for (const key of ['HOME', 'USER', 'PATH', 'LANG', 'TMPDIR']) if (process.env[key] !== undefined) childEnv[key] = process.env[key];
  Object.assign(childEnv, {
    TERM: 'dumb', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false', ENABLE_TOOL_SEARCH: 'false',
    CLAUDE_CODE_DISABLE_ADVISOR_TOOL: '1', DISABLE_TELEMETRY: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '0', CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', CLAUDE_CODE_DISABLE_CRON: '1',
    // Compactación automática con ventana = tope de contexto: el mod la autoriza en el gate y reinyecta el estado anclado.
    CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(CLAUDE_CONTEXT_CAP),
    CLAUDE_CODE_DISABLE_FILE_MENTIONS: '1', PHANTOM_AGENT_POLICY_OFF: '1', PHANTOM_AGENT_HOOKS_OFF: '1',
    ...env, PHANTOM_CONTROL_URL: gate.url, PHANTOM_CONTROL_TOKEN: gate.token, PHANTOM_SESSION_ID: sessionId,
  });
  const [command, ...priorArgs] = Array.isArray(binary) ? binary : [binary];
  const { builtin, own } = claudeTools({ lane, capabilities: gate.capabilities });
  if (tools !== undefined) builtin.splice(0, builtin.length, ...tools);
  const messages = new Map(), results = [], nativeSessionIds = new Set();
  const finite = value => Number.isFinite(value) ? value : 0;
  const tokens = message => ({ input: finite(message.usage?.input_tokens), output: finite(message.usage?.output_tokens),
    cache: { read: finite(message.usage?.cache_read_input_tokens), write: finite(message.usage?.cache_creation_input_tokens) } });
  // Las peticiones de resumen de una compactación no salen en el stream: el mod las informa al gate (/compacted).
  let compactionModel = model;
  const compactions = () => (gate.compactions ?? []).filter(item => item.usage).map((item, index) => ({ id: `compaction_${index + 1}`, model: compactionModel, usage: item.usage }));
  // Gasto = input + cache write + output (output ya incluye el razonamiento en Claude); cache read excluido.
  const spent = () => [...messages.values(), ...compactions()].reduce((sum, message) => { const t = tokens(message); return sum + t.input + t.cache.write + t.output; }, 0);
  const usage = () => ({ source: 'claude_code_stream_usage', nativeSessionIds: [...nativeSessionIds], reports: [...messages.values()].map(message => ({
    messageId: message.id, model: message.model, provider: 'claude-code', tokens: tokens(message), cost: null,
  })).concat(compactions().map(item => ({ messageId: item.id, model: item.model, provider: 'claude-code', tokens: tokens(item), cost: null, kind: 'compaction' }))),
  estimatedCost: results.length && results.every(result => Number.isFinite(result.total_cost_usd)) ? results.reduce((sum, result) => sum + result.total_cost_usd, 0) : null,
  note: 'Coste reportado por Claude Code; no acredita cargo de factura.' });
  const lifetime = new AbortController();
  // Sesión nativa persistida entre rondas: la primera ronda la crea con --session-id y las siguientes la retoman
  // con --resume, de modo que conservan lecturas y resultados de herramientas. Si una ronda no deja sesión
  // retomable, la siguiente empieza otra con el prompt original y la respuesta anterior acotada.
  let nativeId = randomUUID(), resumable = false;
  const createdSessions = new Set();
  const debugFile = path.join(temp, 'debug.log');
  let active, preparing, pid, stderr = '', debugLog = '', stopping, firstPrompt, previousText = '', lastResult;

  async function launch(args, input, requestSignal, onLine, onClosed) {
    const stopSignal = AbortSignal.any([lifetime.signal, ...[signal, requestSignal].filter(Boolean)]);
    stopSignal.throwIfAborted();
    if (active || preparing) throw new Error('Claude Code: ya hay un proceso en curso');
    let managed;
    if (tracker) {
      preparing = tracker.prepare({ kind: 'engine', command, args, cwd: root, env: childEnv, input, signal: stopSignal });
      try { managed = await preparing; } finally { preparing = undefined; }
    }
    const child = managed?.child ?? spawnOwned('engine', command, args, { cwd: root, env: childEnv, detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
    pid = child.pid;
    let processError, killTimer, stdout = '';
    child.once('error', error => { processError = error; });
    const closed = managed?.closed ?? new Promise(resolve => child.once('close', (code, signal) => resolve({ code, signal })));
    const abort = () => {
      stopProcess(child);
      killTimer ??= setTimeout(() => stopProcess(child, 'SIGKILL'), 2000);
    };
    active = { abort, closed };
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-20000); });
    const lines = onLine ? createInterface({ input: child.stdout, crlfDelay: Infinity }) : undefined;
    if (lines) lines.on('line', onLine);
    else child.stdout.on('data', chunk => { stdout = (stdout + chunk).slice(-20000); });
    child.stdin?.on('error', error => { if (error.code !== 'EPIPE') { processError = error; abort(); } });
    stopSignal.addEventListener('abort', abort, { once: true });
    try {
      if (stopSignal.aborted) abort();
      stopSignal.throwIfAborted();
      if (managed) managed.start();
      else child.stdin.end(input);
      const outcome = await closed;
      const closeError = onClosed?.();
      stopSignal.throwIfAborted();
      if (closeError) throw closeError;
      if (outcome?.error) throw new Error('process_guard: ' + outcome.error);
      return { stdout, processError, outcome };
    } finally {
      abort(); await closed;
      clearTimeout(killTimer);
      stopSignal.removeEventListener('abort', abort);
      lines?.close();
      active = undefined;
    }
  }

  async function request(method, route, body, requestSignal) {
    if (method === 'GET' && route === '/global/health') {
      const timeout = AbortSignal.timeout(10000);
      const { stdout, processError, outcome } = await launch([...priorArgs, '--version'], undefined,
        requestSignal ? AbortSignal.any([requestSignal, timeout]) : timeout);
      if (processError) throw processError;
      const version = stdout.match(/\d+\.\d+\.\d+/)?.[0];
      if (outcome.code !== 0 || !version) throw new Error('Claude Code: no devolvió una versión válida: ' + stdout + stderr);
      return { healthy: true, version };
    }
    if (method === 'POST' && route === '/session') return { id: sessionId };
    if (method === 'GET' && route === `/session/${sessionId}/message`) return [...messages.values()].map(message => ({
      info: { id: message.id, role: 'assistant', modelID: message.model, providerID: 'claude-code', tokens: { ...tokens(message), reasoning: 0 }, cost: null },
    }));
    if (method === 'POST' && route === `/session/${sessionId}/abort`) { if (active) { active.abort(); await active.closed; } return true; }
    if (method !== 'POST' || route !== `/session/${sessionId}/message`) throw new Error(`Claude Code: ruta no soportada ${method} ${route}`);
    // Modelo y esfuerzo por mensaje: el escalado cambia de peldaño dentro de la misma sesión. Sin modelo en el
    // cuerpo (judge, conversación) se conserva el del arranque; con el mismo modelo el argv no cambia.
    const messageModel = body.model?.modelID ?? model;
    if (typeof messageModel !== 'string' || !messageModel) throw new Error('Claude Code: modelo del mensaje inválido');
    if (body.model?.providerID !== undefined && body.model.providerID !== 'claude-code') throw new Error(`Claude Code: el mensaje pide otro cliente (${body.model.providerID})`);
    const effort = claudeEffort(body.variant);
    const textPrompt = body.parts[0].text;
    const resume = resumable;
    let prompt = resume || firstPrompt === undefined ? textPrompt : firstPrompt + '\n\nRONDA ANTERIOR (misma tarea; el workspace conserva tus cambios). Tu respuesta final fue:\n' + previousText.slice(0, 8000) + '\n\nNUEVA INSTRUCCIÓN:\n' + textPrompt;
    firstPrompt ??= textPrompt;
    prompt = prompt.replace(/(?<!mcp__)phantom_skills_/g, 'mcp__phantom__skills_')
      .replace(/(?<!mcp__)phantom_context/g, 'mcp__phantom__context').replace(/(?<!mcp__)phantom_source/g, 'mcp__phantom__source');
    // Tope de pasos en el motor, además del gate: lo que queda del presupuesto de turnos del intento.
    const maxTurns = budget?.maxTurns ?? gate.maxTurns;
    const stepCap = Number.isSafeInteger(maxTurns) && maxTurns > 0 ? ['--max-turns', String(Math.max(1, maxTurns - gate.turns))] : [];
    const args = [...priorArgs, '-p', '--model', messageModel, ...effort,
      '--output-format', 'stream-json', '--verbose', '--include-partial-messages', ...(resume ? ['--resume', nativeId] : ['--session-id', nativeId]), ...stepCap,
      ...(diagnostics ? ['--debug-file', debugFile] : []),
      '--permission-mode', 'dontAsk', '--setting-sources', '', '--strict-mcp-config', '--tools', builtin.join(','), '--allowedTools', [...builtin, ...own].join(','),
      '--disable-slash-commands', '--settings', '{}', '--plugin-dir', temp];
    createdSessions.add(nativeId);
    compactionModel = messageModel;
    const turnsBefore = gate.turns, realMessages = new Set(), deltas = new Map();
    let result, currentId, lastId, unauthorized, assistantError = {}, ownSession = false;
    const record = message => {
      if (!message?.id || String(message.id).startsWith('msg_hook_')) return;
      if (!realMessages.has(message.id)) {
        realMessages.add(message.id);
        const turns = gate.turns - turnsBefore;
        if (realMessages.size > turns) {
          unauthorized ??= new Error(`claude_code_unauthorized_request: ${realMessages.size} mensajes reales, ${turns} turnos`);
          active.abort();
        }
      }
      lastId = message.id;
      const previous = messages.get(message.id);
      messages.set(message.id, { ...previous, ...message, usage: { ...previous?.usage, ...message.usage, ...deltas.get(message.id) } });
    };
    const { processError } = await launch(args, prompt, requestSignal, line => {
      let event;
      try { event = JSON.parse(line); } catch { return; }
      if (typeof event?.session_id === 'string' && event.session_id.trim()) {
        nativeSessionIds.add(event.session_id);
        if (event.session_id === nativeId) ownSession = true;
      }
      if (event?.type === 'assistant') {
        record(event.message);
        if (event.error || event.api_error_status) assistantError = { error: event.error, api_error_status: event.api_error_status, api_error_type: event.api_error_type };
      }
      if (event?.type === 'stream_event') {
        if (event.event?.type === 'message_start') { currentId = event.event.message.id; record(event.event.message); }
        if (event.event?.type === 'message_delta' && event.event.usage && messages.has(currentId)) {
          deltas.set(currentId, { ...deltas.get(currentId), ...event.event.usage });
          record({ id: currentId, usage: event.event.usage });
        }
      }
      if (event?.type === 'result') result = event;
    }, () => {
      results.push(result ?? {}); if (result) lastResult = result;
      // Retomable solo si el motor confirmó la sesión pedida y terminó con resultado; si no, la próxima ronda empieza otra.
      resumable = Boolean(result) && ownSession && realMessages.size > 0;
      if (!resumable) nativeId = randomUUID();
      return unauthorized;
    }).finally(() => diagnostics && readDebug());
    if (!gate.ready) throw new Error('claude_code_mod_missing: Claude Code no confirmó el mod de control de Phantom');
    if (!result) throw new Error('claude_code_no_result: ' + stderr);
    const turns = gate.turns - turnsBefore;
    if (realMessages.size > turns) throw new Error(`claude_code_unauthorized_request: ${realMessages.size} mensajes reales, ${turns} turnos`);
    const text = typeof result.result === 'string' ? result.result : '';
    if (text.includes('PHANTOM_GATE_REFUSED')) throw new Error('claude_code_refused: ' + text);
    if (result.is_error || result.subtype !== 'success') throw claudeFailure(result, assistantError);
    if (!text.trim()) throw new Error('claude_code_empty');
    if (processError) throw processError;
    previousText = text;
    return { info: { id: lastId, role: 'assistant', modelID: messages.get(lastId)?.model ?? messageModel, providerID: 'claude-code' }, parts: [{ type: 'text', text }] };
  }
  // Con diagnostics el log de depuración vive en el directorio temporal del intento; se conserva su cola en memoria
  // antes de que stop() lo borre, para que el runtime la guarde junto al stderr.
  async function readDebug() {
    try { debugLog = (await readFile(debugFile, 'utf8')).slice(-200000); } catch { /* Sin log: el proceso no llegó a escribirlo. */ }
  }
  // Las sesiones nativas se guardan en el directorio de configuración de Claude (no en uno temporal: allí están las
  // credenciales OAuth y un refresco desde una copia invalidaría las del usuario). Al parar se borran las propias.
  async function forgetSessions() {
    const home = childEnv.CLAUDE_CONFIG_DIR ?? (childEnv.HOME ? path.join(childEnv.HOME, '.claude') : null);
    if (!home || !createdSessions.size) return;
    let projects = [];
    try { projects = await readdir(path.join(home, 'projects')); } catch { /* Sin proyectos: nada que borrar. */ }
    const targets = [];
    for (const id of createdSessions) {
      for (const project of projects) targets.push(path.join(home, 'projects', project, id + '.jsonl'), path.join(home, 'projects', project, id));
      targets.push(path.join(home, 'file-history', id), path.join(home, 'session-env', id));
    }
    await Promise.allSettled(targets.map(target => rm(target, { recursive: true, force: true })));
  }
  function stop() {
    stopping ??= (async () => {
      lifetime.abort(new Error('Claude Code detenido'));
      try { await preparing?.catch(() => {}); if (active) { active.abort(); await active.closed; } }
      finally {
        if (diagnostics) await readDebug();
        await rm(temp, { recursive: true, force: true });
        await forgetSessions();
      }
    })();
    return stopping;
  }
  return { request, stop, spent, usage, get pid() { return pid; }, get diagnostics() { return debugLog ? stderr + '\n--- claude --debug-file ---\n' + debugLog : stderr; },
    get result() { return lastResult; }, get nativeSession() { return resumable ? nativeId : null; } };
}

export async function runClaudeCode({ root, gate, prompt, model, tools, binary = 'claude', env = {}, signal, timeoutMs, onMeter, variant }) {
  const timeout = timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs);
  const stopSignal = signal && timeout ? AbortSignal.any([signal, timeout]) : signal ?? timeout;
  const engine = await startClaudeCode({ root, gate, lane: 'inspect', model, tools, binary, env, signal: stopSignal });
  try {
    const session = await engine.request('POST', '/session');
    gate.bind(session.id);
    if (typeof onMeter === 'function') onMeter(engine.spent);
    const response = await engine.request('POST', `/session/${session.id}/message`, { parts: [{ type: 'text', text: prompt }], ...(variant !== undefined && variant !== null ? { variant } : {}) }, stopSignal);
    return { text: response.parts[0].text, sessionId: session.id, usage: engine.usage(), result: engine.result };
  } finally { await engine.stop(); }
}
