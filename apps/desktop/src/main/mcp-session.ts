const PROTOCOL = '2026-07-28';
export class RpcError extends Error {}

/** Transporte MCP acotado y cancelable. No conoce tareas ni Electron. */
export class McpSession {
  private id: string | null = null;
  private seq = 0;
  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly signal: AbortSignal,
    private readonly timeoutMs = 15_000,
    private readonly send: typeof fetch = fetch,
  ) {
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(endpoint.hostname) || endpoint.username || endpoint.password) {
      throw new RpcError('El endpoint del harness debe ser HTTP en loopback');
    }
  }

  async open(): Promise<{ version: string }> {
    const result = await this.request('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'phantom-desktop', version: '0.0.0' } });
    if (!result || typeof result !== 'object' || !('serverInfo' in result)) throw new RpcError('initialize sin serverInfo');
    const info = result.serverInfo;
    if (!info || typeof info !== 'object' || !('version' in info) || typeof info.version !== 'string') throw new RpcError('initialize sin versión');
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    return { version: info.version };
  }

  async close(): Promise<void> {
    if (!this.id) return;
    try { await this.send(this.url, { method: 'DELETE', headers: this.headers(), signal: AbortSignal.timeout(1000), redirect: 'error' }); }
    catch { /* La sesión también caduca en el servidor; cerrar nunca retiene la salida. */ }
    this.id = null;
  }

  async tool(name: string, args: Record<string, unknown>): Promise<unknown> {
    const result = await this.request('tools/call', { name, arguments: args });
    if (!result || typeof result !== 'object') throw new RpcError('Respuesta de herramienta inválida');
    const value = result as { isError?: boolean; content?: { type: string; text?: string }[] };
    const text = value.content?.find((part) => part.type === 'text')?.text;
    if (value.isError || typeof text !== 'string') throw new RpcError(text || `${name} falló`);
    return JSON.parse(text) as unknown;
  }

  async request(method: string, params: unknown): Promise<unknown> {
    const id = ++this.seq;
    const messages = await this.post({ jsonrpc: '2.0', id, method, params });
    const message = messages.find((item) => item && typeof item === 'object' && (item as { id?: unknown }).id === id) as
      | { result?: unknown; error?: { message?: string } } | undefined;
    if (!message) throw new RpcError(`Sin respuesta a ${method}`);
    if (message.error) throw new RpcError(message.error.message ?? `${method} falló`);
    return message.result;
  }

  private headers(): Record<string, string> {
    return { authorization: `Bearer ${this.token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(this.id ? { 'mcp-session-id': this.id } : {}) };
  }

  private async post(message: unknown): Promise<unknown[]> {
    const signal = AbortSignal.any([this.signal, AbortSignal.timeout(this.timeoutMs)]);
    const response = await this.send(this.url, { method: 'POST', headers: this.headers(), body: JSON.stringify(message), signal, redirect: 'error' });
    if (!response.ok) throw new RpcError(`HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
    const session = response.headers.get('mcp-session-id');
    if (session) this.id = session;
    if (response.status === 202) return [];
    const text = await response.text();
    if ((response.headers.get('content-type') ?? '').startsWith('text/event-stream')) {
      return text.replaceAll('\r\n', '\n').split('\n\n').flatMap((event) => {
        const data = event.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
        return data ? [JSON.parse(data) as unknown] : [];
      });
    }
    return [JSON.parse(text) as unknown];
  }
}
