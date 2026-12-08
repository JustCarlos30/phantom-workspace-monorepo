// Ciclo de conexión de los motores. No depende de tareas, juez, coordinación ni persistencia.
import { startOpenCode, assertModelAvailable } from './opencode.mjs';
import { claudeModel, startClaudeCode } from './claude-code.mjs';

export function resultText(response) {
  if (response.info?.error) {
    const error = response.info.error, data = error.data ?? {};
    const permanent = ['ProviderAuthError', 'ModelNotFoundError', 'ProviderModelNotFoundError'].includes(error.name) ||
      [401, 403, 404].includes(data.statusCode) || /unsupported_model|model_not_found|insufficient_quota/.test(JSON.stringify(data)) ||
      error.name === 'APIError' && data.isRetryable !== true && [400, 401, 403, 404, 422].includes(data.statusCode) ||
      data.isRetryable === false && /model.*(?:not supported|unsupported|not available|not found|does not exist)|unsupported.*model/i.test(`${data.message ?? ''} ${data.responseBody ?? ''}`);
    const failure = new Error(permanent
      ? `model_request_permanent: revisa cuenta, credenciales, acceso al modelo y parámetros; sin fallback ni reintento automático; no se intentará reparar código: ${JSON.stringify(error)}`
      : `El motor reportó un error: ${JSON.stringify(error)}`);
    if (permanent) failure.code = 'provider_permanent';
    else if (error.name === 'APIError' || error.name === 'RateLimitError') {
      failure.statusCode = data.statusCode;
      failure.headers = data.responseHeaders ?? data.headers;
    }
    throw failure;
  }
  const text = (response.parts ?? []).filter(p => p.type === 'text' && !p.ignored).map(p => p.text).join('\n').trim();
  if (!text) throw new Error('La sesión terminó sin una respuesta final utilizable');
  return text;
}

export async function prepareEngine(options) {
  if (claudeModel(options.model) !== null) {
    const engine = await startClaudeCode({ root: options.root, gate: options.gate, lane: options.lane, model: claudeModel(options.model),
      binary: options.binary, env: options.env, signal: options.signal, tracker: options.tracker });
    try { const health = await engine.request('GET', '/global/health'); return { engine, health }; }
    catch (error) { await engine.stop(); throw error; }
  }
  const engine = await startOpenCode(options);
  try {
    const timeout = AbortSignal.timeout(30000), startup = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const health = await engine.request('GET', '/global/health', undefined, startup);
    await engine.request('GET', '/agent', undefined, startup);
    if (options.model) await assertModelAvailable(engine, options.model, startup);
    // Peldaños de escalado: se comprueban al arrancar para no descubrir un modelo ausente a mitad del run.
    for (const extra of options.models ?? []) if (extra !== options.model) await assertModelAvailable(engine, extra, startup);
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
