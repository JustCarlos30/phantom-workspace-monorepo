/**
 * El dictado sin React ni DOM: de las muestras del micrófono al texto de un motor de voz. Aquí viven el
 * formato que viaja al motor (PCM16 mono a 16 kHz), cuándo se le pide un avance y cómo se cierra. `useVoice`
 * pone el micrófono y el estado; quien monta la mesa pone el motor.
 */

/** El motor que convierte audio en texto. Lo inyecta quien monta la mesa (en Electron, whisper.cpp local). */
export interface VoiceEngine {
  /** ¿Hay motor? Se pregunta antes de abrir el micrófono: sin motor no se finge que se escucha. */
  status(): Promise<VoiceEngineStatus>;
  /**
   * El texto de todo lo grabado hasta ahora (PCM16 mono a 16 kHz). `final` es el pase de cierre: el motor
   * puede abandonar un avance en curso para atenderlo.
   */
  transcribe(pcm: Int16Array, options: { final: boolean }): Promise<string>;
}

/** Sin motor, `message` dice qué falta y cómo ponerlo: se enseña tal cual. */
export type VoiceEngineStatus = { ready: true } | { ready: false; message: string };

/** La frecuencia que espera el motor. */
export const DICTATION_RATE = 16000;
/** Un dictado no pasa de dos minutos: al llegar, se cierra solo. */
export const DICTATION_MAX_SECONDS = 120;
/** Un avance se pide cuando hay al menos este audio nuevo desde el anterior. */
const INTERIM_NEW_SECONDS = 1.5;
/** Por debajo de este RMS un trozo es silencio: un dictado entero en silencio no llega al motor (inventaría texto). */
const VOICED_RMS = 0.015;

/** Interpolación lineal: basta para reconocer voz a 16 kHz. */
export function resample(input: Float32Array, fromRate: number, toRate = DICTATION_RATE): Float32Array {
  if (fromRate === toRate) return input;
  const length = Math.floor((input.length * toRate) / fromRate);
  const output = new Float32Array(length);
  const ratio = fromRate / toRate;
  for (let i = 0; i < length; i++) {
    const position = i * ratio;
    const index = Math.floor(position);
    const a = input[index] ?? 0;
    const b = input[index + 1] ?? a;
    output[i] = a + (b - a) * (position - index);
  }
  return output;
}

export function floatToPcm16(samples: Float32Array): Int16Array {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i] ?? 0));
    pcm[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return pcm;
}

/** Lo dictado se suma a lo que ya había escrito en el campo; no lo pisa. */
export function mergeDictation(draft: string, heard: string): string {
  if (!heard) return draft;
  return draft.trim() ? `${draft.trimEnd()} ${heard}` : heard;
}

export interface Dictation {
  /** Un trozo del micrófono. Devuelve `false` cuando el dictado llegó a su tope y hay que cerrarlo. */
  push(samples: Float32Array, rate: number): boolean;
  /** Cierra: pide el texto definitivo de todo lo grabado. Sin voz, cadena vacía y no se llama al motor. */
  finish(): Promise<string>;
  /** Descarta: nada de lo pendiente llega a `onText`. */
  cancel(): void;
}

/**
 * Un dictado: acumula el audio y, mientras hablas, pide avances al motor de uno en uno (cada avance
 * transcribe todo lo grabado, así el texto se corrige solo). Un avance que falla se calla: el error que
 * cuenta es el del cierre.
 */
export function createDictation(engine: VoiceEngine, onText: (text: string) => void): Dictation {
  const chunks: Int16Array[] = [];
  let size = 0;
  let voiced = false;
  let busy = false;
  let closed = false;
  let sentSize = 0;

  const all = () => {
    const pcm = new Int16Array(size);
    let at = 0;
    for (const chunk of chunks) {
      pcm.set(chunk, at);
      at += chunk.length;
    }
    return pcm;
  };

  const interim = () => {
    if (busy || closed || !voiced || size - sentSize < INTERIM_NEW_SECONDS * DICTATION_RATE) return;
    busy = true;
    sentSize = size;
    engine
      .transcribe(all(), { final: false })
      .then((text) => {
        if (!closed) onText(text);
      })
      .catch(() => {})
      .finally(() => {
        busy = false;
      });
  };

  return {
    push(samples, rate) {
      if (closed) return false;
      const room = DICTATION_MAX_SECONDS * DICTATION_RATE - size;
      const resampled = resample(samples, rate);
      const kept = resampled.length > room ? resampled.subarray(0, room) : resampled;
      if (!voiced) {
        let sum = 0;
        for (const sample of kept) sum += sample * sample;
        voiced = kept.length > 0 && Math.sqrt(sum / kept.length) >= VOICED_RMS;
      }
      chunks.push(floatToPcm16(kept));
      size += kept.length;
      interim();
      return size < DICTATION_MAX_SECONDS * DICTATION_RATE;
    },
    async finish() {
      if (closed) return '';
      closed = true;
      return voiced ? engine.transcribe(all(), { final: true }) : '';
    },
    cancel() {
      closed = true;
    },
  };
}
