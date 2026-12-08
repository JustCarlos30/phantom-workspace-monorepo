import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { lstat, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { boundedPath } from './workspace.mjs';

// Verificación visual (README "Verificación visual"): un check `kind: "visual"` ejecuta su argv, que escribe PNG
// en rutas declaradas del workspace ignoradas por Git. Phantom no renderiza, no compara píxeles ni conoce frameworks:
// solo valida que cada captura existe, es un PNG legible y está dentro del workspace, la archiva fuera de él
// (evidencia del run, con sha256) y se la enseña al judge.

export const VISUAL_LIMITS = Object.freeze({ screenshotsPerCheck: 8, screenshotBytes: 8 * 1024 * 1024 });
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');

/** Ancho y alto de un PNG válido (firma + IHDR) o un motivo de rechazo. */
export function pngInfo(buffer) {
  if (!buffer.length) return { error: 'vacía' };
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return { error: 'no es un PNG' };
  if (buffer.readUInt32BE(8) !== 13 || buffer.toString('latin1', 12, 16) !== 'IHDR') return { error: 'PNG sin cabecera IHDR' };
  const width = buffer.readUInt32BE(16), height = buffer.readUInt32BE(20);
  if (!width || !height) return { error: 'PNG de tamaño 0' };
  return { width, height };
}

/** Rutas ignoradas por Git en `root` (solo las que lo están). Un archivo versionado nunca cuenta como ignorado. */
export function ignoredPaths(root, files) {
  if (!files.length) return new Set();
  const result = spawnSync('git', ['--no-optional-locks', 'check-ignore', '--stdin', '-z'], { cwd: root, input: files.join('\0') + '\0', encoding: 'utf8' });
  if (result.error || ![0, 1].includes(result.status)) throw result.error ?? new Error(`git check-ignore: ${result.stderr}`);
  return new Set(result.stdout.split('\0').filter(Boolean));
}

/** Antes del preflight: cada captura declarada debe estar ignorada por Git, si no ensuciaría el snapshot. */
export function assertCapturesIgnored(root, checks) {
  const declared = checks.filter(item => item.kind === 'visual').flatMap(item => item.screenshots);
  const ignored = ignoredPaths(root, declared);
  const missing = declared.filter(file => !ignored.has(file));
  if (missing.length) throw new Error(`visual_not_ignored: las capturas de un check visual deben estar ignoradas por Git (no versionadas) para no entrar en el snapshot ni en el parche: ${missing.join(', ')}`);
}

// Lee una captura sin seguir enlaces: boundedPath rechaza symlinks en cualquier componente y el archivo final debe ser regular.
async function readCapture(root, file) {
  const { absolute } = await boundedPath(root, file);
  const stat = await lstat(absolute).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  if (!stat) return { error: 'ausente' };
  if (stat.isSymbolicLink()) return { error: 'es un enlace simbólico' };
  if (!stat.isFile()) return { error: 'no es un archivo regular' };
  if (stat.size > VISUAL_LIMITS.screenshotBytes) return { error: `supera ${VISUAL_LIMITS.screenshotBytes} bytes` };
  const buffer = await readFile(absolute);
  return { buffer };
}

/** Valida las capturas de un check visual tras su comando. Devuelve { captures } o { error }. */
export async function inspectCaptures(root, screenshots) {
  const captures = [];
  for (const file of screenshots) {
    let read;
    try { read = await readCapture(root, file); }
    catch (error) { return { captures: [], error: `visual_capture: ${file}: ${error.message}` }; }
    if (read.error) return { captures: [], error: `visual_capture: ${file}: ${read.error}` };
    const info = pngInfo(read.buffer);
    if (info.error) return { captures: [], error: `visual_capture: ${file}: ${info.error}` };
    captures.push({ path: file, bytes: read.buffer.length, sha256: sha256(read.buffer), width: info.width, height: info.height });
  }
  let ignored;
  try { ignored = ignoredPaths(root, screenshots); }
  catch (error) { return { captures: [], error: `visual_capture: ${error.message}` }; }
  const visible = screenshots.find(file => !ignored.has(file));
  if (visible) return { captures: [], error: `visual_capture: ${visible}: no está ignorada por Git` };
  return { captures };
}

/**
 * Archiva fuera del workspace las capturas ya validadas de un resultado (`result.visual.captures`), comprobando que el
 * contenido no cambió desde la validación. Devuelve las capturas con `artifact` o lanza visual_capture_changed.
 */
export async function archiveCaptures(root, captures, directory, prefix) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const archived = [];
  for (const [index, capture] of captures.entries()) {
    const read = await readCapture(root, capture.path);
    if (read.error || sha256(read.buffer) !== capture.sha256) throw new Error(`visual_capture_changed: ${capture.path} cambió tras validarse`);
    const artifact = path.join(directory, `${prefix}-${index}-${path.basename(capture.path)}`);
    await writeFile(artifact, read.buffer, { mode: 0o600 });
    archived.push({ ...capture, artifact });
  }
  return archived;
}

/** Antes del judge: las capturas que verá siguen siendo las archivadas (mismo sha256). */
export async function assertCapturesUnchanged(root, captures) {
  for (const capture of captures) {
    const read = await readCapture(root, capture.path);
    if (read.error || sha256(read.buffer) !== capture.sha256) throw new Error(`visual_capture_changed: ${capture.path} cambió antes del judge`);
  }
}

// Ruta en el workspace donde el judge ve la captura base de `file`: hermana con sufijo .baseline.png.
export const baselinePath = file => file.replace(/\.png$/i, '') + '.baseline.png';

/**
 * Pone al alcance del judge (dentro de su root) la captura base archivada, sin seguir enlaces y solo si la ruta destino
 * también está ignorada por Git. Devuelve la ruta relativa o null con el motivo.
 */
export async function materializeBaseline(root, capture) {
  const target = baselinePath(capture.path);
  if (!ignoredPaths(root, [target]).has(target)) return { path: null, reason: 'baseline_not_ignored' };
  const { absolute } = await boundedPath(root, target, { write: true });
  const buffer = await readFile(capture.artifact);
  if (sha256(buffer) !== capture.sha256) return { path: null, reason: 'baseline_artifact_changed' };
  await mkdir(path.dirname(absolute), { recursive: true });
  await boundedPath(root, target, { write: true });
  await rm(absolute, { force: true });
  await writeFile(absolute, buffer, { mode: 0o600, flag: 'wx' });
  return { path: target, sha256: capture.sha256, width: capture.width, height: capture.height };
}

/**
 * Capturas de una ronda para el judge: [{ check, path, sha256, width, height, baseline? }]. `results` son los
 * resultados verificados (con visual.captures archivadas) y `baselines` el mapa nombre de check -> capturas base.
 */
export async function judgeCaptures(root, checks, results, baselines = new Map()) {
  const visual = [], notes = [];
  for (const [index, item] of checks.entries()) {
    if (item.kind !== 'visual') continue;
    const captures = results[index]?.visual?.captures ?? [];
    await assertCapturesUnchanged(root, captures);
    const base = item.baseline ? baselines.get(item.name) ?? null : null;
    if (item.baseline && !base) notes.push({ check: item.name, reason: 'baseline_unavailable' });
    for (const capture of captures) {
      const entry = { check: item.name, path: capture.path, sha256: capture.sha256, width: capture.width, height: capture.height };
      const before = base?.find(candidate => candidate.path === capture.path);
      if (before) {
        const shown = await materializeBaseline(root, before);
        if (shown.path) entry.baseline = { path: shown.path, sha256: shown.sha256, width: shown.width, height: shown.height };
        else notes.push({ check: item.name, path: capture.path, reason: shown.reason });
      }
      visual.push(entry);
    }
  }
  return { visual, notes };
}
