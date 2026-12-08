import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { createDictation, mergeDictation, type Dictation, type VoiceEngine } from './dictation';

/** Reconocimiento de voz del navegador, donde exista. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

/** Las muestras crudas de una pista de audio (WebCodecs): lo que se manda al motor de voz. */
interface AudioFrame {
  sampleRate: number;
  numberOfFrames: number;
  copyTo(destination: Float32Array, options: { planeIndex: number; format: 'f32-planar' }): void;
  close(): void;
}
type TrackProcessorCtor = new (init: { track: MediaStreamTrack }) => { readable: ReadableStream<AudioFrame> };

/** Lo que dice el reconocimiento del navegador cuando no puede, en palabras. Lo demás (silencio, corte) no es un fallo. */
const RECOGNITION_PROBLEM: Record<string, string> = {
  network: 'El reconocimiento de voz del navegador no tiene servicio aquí: no puede escribir lo que dices.',
  'not-allowed': 'El micrófono no tiene permiso: no se puede dictar.',
  'service-not-allowed': 'El reconocimiento de voz del navegador no está permitido aquí.',
  'audio-capture': 'No se encontró un micrófono.',
  'language-not-supported': 'El reconocimiento de voz del navegador no admite este idioma.',
};
const said = (error: unknown) => (error instanceof Error ? error.message : String(error));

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
  /** El micrófono está abierto. */
  listening: boolean;
  /** El micrófono ya se cerró y el motor escribe el texto definitivo: el campo aún sigue al dictado. */
  transcribing: boolean;
  /** Por qué no se puede dictar (sin motor, sin micrófono, el motor falló), listo para enseñar. Se limpia al volver a hablar. */
  problem?: string;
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
 * El campo que recibe un dictado: mientras `following` (se escucha o se termina de transcribir), lo oído se
 * suma a lo que ya había escrito; al acabar queda en el campo, para corregir o enviar con Enter.
 */
export function useDictationField(following: boolean, transcript: string | undefined, text: string, setText: (text: string) => void) {
  const base = useRef('');
  const was = useRef(false);
  const current = useRef(text);
  current.current = text;
  useEffect(() => {
    if (following && !was.current) base.current = current.current;
    was.current = following;
    if (following && transcript != null) setText(mergeDictation(base.current, transcript));
  }, [following, transcript, setText]);
}

/**
 * Hablar con Phantom con el micrófono real: el volumen (Web Audio) se escribe como `--voice-level` en la raíz
 * de la mesa (lo heredan el aura y Titi), sin volver a pintar React. El texto lo escribe el motor que se
 * inyecta (`engine`: en Electron, uno local); sin motor inyectado, el reconocimiento del navegador si lo hay.
 * Nada finge escuchar: sin motor, sin micrófono o sin servicio, no se abre (o se cierra) y `problem` dice por
 * qué. Al parar, el motor escribe el texto definitivo (`transcribing`) y queda en el campo. `preview` abre ya
 * escuchando con un texto fijo, para ver el estado en Storybook sin micrófono.
 */
export function useVoice(scope: RefObject<HTMLElement | null>, preview?: string, engine?: VoiceEngine): Voice {
  const [listening, setListening] = useState(preview != null);
  const [transcribing, setTranscribing] = useState(false);
  const [problem, setProblem] = useState<string>();
  /* Cada dictado tiene su turno: lo que llegue de uno anterior (un cierre lento, un permiso tardío) se descarta. */
  const turn = useRef(0);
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
    const mine = ++turn.current;
    let frame = 0;
    let stream: MediaStream | undefined;
    let audio: AudioContext | undefined;
    let recognition: Recognition | undefined;
    let dictation: Dictation | undefined;
    let reader: ReadableStreamDefaultReader<AudioFrame> | undefined;
    let stopped = false;

    const stop = (why?: string) => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(frame);
      void reader?.cancel().catch(() => {});
      stream?.getTracks().forEach((track) => track.stop());
      void audio?.close();
      if (recognition) {
        recognition.onend = null;
        recognition.onerror = null;
        recognition.stop();
      }
      setLevel(0);
      setListening(false);
      if (why) setProblem(why);
      if (!dictation) return;
      /* Con un fallo, o si este dictado ya no es el vigente (otro empezó, la mesa se desmontó), no se transcribe. */
      if (why || turn.current !== mine) return dictation.cancel();
      /* El micrófono ya está cerrado; el motor escribe lo definitivo y eso es lo que queda en el campo. */
      setTranscribing(true);
      dictation
        .finish()
        .then((text) => turn.current === mine && setTranscript(text))
        .catch((error) => turn.current === mine && setProblem(`No se pudo transcribir lo que dijiste. ${said(error)}`))
        .finally(() => turn.current === mine && setTranscribing(false));
    };
    stopRef.current = () => stop();
    setProblem(undefined);
    setTranscribing(false);
    setTranscript('');

    if (engine) {
      /* Sin motor no se abre el micrófono: se dice qué falta. */
      const status = await engine.status().catch((error): { ready: false; message: string } => ({ ready: false, message: said(error) }));
      if (turn.current !== mine || stopped) return;
      if (!status.ready) return stop(status.message);
    }
    setListening(true);

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      return stop(`No se pudo abrir el micrófono. ${said(error)}`);
    }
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

    if (engine) {
      /* El motor inyectado recibe el audio crudo de la pista; el texto vuelve por avances y al cerrar. */
      const Processor = (window as unknown as { MediaStreamTrackProcessor?: TrackProcessorCtor }).MediaStreamTrackProcessor;
      const track = stream.getAudioTracks()[0];
      if (!Processor || !track) return stop('Esta ventana no puede leer el audio del micrófono para el motor de voz.');
      dictation = createDictation(engine, (text) => turn.current === mine && !stopped && setTranscript(text));
      reader = new Processor({ track }).readable.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done || stopped) {
            value?.close();
            break;
          }
          const channel = new Float32Array(value.numberOfFrames);
          value.copyTo(channel, { planeIndex: 0, format: 'f32-planar' });
          const rate = value.sampleRate;
          value.close();
          if (!dictation.push(channel, rate)) stop();
        }
      } catch (error) {
        stop(`Se cortó el audio del micrófono. ${said(error)}`);
      }
      return;
    }

    const speech = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
    const Ctor = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
    if (!Ctor) return stop('Este navegador no tiene reconocimiento de voz: no puede escribir lo que dices.');
    let heard = false;
    recognition = new Ctor();
    recognition.lang = 'es-ES';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.onresult = (event) => {
      heard = true;
      setTranscript(Array.from(event.results, (result) => result[0]?.transcript ?? '').join(''));
    };
    /* Sin servicio o sin permiso no se sigue «escuchando» con el aura: se cierra y se dice. */
    recognition.onerror = (event) => {
      const why = RECOGNITION_PROBLEM[event.error ?? ''];
      if (why) stop(why);
    };
    /* Calla y el reconocimiento termina: se cierra el micrófono; lo oído queda en el campo. */
    recognition.onend = () => heard && stop();
    try {
      recognition.start();
    } catch (error) {
      stop(`El reconocimiento de voz del navegador no arrancó. ${said(error)}`);
    }
  }, [engine, setLevel, setTranscript]);

  useEffect(
    () => () => {
      turn.current++;
      stopRef.current();
    },
    [],
  );

  /* La muestra no tiene micrófono: sigue a quien la enciende y la apaga (el control de Storybook) y se
     queda a media voz para que el aura se vea como hablando. */
  const mounted = useRef(false);
  useEffect(() => {
    if (preview != null) {
      setListening(true);
      setTranscript(preview);
      setLevel(0.5);
    } else if (mounted.current) {
      turn.current++;
      stopRef.current();
      setListening(false);
      setTranscribing(false);
      setTranscript('');
      setLevel(0);
    }
    mounted.current = true;
  }, [preview, setLevel, setTranscript]);

  const toggle = useCallback(() => (listening ? stopRef.current() : void start()), [listening, start]);
  return { listening, transcribing, problem, transcript, toggle };
}
