/**
 * El enlace entre una vista de terminal y la salida de su PTY: captura inicial y salida en vivo, en orden.
 * Sin xterm ni React, para poder probar las carreras: lo que llega mientras se pide la captura se guarda y se
 * aplica después por número de secuencia; un hueco en la secuencia o un corte del host vuelven a pedirla.
 */
import type { TerminalAttachment, TerminalStreamEvent } from '../../shared/terminal';

/** Lo que la vista enseña del proceso. `offline`: sin host; lo visible se conserva. */
export type TerminalStreamStatus = 'connecting' | 'running' | 'exited' | 'lost' | 'offline';

export interface TerminalStreamOptions {
  nodeId: string;
  /** Suscribe la vista en el main y devuelve la pantalla que guarda el host. */
  attach(): Promise<TerminalAttachment>;
  detach(): void;
  /** Eventos de todas las terminales con vista; aquí se filtran por nodo. */
  subscribe(listener: (event: TerminalStreamEvent) => void): () => void;
  /** Sustituye la pantalla por la captura. `current()` dice si esta conexión sigue vigente. */
  replace(data: string, size: { cols: number; rows: number }, current: () => boolean): Promise<void>;
  write(data: string): Promise<void>;
  onStatus(status: TerminalStreamStatus): void;
  onError(message: string): void;
  /** La captura ya está en pantalla: es el momento de ajustar el tamaño. */
  onReady?(): void;
  connected?: boolean;
  /** Tope de salida pendiente de pintar; pasado, se vuelve a pedir una captura acotada. */
  maxBytes?: number;
}

export interface TerminalStream {
  start(): Promise<void>;
  retry(): Promise<void>;
  /** ¿Se puede teclear o redimensionar ahora? */
  canWrite(): boolean;
  dispose(): void;
}

export function createTerminalStream(options: TerminalStreamOptions): TerminalStream {
  const { nodeId, maxBytes = 2 * 1024 * 1024 } = options;
  let disposed = false, epoch = 0, online = options.connected ?? true;
  let ready = false, running = false, attaching = false, refreshing = false;
  let sessionId = '', seq = -1, resyncSeq = -1, exited = false;
  let buffer: Extract<TerminalStreamEvent, { type: 'output' }>[] = [], buffered = 0, pending = 0;
  const reset = () => { ready = false; attaching = false; buffer = []; buffered = 0; pending = 0; };
  const fail = (message: string) => {
    ++epoch; reset(); running = false; refreshing = false;
    options.onStatus('lost'); options.onError(message);
  };
  const deliver = (event: Extract<TerminalStreamEvent, { type: 'output' }>) => {
    if (event.sessionId !== sessionId || event.seq <= seq) return;
    if (event.seq !== seq + 1) { void connect(true); return; }
    const size = event.data.length, version = epoch;
    if (pending + size > maxBytes) { void connect(true); return; }
    seq = event.seq; pending += size;
    options.write(event.data).then(() => { if (version === epoch) pending -= size; }, error => { if (!disposed && version === epoch) fail(error instanceof Error ? error.message : String(error)); });
  };
  /** `background`: la vista sigue mostrando lo que tiene mientras llega la captura nueva. */
  async function connect(background = false): Promise<void> {
    if (disposed || !online) return;
    const version = ++epoch;
    refreshing = background && running;
    reset(); attaching = true; exited = false;
    if (!refreshing) { running = false; options.onStatus('connecting'); }
    options.onError('');
    const current = () => !disposed && version === epoch && online;
    try {
      const result = await options.attach();
      if (!current()) return;
      sessionId = result.sessionId; seq = result.seq;
      // Lo que llegue mientras xterm pinta la captura sigue entrando en la cola.
      await options.replace(result.data, { cols: result.cols, rows: result.rows }, current);
      if (!current()) return;
      const queued = buffer.sort((a, b) => a.seq - b.seq); buffer = []; buffered = 0;
      ready = true;
      for (const event of queued) { deliver(event); if (!current()) return; }
      running = !exited && result.process === 'running';
      options.onStatus(exited ? 'exited' : result.process === 'running' ? 'running' : result.process === 'exited' ? 'exited' : 'lost');
      options.onReady?.();
    } catch (error) {
      if (current()) fail(error instanceof Error ? error.message : String(error));
    } finally {
      if (version === epoch) {
        attaching = false; refreshing = false;
        if (ready && seq < resyncSeq) void connect(true);
      }
    }
  }
  // La suscripción se instala antes de pedir la captura: nada de lo que salga entre medias se pierde.
  const off = options.subscribe(event => {
    if (disposed) return;
    if (event.type === 'connection') {
      if (!event.connected) {
        online = false; ++epoch; reset(); running = false; refreshing = false;
        options.onStatus('offline'); options.onError('');
      } else if (!online) { online = true; void connect(); }
      return;
    }
    if (!online || event.nodeId !== nodeId) return;
    if (event.type === 'resync') {
      resyncSeq = Math.max(resyncSeq, event.seq);
      if (!attaching) void connect(true);
      return;
    }
    if (event.type === 'exit') {
      if (attaching || event.sessionId === sessionId) { exited = true; running = false; if (ready) options.onStatus('exited'); }
      return;
    }
    if (ready) { deliver(event); return; }
    // Solo se guarda durante una conexión en curso: una vista fallida no acumula salida sin límite.
    if (!attaching) return;
    buffered += event.data.length;
    if (buffered > maxBytes) { fail('La pantalla cambió demasiado durante la conexión. Vuelve a conectar.'); return; }
    buffer.push(event);
  });
  if (!online) options.onStatus('offline');
  return {
    start: () => connect(), retry: () => connect(),
    canWrite: () => !disposed && online && (ready || refreshing) && running,
    dispose() { if (disposed) return; disposed = true; ++epoch; reset(); running = false; off(); options.detach(); },
  };
}
