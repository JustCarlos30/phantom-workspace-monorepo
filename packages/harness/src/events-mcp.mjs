// Extensión MCP Events (SEP-3415, Beta) sobre stdio: server/discover, events/list, events/poll y events/stream.
// events/* son MÉTODOS MCP, no herramientas. Requieren negociación de MCP 2026-07-28 (initialize con esa versión o
// server/discover); los clientes del handshake 2025 siguen viendo exactamente initialize/tools como antes y reciben
// -32601 (data.reason = 'events_not_negotiated') si invocan events/*, sin que eso cuente como soporte.
//
// Una instancia de EventsMcp pertenece a UNA conexión: guarda su estado de negociación y sus streams activos.
// El mismo bucle stdio multiplexa streams y tools/call porque handle() nunca bloquea la lectura de líneas.
import { ActivityError } from './task-events.mjs';

export const EVENTS_EXTENSION = 'io.modelcontextprotocol/events';
export const EVENTS_PROTOCOL = '2026-07-28';
export const LEGACY_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const rpcError = (id, code, message, data) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data ? { data } : {}) } });
const isObject = value => value && typeof value === 'object' && !Array.isArray(value);

export class EventsMcp {
  #feed; #serverInfo; #instructions; #maxStreams; #heartbeatMs; #modern = false; #active = 0; #feedInstance;
  // feed: TaskActivityFeed o función que lo crea bajo demanda (evita abrir SQLite en conexiones que no usan Events).
  constructor({ feed, serverInfo, instructions, maxStreams = 8, heartbeatMs = 15000 }) {
    this.#feed = feed; this.#serverInfo = serverInfo; this.#instructions = instructions; this.#maxStreams = maxStreams; this.#heartbeatMs = heartbeatMs;
  }
  get modern() { return this.#modern; }
  get activeStreams() { return this.#active; }

  #getFeed() { return this.#feedInstance ??= typeof this.#feed === 'function' ? this.#feed() : this.#feed; }

  discover() {
    this.#modern = true;
    // DiscoverResult anuncia versiones, no selecciona protocolVersion. Incluir
    // ambos hacía que clientes con uniones no etiquetadas (Codex/rmcp) lo
    // interpretaran como InitializeResult y rechazaran el descubrimiento.
    return { resultType: 'complete', supportedVersions: [EVENTS_PROTOCOL, ...LEGACY_PROTOCOLS],
      capabilities: { tools: {}, extensions: { [EVENTS_EXTENSION]: {} } }, ttlMs: 0, cacheScope: 'private',
      _meta: { 'io.modelcontextprotocol/serverInfo': this.#serverInfo },
      ...(this.#instructions ? { instructions: this.#instructions } : {}) };
  }

  // Devuelve una Promise<response|null>. `base(request)` atiende el resto de MCP (initialize/tools/ping).
  async handle(request, { send, signal, base }) {
    const method = request?.method, hasId = isObject(request) && Object.hasOwn(request, 'id');
    if (!isObject(request) || request.jsonrpc !== '2.0' || typeof method !== 'string' || !hasId) return base(request);
    if (typeof request.id !== 'string' && !(typeof request.id === 'number' && Number.isFinite(request.id))) return base(request);
    if (method === 'initialize' && request.params?.protocolVersion === EVENTS_PROTOCOL) {
      const response = await base(request);
      if (!response?.result) return response;
      this.#modern = true;
      response.result = { ...response.result, resultType: 'complete', protocolVersion: EVENTS_PROTOCOL,
        capabilities: { ...response.result.capabilities, extensions: { [EVENTS_EXTENSION]: {} } } };
      return response;
    }
    if (method === 'server/discover') return { jsonrpc: '2.0', id: request.id, result: this.discover() };
    if (method.startsWith('events/')) return this.#events(request, { send, signal });
    const response = await base(request);
    if (this.#modern && response?.result && !('resultType' in response.result)) response.result = { resultType: 'complete', ...response.result };
    return response;
  }

  async #events(request, { send, signal }) {
    const { id, method } = request;
    if (!this.#modern) return rpcError(id, -32601, 'Method not found', { reason: 'events_not_negotiated', requires: EVENTS_PROTOCOL, extension: EVENTS_EXTENSION });
    if (!['events/list', 'events/poll', 'events/stream'].includes(method)) return rpcError(id, -32601, 'Method not found');
    const params = request.params ?? {};
    if (!isObject(params)) return rpcError(id, -32602, 'params debe ser un objeto', { reason: 'invalid_params' });
    try {
      if (method === 'events/list') return { jsonrpc: '2.0', id, result: { resultType: 'complete', events: [this.#getFeed().descriptor()] } };
      if (method === 'events/poll') return { jsonrpc: '2.0', id, result: this.#getFeed().poll(params) };
      if (this.#active >= this.#maxStreams) return rpcError(id, -32001, 'Demasiadas suscripciones activas en esta conexión', { reason: 'too_many_subscriptions', max: this.#maxStreams });
      this.#active++;
      try {
        const { requestId: _r, send: _s, signal: _g, heartbeatMs: _h, ...rest } = params;
        await this.#getFeed().stream({ ...rest, requestId: id, signal, heartbeatMs: this.#heartbeatMs,
          send: message => send({ jsonrpc: '2.0', ...message }) });
      } finally { this.#active--; }
      // Una petición cancelada no recibe respuesta (MCP cancellation); al cerrar el servidor/acceso, result vacío.
      return signal?.aborted ? null : { jsonrpc: '2.0', id, result: {} };
    } catch (error) {
      if (error instanceof ActivityError) return rpcError(id, error.code, error.message, { reason: error.reason });
      return rpcError(id, -32603, 'Internal error');
    }
  }
}
