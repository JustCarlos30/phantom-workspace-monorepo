/**
 * Tope de contexto de las sesiones del lienzo, para cualquier motor (Claude Code, Codex, OpenCode).
 *
 * Lleva la curva de cada sesión (una muestra por cada `meta.contextTokens` nuevo del motor) y, cuando un turno visto
 * terminar en esta app deja el contexto por encima del tope, pide al host que compacte esa conversación
 * (`chat.compact`). La misma regla que el coordinador: abrir la app no gasta un turno por su cuenta. Un intento
 * fallido no se repite con el mismo contexto: el siguiente turno, que lo cambia, vuelve a intentarlo.
 *
 * No conoce a Electron ni al socket: recibe las conversaciones y una función que compacta.
 */
import { CONTEXT_CAP, type ChatDocument, type ContextCurve } from '../shared/workspace';

interface Track {
  curve: ContextCurve;
  last?: number;
  operation: string | null;
  /** Se vio correr un turno desde que la app abrió el proyecto. */
  seenRunning: boolean;
  /** Contexto con el que se pidió la última compactación automática. */
  attempted?: number;
  inflight: boolean;
}

export interface ContextGuardOptions {
  /** Pide al host que compacte la conversación. Resuelve al aceptar la petición; lanza si la rechaza. */
  compact(id: string): Promise<void>;
  /** Algo cambió fuera de `observe` (la compactación terminó o falló): hay que volver a publicar. */
  changed(): void;
  cap?: number;
  /** Muestras que se guardan por sesión; las más viejas se descartan. */
  keep?: number;
}

export class ContextGuard {
  private readonly tracks = new Map<string, Track>();
  private readonly cap: number;
  private readonly keep: number;
  constructor(private readonly options: ContextGuardOptions) {
    this.cap = options.cap ?? CONTEXT_CAP;
    this.keep = options.keep ?? 240;
  }

  /** La curva vigente de la sesión, con la misma identidad mientras no cambia. */
  curve(id: string): ContextCurve | undefined {
    const curve = this.tracks.get(id)?.curve;
    return curve && curve.samples.length > 0 ? curve : undefined;
  }

  /** Mira la conversación: añade la muestra nueva, marca compactaciones y decide si toca compactar. */
  observe(id: string, chat: ChatDocument): ContextCurve | undefined {
    let track = this.tracks.get(id);
    if (!track) {
      track = { curve: { samples: [], compactions: [], cap: this.cap }, operation: null, seenRunning: false, inflight: false };
      this.tracks.set(id, track);
    }
    let { samples, compactions, auto } = track.curve;
    let changed = false;
    const tokens = chat.meta?.contextTokens;
    if (typeof tokens === 'number' && tokens > 0 && tokens !== track.last) {
      samples = [...samples, tokens];
      track.last = tokens;
      if (samples.length > this.keep) {
        const drop = samples.length - this.keep;
        samples = samples.slice(drop);
        compactions = compactions.map(index => index - drop).filter(index => index >= 0);
      }
      changed = true;
    }
    const operation = chat.operation ?? null;
    if (operation === 'compact' && track.operation !== 'compact' && samples.length > 0) {
      compactions = [...compactions, samples.length - 1];
      changed = true;
    }
    track.operation = operation;
    if (chat.running) track.seenRunning = true;
    // Una compactación automática que ya terminó deja de mostrarse en curso.
    if (auto?.state === 'compacting' && !track.inflight && operation !== 'compact') { auto = undefined; changed = true; }
    if (changed) track.curve = { samples, compactions, cap: this.cap, ...(auto ? { auto } : {}) };
    if (this.due(track, chat)) this.start(id, track);
    return this.curve(id);
  }

  private due(track: Track, chat: ChatDocument) {
    const tokens = track.last;
    return track.seenRunning && !track.inflight && !chat.running && (chat.operation ?? null) === null && chat.queue.length === 0
      && chat.messages.length > 0 && typeof tokens === 'number' && tokens > this.cap && track.attempted !== tokens;
  }

  private start(id: string, track: Track) {
    track.attempted = track.last;
    track.inflight = true;
    track.curve = { ...track.curve, auto: { state: 'compacting' } };
    void this.options.compact(id).then(
      () => {
        track.inflight = false;
        // El host ya marca `operation: 'compact'`; si lo hizo y acabó antes de que lo viéramos, se limpia aquí.
        if (track.operation !== 'compact') { const { auto: _done, ...rest } = track.curve; track.curve = rest; }
      },
      error => {
        track.inflight = false;
        track.curve = { ...track.curve, auto: { state: 'failed', reason: error instanceof Error ? error.message : String(error) } };
      },
    ).finally(() => { if (this.tracks.get(id) === track) this.options.changed(); });
  }

  forget(id: string) { this.tracks.delete(id); }
  clear() { this.tracks.clear(); }
}
