import net from 'node:net';
import { randomUUID } from 'node:crypto';

/** Socket del host actual. Reintenta conexiones; nunca reproduce una escritura de resultado ambiguo. */
export class HostRpc {
  private socket: net.Socket | undefined;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private connecting!: Promise<void>;
  private readonly pending = new Map<string, { resolve(value: unknown): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }>();
  constructor(private readonly path: string, private readonly changed: (connected: boolean, message?: string) => void, private readonly event: (event: Record<string, unknown>) => void) {
    this.open();
  }
  private open() {
    if (this.closed) return;
    const socket = net.createConnection(this.path);
    this.socket = socket;
    // Lo recibido sin terminar de línea, en trozos: una respuesta grande no se vuelve a recorrer con cada trozo que llega.
    let pieces: string[] = [], size = 0, connected = false;
    this.connecting = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => socket.destroy(new Error('El host no respondió al conectar')), 5000);
      socket.once('connect', () => { connected = true; clearTimeout(timeout); resolve(); this.changed(true); });
      socket.once('error', error => { clearTimeout(timeout); reject(error); });
      socket.once('close', () => { clearTimeout(timeout); if (!connected) reject(new Error('Conexión al host cerrada antes de conectar')); });
    });
    void this.connecting.catch(() => {});
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      let from = 0, at: number;
      while ((at = chunk.indexOf('\n', from)) >= 0) {
        const line = pieces.length ? pieces.join('') + chunk.slice(from, at) : chunk.slice(from, at);
        pieces = []; size = 0; from = at + 1;
        try {
          const message = JSON.parse(line) as { id?: string; result?: unknown; error?: { message?: string }; event?: Record<string, unknown> };
          if (message.event) this.event(message.event);
          else if (message.id) {
            const pending = this.pending.get(message.id);
            if (!pending) continue;
            this.pending.delete(message.id); clearTimeout(pending.timer);
            if (message.error) pending.reject(new Error(message.error.message || 'El host rechazó la operación'));
            else pending.resolve(message.result);
          }
        } catch { socket.destroy(new Error('Respuesta del host inválida')); return; }
      }
      if (from < chunk.length) {
        const rest = from ? chunk.slice(from) : chunk;
        pieces.push(rest); size += Buffer.byteLength(rest);
        if (size > 32 * 1024 * 1024) socket.destroy(new Error('Mensaje del host demasiado grande'));
      }
    });
    socket.on('error', error => { if (!this.closed) this.changed(false, error.message); });
    socket.once('close', () => {
      for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(new Error('El host se desconectó; el resultado de la operación es desconocido. Revisa el estado antes de repetirla.')); }
      this.pending.clear();
      if (this.closed) return;
      if (connected) this.changed(false, 'Host desconectado');
      this.timer = setTimeout(() => this.open(), 1000);
    });
  }
  /** `timeoutMs`: solo para operaciones que el host tarda en confirmar por diseño (integrar corre las pruebas del proyecto; Docker levanta un servicio). */
  async request(method: string, payload: Record<string, unknown> = {}, timeoutMs = 30_000): Promise<unknown> {
    if (this.closed) throw new Error('Conexión al host cerrada');
    await this.connecting;
    const socket = this.socket;
    if (!socket || socket.destroyed) throw new Error('Host sin conexión');
    const id = randomUUID(), line = `${JSON.stringify({ id, method, payload })}\n`;
    if (Buffer.byteLength(line) > 2 * 1024 * 1024) throw new Error('La petición al host excede el límite');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('El host no confirmó la operación; revisa el estado antes de repetirla')); }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      socket.write(line, error => { if (error) { clearTimeout(timer); this.pending.delete(id); reject(error); } });
    });
  }
  close() {
    this.closed = true; clearTimeout(this.timer); this.socket?.destroy();
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(new Error('Conexión al host cerrada')); }
    this.pending.clear();
  }
}
