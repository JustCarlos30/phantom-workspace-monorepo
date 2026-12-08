import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadModule, until } from './load.mjs';
const { VoiceBridge, locateVoiceEngine, wavOf, cleanTranscript, whisperArgs, VOICE_MAX_BYTES } = await loadModule('../src/main/voice.ts');
const { createDictation, mergeDictation, resample, floatToPcm16, DICTATION_RATE, DICTATION_MAX_SECONDS } = await loadModule('../../../packages/ui/src/patterns/mesa/dictation.ts');

// Un «whisper-cli» falso: valida el WAV que recibe y cuenta lo que le llegó. Sin micrófono ni modelo real.
const FAKE_ENGINE = `#!${process.execPath}
const { readFileSync } = require('node:fs');
const args = process.argv.slice(2);
const wav = readFileSync(args[args.indexOf('-f') + 1]);
if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 16) !== 'WAVEfmt ' || wav.readUInt32LE(24) !== 16000 || wav.readUInt16LE(22) !== 1 || wav.readUInt16LE(34) !== 16) { console.error('error: WAV inválido'); process.exit(11); }
if (wav.readInt16LE(44) === -1) { console.error('ruido'); console.error('error: failed to read audio'); process.exit(3); }
process.stdout.write('\\n [MÚSICA] hola   mundo ' + (wav.length - 44) / 2 + ' ' + args[args.indexOf('-l') + 1] + (args.includes('-ac') ? ' avance' : ' cierre') + '\\n');
`;

async function installed(t, { engine = true, models = ['ggml-small.bin'] } = {}) {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-voz-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const bin = path.join(home, 'bin'), cache = path.join(home, 'cache'), tmp = path.join(home, 'tmp');
  for (const dir of [bin, path.join(cache, 'whisper'), tmp]) await mkdir(dir, { recursive: true });
  if (engine) { await writeFile(path.join(bin, 'whisper-cli'), FAKE_ENGINE); await chmod(path.join(bin, 'whisper-cli'), 0o700); }
  for (const model of models) await writeFile(path.join(cache, 'whisper', model), 'modelo');
  return { home, bin, tmp, env: { PATH: bin, HOME: home, XDG_CACHE_HOME: cache } };
}
const pcm = (samples, value = 1000) => new Uint8Array(new Int16Array(samples).fill(value).buffer);
const voiced = (seconds, rate = DICTATION_RATE) => new Float32Array(Math.round(seconds * rate)).fill(0.2);

test('el WAV que recibe el motor es PCM16 mono a 16 kHz y la salida queda en una línea sin marcas de no-voz', () => {
  const wav = wavOf(pcm(8));
  assert.equal(wav.length, 44 + 16);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), 36 + 16);
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt32LE(40), 16);
  assert.equal(wav.readInt16LE(44), 1000);
  assert.equal(cleanTranscript('\n [MÚSICA] Abre una terminal\n y revisa.\n'), 'Abre una terminal y revisa.');
  assert.equal(cleanTranscript(' [BLANK_AUDIO] \n'), '');
});

test('un avance acota el contexto de audio a lo grabado; el cierre usa el contexto entero', () => {
  const files = { bin: 'whisper-cli', model: 'm.bin' };
  const interim = whisperArgs(files, 'a.wav', { final: false, seconds: 5, language: 'es', threads: 4 });
  assert.equal(interim[interim.indexOf('-ac') + 1], '384');
  assert.equal(whisperArgs(files, 'a.wav', { final: false, seconds: 60, language: 'es', threads: 4 }).at(-1), '1500');
  const final = whisperArgs(files, 'a.wav', { final: true, seconds: 5, language: 'es', threads: 4 });
  assert.ok(!final.includes('-ac'));
  assert.deepEqual(final.slice(0, 6), ['-m', 'm.bin', '-l', 'es', '-t', '4']);
});

test('sin motor o sin modelo, el estado dice qué falta y cómo ponerlo; con ambos elige el mejor modelo multilingüe', async t => {
  const none = await installed(t, { engine: false });
  const missing = await locateVoiceEngine(none.env);
  assert.equal(missing.ready, false);
  assert.match(missing.message, /whisper\.cpp.*whisper-cli.*PHANTOM_VOICE_BIN/);

  const bare = await installed(t, { models: ['ggml-base.en.bin', 'notas.txt'] });
  const model = await locateVoiceEngine(bare.env);
  assert.equal(model.ready, false);
  assert.match(model.message, /Falta el modelo de voz.*ggml.*PHANTOM_VOICE_MODEL/);
  assert.match((await locateVoiceEngine({ ...bare.env, PHANTOM_VOICE_MODEL: '/no/existe.bin' })).message, /no se puede leer/);
  assert.match((await locateVoiceEngine({ ...bare.env, PHANTOM_VOICE_BIN: '/no/existe' })).message, /no se puede ejecutar/);

  const full = await installed(t, { models: ['ggml-tiny.bin', 'ggml-small.bin', 'ggml-large-v3-turbo-q5_0.bin'] });
  const found = await locateVoiceEngine(full.env);
  assert.deepEqual(found, { ready: true, bin: path.join(full.bin, 'whisper-cli'), model: path.join(full.home, 'cache', 'whisper', 'ggml-large-v3-turbo-q5_0.bin') });
  assert.deepEqual(await new VoiceBridge({ env: full.env }).status(), { ready: true, engine: 'whisper.cpp', model: found.model });
  assert.deepEqual(await new VoiceBridge({ env: none.env }).status(), missing);
});

test('proceso real: el audio llega al motor como WAV, vuelve el texto limpio y no queda audio en disco', async t => {
  const f = await installed(t);
  const bridge = new VoiceBridge({ env: { ...f.env, PHANTOM_VOICE_LANG: 'en' }, tmp: f.tmp });
  assert.equal(await bridge.transcribe(pcm(16000), true), 'hola mundo 16000 en cierre');
  assert.equal(await bridge.transcribe(pcm(8000), false), 'hola mundo 8000 en avance');
  const [dir] = await readdir(f.tmp);
  assert.deepEqual(await readdir(path.join(f.tmp, dir)), [], 'el WAV de cada pase se borra');
  // El motor falla: el error trae su última línea, no un éxito vacío.
  await assert.rejects(bridge.transcribe(pcm(100, -1), true), /failed to read audio/);
  await bridge.close();
  assert.deepEqual(await readdir(f.tmp), [], 'al cerrar se borra el directorio temporal');
  await assert.rejects(bridge.transcribe(pcm(100), true), /ya se cerró/);
});

test('el puente rechaza audio inválido y dice que falta el motor en vez de devolver texto', async t => {
  const f = await installed(t, { engine: false });
  const calls = [];
  const bridge = new VoiceBridge({ env: f.env, tmp: f.tmp, run: async (...args) => { calls.push(args); return 'nunca'; } });
  await assert.rejects(bridge.transcribe(new Uint8Array(0), true), /inválido/);
  await assert.rejects(bridge.transcribe(new Uint8Array(3), true), /inválido/);
  await assert.rejects(bridge.transcribe(new Uint8Array(VOICE_MAX_BYTES + 2), true), /inválido/);
  await assert.rejects(bridge.transcribe(pcm(100), true), /No hay motor de voz instalado/);
  assert.equal(calls.length, 0);
});

test('un pase a la vez: el avance con el motor ocupado se rechaza y el cierre aborta el avance en curso', async t => {
  const f = await installed(t);
  const runs = [];
  const run = (bin, args, signal) => new Promise((resolve, reject) => {
    const entry = { final: !args.includes('-ac'), resolve, aborted: false };
    runs.push(entry);
    signal.addEventListener('abort', () => { entry.aborted = true; reject(new Error('abortado')); });
  });
  const bridge = new VoiceBridge({ env: f.env, tmp: f.tmp, run });
  const interim = bridge.transcribe(pcm(100), false);
  await until(() => runs.length === 1);
  await assert.rejects(bridge.transcribe(pcm(100), false), /ocupado/);
  const final = bridge.transcribe(pcm(200), true);
  await assert.rejects(interim, /abortado/);
  assert.equal(runs[0].aborted, true);
  await until(() => runs.length === 2);
  assert.equal(runs[1].final, true);
  runs[1].resolve(' texto final \n');
  assert.equal(await final, 'texto final');
  // Libre otra vez: admite un avance nuevo.
  const next = bridge.transcribe(pcm(100), false);
  await until(() => runs.length === 3);
  runs[2].resolve('otro');
  assert.equal(await next, 'otro');
});

test('formato del dictado: remuestreo a 16 kHz, PCM16 con tope y lo dictado se suma a lo escrito', () => {
  assert.equal(resample(new Float32Array(48000), 48000).length, 16000);
  const same = new Float32Array(10);
  assert.equal(resample(same, 16000), same);
  assert.deepEqual([...resample(new Float32Array([0, 1, 0, 1]), 32000)], [0, 0]);
  assert.deepEqual([...floatToPcm16(new Float32Array([0, 1, -1, 2, -2, 0.5]))], [0, 32767, -32768, 32767, -32768, 16383]);
  assert.equal(mergeDictation('', 'hola'), 'hola');
  assert.equal(mergeDictation('revisa esto ', 'y avisa'), 'revisa esto y avisa');
  assert.equal(mergeDictation('borrador', ''), 'borrador');
});

test('dictado con motor falso: avances de uno en uno mientras hablas y el cierre transcribe todo', async () => {
  const calls = [], texts = [];
  let release;
  const engine = {
    status: async () => ({ ready: true }),
    transcribe: (pcm, { final }) => { calls.push({ samples: pcm.length, final, first: pcm[0] }); return final ? Promise.resolve('texto definitivo') : new Promise(resolve => { release = resolve; }); },
  };
  const dictation = createDictation(engine, text => texts.push(text));
  assert.equal(dictation.push(voiced(1, 48000), 48000), true);
  assert.equal(calls.length, 0, 'con menos de 1,5 s nuevos no se pide avance');
  dictation.push(voiced(1, 48000), 48000);
  assert.deepEqual(calls, [{ samples: 32000, final: false, first: Math.trunc(0.2 * 0x7fff) }]);
  dictation.push(voiced(3), 16000);
  assert.equal(calls.length, 1, 'con un avance en curso no se lanza otro');
  release('abre una');
  await until(() => texts.length === 1);
  dictation.push(voiced(0.1), 16000);
  assert.deepEqual(calls[1], { samples: 81600, final: false, first: calls[0].first });
  assert.equal(await dictation.finish(), 'texto definitivo');
  assert.deepEqual(calls[2], { samples: 81600, final: true, first: calls[0].first });
  release('avance tardío');
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(texts, ['abre una'], 'un avance que llega tras el cierre no pisa el texto definitivo');
  assert.equal(dictation.push(voiced(1), 16000), false);
  assert.equal(await dictation.finish(), '');
  assert.equal(calls.length, 3);
});

test('dictado en silencio o cancelado no llega al motor; el fallo del cierre se propaga y el tope lo cierra', async () => {
  const calls = [];
  const engine = { status: async () => ({ ready: true }), transcribe: async (pcm, { final }) => { calls.push(final); if (final) throw new Error('motor caído'); throw new Error('ocupado'); } };
  const silent = createDictation(engine, () => assert.fail('no hay texto'));
  silent.push(new Float32Array(16000 * 3), 16000);
  assert.equal(await silent.finish(), '');
  assert.equal(calls.length, 0, 'el silencio no se manda: el motor inventaría texto');

  const cancelled = createDictation(engine, () => assert.fail('no hay texto'));
  cancelled.push(voiced(1), 16000);
  cancelled.cancel();
  assert.equal(await cancelled.finish(), '');
  assert.equal(calls.length, 0);

  const failing = createDictation(engine, () => assert.fail('no hay texto'));
  failing.push(voiced(2), 16000);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(calls, [false], 'el avance fallido se calla');
  await assert.rejects(failing.finish(), /motor caído/);

  const long = createDictation({ status: engine.status, transcribe: async pcm => String(pcm.length) }, () => {});
  assert.equal(long.push(voiced(DICTATION_MAX_SECONDS - 1), 16000), true);
  assert.equal(long.push(voiced(5), 16000), false, 'al llegar al tope pide cerrar');
  assert.equal(await long.finish(), String(DICTATION_MAX_SECONDS * DICTATION_RATE));
});
