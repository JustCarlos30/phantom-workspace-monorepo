// Ciclo de conexión de los motores. No depende de tareas, juez, coordinación ni persistencia.
import { startOpenCode, assertModelAvailable } from './opencode.mjs';
import { assertClaudeModels, claudeModel, startClaudeCode } from './claude-code.mjs';

const header = (headers, name) => {
  if (!headers || typeof headers !== 'object') return undefined;
  const key = Object.keys(headers).find(item => item.toLowerCase() === name);
  return key === undefined ? undefined : headers[key];
};

export function rateLimited(error) {
  const data = error?.data ?? {};
  return error?.name === 'RateLimitError' || data.statusCode === 429 ||
    error?.name === 'APIError' && /\b(?:rate[_ -]?limit(?:ed)?|too many requests)\b/i.test(`${data.message ?? ''} ${data.responseBody ?? ''}`);
}

/** Instante ISO en que el proveedor dice que se libera el límite, o null. X-RateLimit-Reset de OpenRouter va en ms. */
export function limitReset(headers, now = Date.now()) {
  const reset = header(headers, 'x-ratelimit-reset');
  if (reset !== undefined && /^\d+(?:\.\d+)?$/.test(String(reset).trim())) {
    const value = Number(reset), at = value < 1e12 ? value * 1000 : value;
    if (at > now) return new Date(at).toISOString();
  }
  const after = header(headers, 'retry-after');
  if (after !== undefined) {
    const text = String(after).trim(), at = /^\d+$/.test(text) ? now + Number(text) * 1000 : Date.parse(text);
    if (Number.isFinite(at) && at > now) return new Date(at).toISOString();
  }
  return null;
}

export function resultText(response) {
  if (response.info?.error) {
    const error = response.info.error, data = error.data ?? {};
    const permanent = ['ProviderAuthError', 'ModelNotFoundError', 'ProviderModelNotFoundError'].includes(error.name) ||
      [401, 403, 404].includes(data.statusCode) || /unsupported_model|model_not_found|insufficient_quota/.test(JSON.stringify(data)) ||
      error.name === 'APIError' && data.isRetryable !== true && [400, 401, 403, 404, 422].includes(data.statusCode) ||
      data.isRetryable === false && /model.*(?:not supported|unsupported|not available|not found|does not exist)|unsupported.*model/i.test(`${data.message ?? ''} ${data.responseBody ?? ''}`);
    const limited = !permanent && rateLimited(error);
    const resetsAt = limited ? limitReset(data.responseHeaders ?? data.headers) : null;
    // Límite del proveedor (OpenRouter 429): texto normalizado para que el bloqueo quede en `phantom waiting` y en la
    // cola de cuota igual que un límite de Claude Code. La hora de reinicio sale de X-RateLimit-Reset o Retry-After.
    const failure = new Error(permanent
      ? `model_request_permanent: revisa cuenta, credenciales, acceso al modelo y parámetros; sin fallback ni reintento automático; no se intentará reparar código: ${JSON.stringify(error)}`
      : limited ? `rate_limit: ${response.info.providerID ?? 'el proveedor'} respondió 429 (límite de uso del proveedor)${resetsAt ? `; resets at ${resetsAt}` : ''}\n${JSON.stringify(error)}`
        : `El motor reportó un error: ${JSON.stringify(error)}`);
    if (permanent) failure.code = 'provider_permanent';
    else if (error.name === 'APIError' || error.name === 'RateLimitError') {
      failure.statusCode = limited ? 429 : data.statusCode;
      failure.headers = data.responseHeaders ?? data.headers;
      if (resetsAt) failure.retryAt = resetsAt;
    }
    throw failure;
  }
  const text = (response.parts ?? []).filter(p => p.type === 'text' && !p.ignored).map(p => p.text).join('\n').trim();
  if (!text) throw new Error('La sesión terminó sin una respuesta final utilizable');
  return text;
}

export async function prepareEngine(options) {
  if (claudeModel(options.model) !== null) {
    // Un alias o id de Claude desconocido falla antes de arrancar (`provider_permanent`). Con un binario de pruebas no se comprueba.
    if (options.binary === undefined) assertClaudeModels([options.model, ...(options.models ?? [])]);
    const engine = await startClaudeCode({ root: options.root, gate: options.gate, lane: options.lane, model: claudeModel(options.model),
      binary: options.binary, env: options.env, signal: options.signal, tracker: options.tracker, budget: options.budget, diagnostics: options.diagnostics });
    try { const health = await engine.request('GET', '/global/health'); return { engine, health }; }
    catch (error) { await engine.stop(); throw error; }
  }
  const engine = await startOpenCode(options);
  try {
    const timeout = AbortSignal.timeout(30000), startup = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const health = await engine.request('GET', '/global/health', undefined, startup);
    await engine.request('GET', '/agent', undefined, startup);
    // Modelo, variante y peldaños de escalado se comprueban al arrancar para no descubrir a mitad del run un modelo
    // ausente o una variante que el modelo no tiene. `ladder` ({ model, variant }) valida también la variante de cada peldaño.
    const checks = new Map();
    const want = (model, variant) => {
      if (!model) return;
      const seen = checks.get(model) ?? new Set();
      if (variant !== undefined && variant !== null) seen.add(variant);
      checks.set(model, seen);
    };
    want(options.model, options.variant);
    for (const rung of options.ladder ?? []) want(rung?.model, rung?.variant);
    for (const extra of options.models ?? []) want(extra);
    engine.models = {};
    for (const [model, variants] of checks) {
      engine.models[model] = await assertModelAvailable(engine, model, startup);
      for (const variant of variants) await assertModelAvailable(engine, model, startup, { variant });
    }
    if (!options.gate.ready) throw new Error('OpenCode no confirmó el plugin de control de Phantom; revisa sus dependencias con npm ci y el log de arranque');
    if (options.gate.capabilities?.skills) {
      const status = await engine.request('GET', '/mcp', undefined, startup);
      if (status.phantom_skills?.status !== 'connected') throw new Error('El MCP de skills no confirmó conexión');
    }
    options.signal?.throwIfAborted();
    return { engine, health };
  } catch (error) { await engine.stop(); throw error; }
}

export async function attachSession(prepared, options) {
  const timeout = AbortSignal.timeout(30000), signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const session = await prepared.engine.request('POST', '/session', { title: 'Phantom · trabajo controlado' }, signal);
  if (!session.id) throw new Error('OpenCode no devolvió una sesión');
  options.gate.bind(session.id);
  return { ...prepared, session };
}

export async function connect(options) {
  const prepared = await prepareEngine(options);
  try { return await attachSession(prepared, options); }
  catch (error) { await prepared.engine.stop(); throw error; }
}
