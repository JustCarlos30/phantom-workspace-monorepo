import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';

/** Reconocimiento de voz del navegador, donde exista. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

/** El volumen llega suavizado: sube rápido y baja despacio, como un vúmetro. */
const ATTACK = 0.4;
const RELEASE = 0.12;
/** La voz normal queda en torno a 0,1–0,25 de RMS: se amplifica para llenar 0–1. */
const GAIN = 4;

/**
 * Lo que se va oyendo, fuera del estado de React: cada palabra dictada solo re-renderiza a quien lo lee con
 * `useTranscript` (el nodo o el compositor que escucha), no a la mesa que monta `useVoice`.
 */
export interface TranscriptSource {
  get(): string;
  subscribe(listener: () => void): () => void;
}

export interface Voice {
  listening: boolean;
  /** Lo que se va oyendo. Léelo con `useTranscript` donde se pinte. */
  transcript: TranscriptSource;
  toggle: () => void;
}

function createTranscript(initial: string) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    set(next: string) {
      if (next === value) return;
      value = next;
      listeners.forEach((listener) => listener());
    },
  };
}

const SILENT: TranscriptSource = { get: () => '', subscribe: () => () => {} };

/** El texto dictado como valor de React. Sin fuente (no escucha), cadena vacía. */
export function useTranscript(source: TranscriptSource | undefined): string {
  const from = source ?? SILENT;
  return useSyncExternalStore(from.subscribe, from.get, from.get);
}

/**
 * Hablar con Phantom con el micrófono real: el volumen (Web Audio) se escribe como `--voice-level` en la raíz
 * de la mesa (lo heredan el aura y Titi), sin volver a pintar React, y el texto sale del reconocimiento del navegador si lo hay. Sin permiso o
 * sin micrófono, el aura respira sola y no hay texto. `preview` abre ya escuchando con un texto fijo, para
 * ver el estado en Storybook sin micrófono.
 */
export function useVoice(scope: RefObject<HTMLElement | null>, preview?: string): Voice {
  const [listening, setListening] = useState(preview != null);
  const [transcript] = useState(() => createTranscript(preview ?? ''));
  const setTranscript = transcript.set;
  const stopRef = useRef<() => void>(() => setListening(false));

  /* Solo escribe cuando el valor cambia: un nivel quieto no invalida estilos en cada fotograma. */
  const written = useRef('');
  const setLevel = useCallback(
    (level: number) => {
      const value = level.toFixed(3);
      if (value === written.current) return;
      written.current = value;
      scope.current?.style.setProperty('--voice-level', value);
    },
    [scope],
  );

  const start = useCallback(async () => {
    let frame = 0;
    let stream: MediaStream | undefined;
    let audio: AudioContext | undefined;
    let recognition: Recognition | undefined;
    let stopped = false;

    const stop = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      void audio?.close();
      if (recognition) {
        recognition.onend = null;
        recognition.stop();
      }
      setLevel(0);
      setListening(false);
    };
    stopRef.current = stop;
    setTranscript('');
    setListening(true);

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (stopped) return stream.getTracks().forEach((track) => track.stop());
      audio = new AudioContext();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 512;
      audio.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      let level = 0;
      /* El bucle vive lo que el dictado: `stop` lo cancela y no se reprograma sin micrófono abierto. */
      const tick = () => {
        if (stopped) return;
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
        const target = Math.min(1, Math.sqrt(sum / samples.length) * GAIN);
        level += (target - level) * (target > level ? ATTACK : RELEASE);
        setLevel(level);
        frame = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      /* Sin micrófono o sin permiso: el aura respira sola. */
    }

    const speech = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
    const Ctor = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
    if (!Ctor || stopped) return;
    let heard = false;
    recognition = new Ctor();
    recognition.lang = 'es-ES';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.onresult = (event) => {
      heard = true;
      setTranscript(Array.from(event.results, (result) => result[0]?.transcript ?? '').join(''));
    };
    /* Calla y el reconocimiento termina: se cierra el micrófono. Si nunca oyó nada (sin servicio), sigue abierto. */
    recognition.onend = () => heard && stop();
    try {
      recognition.start();
    } catch {
      /* Ya en marcha o no disponible. */
    }
  }, [setLevel, setTranscript]);

  useEffect(() => () => stopRef.current(), []);

  /* La muestra no tiene micrófono: sigue a quien la enciende y la apaga (el control de Storybook) y se
     queda a media voz para que el aura se vea como hablando. */
  const mounted = useRef(false);
  useEffect(() => {
    if (preview != null) {
      setListening(true);
      setTranscript(preview);
      setLevel(0.5);
    } else if (mounted.current) {
      stopRef.current();
      setListening(false);
      setTranscript('');
      setLevel(0);
    }
    mounted.current = true;
  }, [preview, setLevel, setTranscript]);

  const toggle = useCallback(() => (listening ? stopRef.current() : void start()), [listening, start]);
  return { listening, transcript, toggle };
}
