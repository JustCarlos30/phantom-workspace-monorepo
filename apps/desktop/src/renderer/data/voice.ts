/**
 * El motor de voz de la app: en Electron, el puente del main (whisper.cpp local). Fuera de Electron no hay
 * motor que inyectar y `useVoice` usa el reconocimiento del navegador.
 */
import type { VoiceEngine } from '@ds/patterns/mesa';

export function createVoiceEngine(): VoiceEngine | undefined {
  const bridge = typeof window !== 'undefined' ? window.phantom?.voice : undefined;
  if (!bridge) return undefined;
  return {
    status: () => bridge.status(),
    /* Se manda una copia exacta de las muestras: el búfer del dictado sigue creciendo en la mesa. */
    transcribe: (pcm, { final }) => bridge.transcribe(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength) as ArrayBuffer, final),
  };
}
