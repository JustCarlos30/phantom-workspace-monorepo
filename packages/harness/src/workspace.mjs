import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { realpathSync, constants } from 'node:fs';
import { lstat, readFile, readdir, readlink, mkdir, open, realpath } from 'node:fs/promises';
import path from 'node:path';

export const hash = value => createHash('sha256').update(value).digest('hex');
const git = (cwd, args) => execFileSync('git', ['--no-optional-locks', ...args], { cwd, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });

export async function workspaceRoot(workspace) {
  return canonicalWorkspaceRoot(workspace);
}

function canonicalWorkspaceRoot(workspace) {
  const root = realpathSync(workspace);
  const top = git(root, ['rev-parse', '--show-toplevel']).trim();
  if (realpathSync(top) !== root) throw new Error('El workspace debe ser la raíz exacta de un repositorio o worktree Git');
  return root;
}

// Igual identidad de proyecto que Knowledge: worktrees del mismo repositorio
// comparten ámbito; repositorios distintos con el mismo basename no colisionan.
export function projectIdentity(workspace) {
  const root = canonicalWorkspaceRoot(workspace);
  const commonDir = realpathSync(path.resolve(root, git(root, ['rev-parse', '--git-common-dir']).trim()));
  return { root, id: hash(commonDir), commonDir };
}

export async function boundedPath(root, value, { write = false } = {}) {
  if (typeof value !== 'string' || value.includes('\0')) throw new Error('Ruta inválida');
  if (write && value.split(path.sep).includes('..')) throw new Error('Ruta fuera del ámbito permitido: traversal');
  const absolute = path.resolve(root, value);
  const relative = path.relative(root, absolute);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) || relative.split(path.sep).some(p => ['.git', '.phantom'].includes(p))) throw new Error('Ruta fuera del ámbito permitido');
  let current = root;
  const components = relative.split(path.sep).filter(Boolean);
  for (const [index, component] of components.entries()) {
    current = path.join(current, component);
    let stat;
    try { stat = await lstat(current); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    if (stat.isSymbolicLink()) throw new Error('El primer prototipo requiere rutas sin enlaces simbólicos');
    if (index < components.length - 1 && !stat.isDirectory()) throw new Error('El directorio padre no es un directorio');
    if (write && stat.isFile() && stat.nlink > 1) throw new Error('No se permite escribir archivos con hardlinks');
  }
  return { absolute, relative };
}

export async function bootstrapParents(root, file, spec) {
  const { relative } = await boundedPath(root, file, { write: true });
  if (spec.lane !== 'direct' || !spec.scope.includes(relative)) throw new Error(`Edición fuera del alcance: ${relative}`);
  if (relative.split('/').some(part => ['AGENTS.md', 'phantom.policy.json', 'phantom.models.json'].includes(part)) ||
    (spec.checks ?? []).some(check => (check.protect ?? []).some(protectedFile => relative === protectedFile || relative.startsWith(`${protectedFile}/`) || protectedFile.startsWith(`${relative}/`)))) throw new Error('Ruta protegida');
  const parents = relative.split('/').slice(0, -1);
  if (!parents.length) return [];
  const handles = [], created = [];
  try {
    let directory = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    handles.push(directory);
    let current = root;
    for (const component of parents) {
      const next = path.join(current, component);
      const anchored = process.platform === 'linux' ? `/proc/self/fd/${directory.fd}` : current;
      if (await realpath(anchored) !== current) throw new Error('El padre cambió durante el bootstrap');
      const target = `${anchored}/${component}`;
      try {
        const kind = await lstat(target);
        if (kind.isSymbolicLink() || !kind.isDirectory()) throw new Error('El padre debe ser un directorio sin enlaces simbólicos');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        if (process.platform !== 'linux') throw new Error('Bootstrap seguro requiere Linux con /proc/self/fd');
        try { await mkdir(target); created.push(path.relative(root, next)); }
        catch (failure) { if (failure.code !== 'EEXIST') throw failure; }
      }
      const child = await open(target, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      handles.push(child);
      const expected = await child.stat(), observed = await lstat(next);
      if (observed.isSymbolicLink() || expected.dev !== observed.dev || expected.ino !== observed.ino || await realpath(anchored) !== current) throw new Error('El padre cambió durante el bootstrap');
      directory = child; current = next;
    }
    await boundedPath(root, relative, { write: true });
    return created;
  } finally { await Promise.all(handles.map(handle => handle.close())); }
}

export async function snapshot(root) {
  const files = [...new Set(git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean))].sort();
  const entries = {};
  for (const file of files) {
    const absolute = path.join(root, file);
    let stat;
    try { stat = await lstat(absolute); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    if (stat.isSymbolicLink()) { entries[file] = linkEntry(await readlink(absolute)); continue; }
    if (!stat.isFile()) throw new Error(`Snapshot no soporta submódulos ni directorios: ${file}`);
    entries[file] = { hash: hash(await readFile(absolute)), mode: stat.mode & 0o777 };
  }
  const head = spawnSync('git', ['rev-parse', '--verify', '--quiet', 'HEAD'], { cwd: root, encoding: 'utf8' });
  if (head.error || ![0, 1].includes(head.status)) throw head.error ?? new Error(head.stderr || 'No se pudo identificar HEAD');
  const revision = head.status === 0 ? head.stdout.trim() : null;
  const status = git(root, ['status', '--porcelain=v1', '-z']);
  // Incluye índice, archivos sin commit y modos: HEAD solo no identifica el workspace.
  const index = git(root, ['ls-files', '--stage', '-z']);
  const content = { entries, revision, index };
  return { ...content, hash: hash(JSON.stringify(content)), status };
}

// Un enlace simbólico se registra por su destino, sin seguirlo. Phantom nunca
// lee ni escribe a través de él: crear, cambiar o borrar uno queda fuera del mandato.
export const linkEntry = target => ({ hash: hash(`symlink\0${target}`), link: target });
export const entryOf = value => value.link !== undefined ? { hash: value.hash, link: value.link } : { hash: value.hash, mode: value.mode };

export function linkChanges(before, after, files) {
  return files.filter(file => before.entries[file]?.link !== undefined || after.entries[file]?.link !== undefined);
}

export function assertNoLinkChanges(before, after, files, label = 'Cambio fuera del mandato') {
  const links = linkChanges(before, after, files);
  if (links.length) throw new Error(`${label}: enlace simbólico ${links.join(', ')}`);
}

export function changes(before, after) {
  return [...new Set([...Object.keys(before.entries), ...Object.keys(after.entries)])].filter(file => JSON.stringify(before.entries[file]) !== JSON.stringify(after.entries[file])).sort();
}

export function diff(root) { return { unstaged: git(root, ['diff', '--no-ext-diff', '--binary']), staged: git(root, ['diff', '--cached', '--no-ext-diff', '--binary']) }; }

export const SCOPE_PRELOAD = { fileBytes: 16000, totalBytes: 40000 };

export async function context(root, spec) {
  const names = new Set(['AGENTS.md', 'package.json']);
  for (const file of spec.scope) {
    let dir = path.dirname(file);
    while (dir !== '.') { names.add(`${dir}/AGENTS.md`); dir = path.dirname(dir); }
  }
  const sources = [];
  for (const file of names) {
    const { absolute } = await boundedPath(root, file);
    let text;
    try { text = await readFile(absolute, 'utf8'); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    sources.push({ path: file, hash: hash(text), kind: file.endsWith('AGENTS.md') ? 'explicit_instructions' : 'observed_manifest', text });
  }
  if (sources.reduce((n, s) => n + Buffer.byteLength(s.text), 0) > 48000) throw new Error('Las instrucciones exceden el contexto inicial de 48 KB; hay que seleccionar el alcance');
  const entries = (await readdir(root)).filter(n => n !== '.git').slice(0, 100);
  const scopeSkipped = [];
  const delivered = new Set(sources.map(s => path.normalize(s.path)));
  let total = 0, full = false;
  for (const file of spec.scope) {
    try {
      const { absolute, relative } = await boundedPath(root, file);
      if (delivered.has(relative)) continue;
      const info = await lstat(absolute);
      if (!info.isFile()) continue;
      delivered.add(relative);
      if (info.size > SCOPE_PRELOAD.fileBytes) { scopeSkipped.push({ path: file, bytes: info.size, reason: 'too_large' }); continue; }
      if (full || total + info.size > SCOPE_PRELOAD.totalBytes) { full = true; scopeSkipped.push({ path: file, bytes: info.size, reason: 'budget' }); continue; }
      const buffer = await readFile(absolute);
      if (buffer.includes(0)) { scopeSkipped.push({ path: file, bytes: buffer.length, reason: 'binary' }); continue; }
      if (total + buffer.length > SCOPE_PRELOAD.totalBytes) { full = true; scopeSkipped.push({ path: file, bytes: buffer.length, reason: 'budget' }); continue; }
      total += buffer.length;
      const text = buffer.toString('utf8');
      sources.push({ path: file, hash: hash(text), kind: 'scope_file', text });
    } catch { /* la precarga nunca hace fallar el arranque */ }
  }
  return scopeSkipped.length ? { sources, entries, scopeSkipped } : { sources, entries };
}
