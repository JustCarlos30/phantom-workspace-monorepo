/**
 * La voz en el main: el renderer manda el audio del dictado (PCM16 mono a 16 kHz) y aquí lo transcribe un
 * motor local, whisper.cpp (`whisper-cli`), como proceso aparte por cada pase. El audio no sale del equipo y
 * no hay proceso residente: nada queda vivo entre dictados y todo muere con la app (ADR 0010 §2).
 */
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import type { VoiceStatus } from '../shared/voice';

export const VOICE_RATE = 16000;
/** Tope de un dictado (dos minutos, como en la mesa) con un margen: lo que pase de aquí se rechaza. */
export const VOICE_MAX_BYTES = VOICE_RATE * 2 * 125;
/** Un pase que no acaba en este tiempo se mata: el control no se queda esperando para siempre. */
const PASS_TIMEOUT_MS = 120_000;
/** Modelos multilingües de whisper.cpp, del que mejor entiende al más ligero. */
const MODEL_PREFERENCE = ['large-v3-turbo', 'large-v3', 'medium', 'small', 'base', 'tiny'];

export interface VoiceEngineFiles {
  bin: string;
  model: string;
}
export type VoiceLocation = ({ ready: true } & VoiceEngineFiles) | { ready: false; message: string };

const isFile = (path: string, mode: number) => access(path, mode).then(() => true, () => false);

/**
 * Busca el motor instalado: `whisper-cli` (o `PHANTOM_VOICE_BIN`) y un modelo ggml (`PHANTOM_VOICE_MODEL` o
 * el mejor de `~/.cache/whisper`). Si falta algo, el mensaje dice qué y cómo ponerlo; no se instala nada solo.
 */
export async function locateVoiceEngine(env: NodeJS.ProcessEnv = process.env): Promise<VoiceLocation> {
  const candidates = env['PHANTOM_VOICE_BIN'] ? [env['PHANTOM_VOICE_BIN']] : (env['PATH'] ?? '').split(delimiter).filter(Boolean).map((dir) => join(dir, 'whisper-cli'));
  let bin: string | undefined;
  for (const candidate of candidates) {
    if (await isFile(candidate, constants.X_OK)) {
      bin = candidate;
      break;
    }
  }
  if (!bin) {
    return {
      ready: false,
      message: env['PHANTOM_VOICE_BIN']
        ? `No hay motor de voz: PHANTOM_VOICE_BIN apunta a «${env['PHANTOM_VOICE_BIN']}», que no se puede ejecutar.`
        : 'No hay motor de voz instalado. Instala whisper.cpp (el comando `whisper-cli` debe estar en el PATH) o indica su ruta en PHANTOM_VOICE_BIN.',
    };
  }

  const dir = join(env['XDG_CACHE_HOME'] || join(env['HOME'] || homedir(), '.cache'), 'whisper');
  let model = env['PHANTOM_VOICE_MODEL'];
  if (model) {
    if (!(await isFile(model, constants.R_OK))) return { ready: false, message: `Falta el modelo de voz: PHANTOM_VOICE_MODEL apunta a «${model}», que no se puede leer.` };
  } else {
    const files = await readdir(dir).catch(() => [] as string[]);
    const name = MODEL_PREFERENCE.map((size) => files.find((file) => file.startsWith(`ggml-${size}`) && file.endsWith('.bin') && !file.includes('.en'))).find(Boolean);
    if (!name) {
      return {
        ready: false,
        message: `Falta el modelo de voz. Descarga un modelo ggml de whisper.cpp (por ejemplo ggml-small.bin) en ${dir} o indica su ruta en PHANTOM_VOICE_MODEL.`,
      };
    }
    model = join(dir, name);
  }
  return { ready: true, bin, model };
}

/** WAV PCM16 mono: la cabecera de 44 bytes y las muestras tal cual llegaron. */
export function wavOf(pcm: Uint8Array, rate = VOICE_RATE): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.byteLength, 4);
  header.write('WAVEfmt ', 8, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.byteLength, 40);
  return Buffer.concat([header, pcm]);
}

/** Lo que whisper escribe, como una línea de texto: sin marcas de no-voz («[MÚSICA]») ni saltos. */
export function cleanTranscript(output: string): string {
  return output.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Argumentos de un pase. Un avance acota el contexto de audio a lo grabado (más rápido); el cierre lo usa entero. */
export function whisperArgs(files: VoiceEngineFiles, wav: string, options: { final: boolean; seconds: number; language: string; threads: number; vocabulary?: readonly string[] }): string[] {
  const args = ['-m', files.model, '-l', options.language, '-t', String(options.threads), '-nt', '-np', '-sns', '-f', wav];
  /* El vocabulario de Ajustes va como contexto inicial: whisper tiende a escribir esas palabras tal cual. */
  if (options.vocabulary?.length) args.push('--prompt', options.vocabulary.join(', '));
  /* 1500 de contexto son 30 s: a un avance le basta lo grabado y un margen. */
  if (!options.final) args.push('-ac', String(Math.min(1500, Math.max(384, Math.ceil(options.seconds * 50) + 128))));
  return args;
}

/** Lanza el motor y devuelve su salida. Se inyecta en las pruebas. */
export type VoiceRunner = (bin: string, args: string[], signal: AbortSignal) => Promise<string>;

const runWhisper: VoiceRunner = (bin, args, signal) =>
  new Promise((resolve, reject) => {
    execFile(bin, args, { signal, timeout: PASS_TIMEOUT_MS, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      const last = String(stderr).trim().split('\n').at(-1);
      reject(new Error(last ? `${error.message.split('\n')[0]}: ${last}` : error.message));
    });
  });

export interface VoiceOptions {
  env?: NodeJS.ProcessEnv;
  run?: VoiceRunner;
  /** Dónde se escribe el WAV de cada pase (un directorio privado dentro). */
  tmp?: string;
  /** Idioma (dos letras) y vocabulario elegidos en Ajustes. Idioma nulo: `PHANTOM_VOICE_LANG` o español. */
  settings?: () => { language: string | null; vocabulary: readonly string[] };
}

/**
 * El puente de voz del main. Un pase a la vez: el cierre (`final`) aborta el avance en curso y espera a que
 * suelte el motor; un avance que llega con el motor ocupado se rechaza (la mesa pide el siguiente).
 */
export class VoiceBridge {
  private readonly env: NodeJS.ProcessEnv;
  private readonly run: VoiceRunner;
  private readonly tmp: string;
  private readonly settings: VoiceOptions['settings'];
  private dir: Promise<string> | undefined;
  private current: { abort: AbortController; done: Promise<unknown> } | undefined;
  private serial = 0;
  private closed = false;

  constructor(options: VoiceOptions = {}) {
    this.env = options.env ?? process.env;
    this.run = options.run ?? runWhisper;
    this.tmp = options.tmp ?? tmpdir();
    this.settings = options.settings;
  }

  async status(): Promise<VoiceStatus> {
    const found = await locateVoiceEngine(this.env);
    return found.ready ? { ready: true, engine: 'whisper.cpp', model: found.model } : found;
  }

  async transcribe(pcm: Uint8Array, final: boolean): Promise<string> {
    if (this.closed) throw new Error('La voz ya se cerró');
    if (pcm.byteLength === 0 || pcm.byteLength % 2 !== 0 || pcm.byteLength > VOICE_MAX_BYTES) throw new Error('Audio de dictado inválido');
    if (this.current && !final) throw new Error('El motor de voz está ocupado');
    /* El cierre manda: aborta el pase anterior y aguarda a que suelte el motor antes de lanzar el suyo. */
    const previous = this.current;
    previous?.abort.abort();
    const abort = new AbortController();
    const done = (async () => {
      await previous?.done.catch(() => {});
      const found = await locateVoiceEngine(this.env);
      if (!found.ready) throw new Error(found.message);
      this.dir ??= mkdtemp(join(this.tmp, 'phantom-voice-'));
      const wav = join(await this.dir, `dictado-${++this.serial}.wav`);
      await writeFile(wav, wavOf(pcm), { mode: 0o600 });
      try {
        abort.signal.throwIfAborted();
        const threads = Math.max(2, Math.min(8, Math.floor(availableParallelism() / 2)));
        const chosen = this.settings?.();
        const language = chosen?.language ?? (/^[a-z]{2}$/.test(this.env['PHANTOM_VOICE_LANG'] ?? '') ? this.env['PHANTOM_VOICE_LANG']! : 'es');
        return cleanTranscript(await this.run(found.bin, whisperArgs(found, wav, { final, seconds: pcm.byteLength / 2 / VOICE_RATE, language, threads, vocabulary: chosen?.vocabulary }), abort.signal));
      } finally {
        await rm(wav, { force: true });
      }
    })();
    const entry = { abort, done };
    this.current = entry;
    try {
      return await done;
    } finally {
      if (this.current === entry) this.current = undefined;
    }
  }

  /** Al salir la app: mata el pase en curso y borra el audio temporal. */
  async close(): Promise<void> {
    this.closed = true;
    this.current?.abort.abort();
    await this.current?.done.catch(() => {});
    if (this.dir) await rm(await this.dir.catch(() => ''), { recursive: true, force: true }).catch(() => {});
  }
}
