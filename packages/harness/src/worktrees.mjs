import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile, chmod, rename, unlink, lstat, readlink, symlink, realpath, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { relativeFile } from './contract.mjs';
import { boundedPath, hash, snapshot, linkEntry, entryOf } from './workspace.mjs';
import { trackedCommand } from './managed-process.mjs';

const git = (root, args, input, tracker, signal) => {
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE']) delete env[key];
  const argv = ['--no-optional-locks', '-c', 'core.hooksPath=/dev/null', ...args];
  if (tracker) return trackedCommand(tracker, { command: 'git', args: argv, cwd: root, input, env, signal });
  return execFileSync('git', argv, {
    cwd: root, input, env, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 20 * 1024 * 1024, timeout: 30000,
  });
};

export async function assertSnapshot(root, expected) {
  const current = await snapshot(root);
  if (current.hash !== expected.hash) throw new Error(`workspace_changed: la base o entrega cambió: ${root}`);
  return current;
}

export function afterFiles(base, files) {
  const entries = { ...base.entries };
  for (const [file, value] of Object.entries(files)) {
    if (value === null) delete entries[file];
    else entries[file] = entryOf(value);
  }
  const content = { entries: Object.fromEntries(Object.entries(entries).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)), revision: base.revision, index: base.index };
  return { ...content, hash: hash(JSON.stringify(content)) };
}

export async function captureFiles(root, state, files = Object.keys(state.entries), signal) {
  const packet = {};
  for (const file of files) {
    signal?.throwIfAborted(); relativeFile(file);
    const entry = state.entries[file];
    if (!entry) { packet[file] = null; continue; }
    if (entry.link !== undefined) {
      // El enlace se copia como enlace: se valida su carpeta y se lee el destino sin seguirlo.
      await boundedPath(root, path.dirname(file));
      const target = await readlink(path.join(root, file));
      if (linkEntry(target).hash !== entry.hash) throw new Error(`delivery_changed: enlace distinto durante la captura: ${file}`);
      packet[file] = { ...entry };
      continue;
    }
    const { absolute } = await boundedPath(root, file);
    const bytes = await readFile(absolute);
    if (hash(bytes) !== entry.hash) throw new Error(`delivery_changed: bytes distintos durante la captura: ${file}`);
    packet[file] = { ...entry, content: bytes.toString('base64') };
  }
  await assertSnapshot(root, state);
  return packet;
}

async function writeEntry(root, file, value) {
  relativeFile(file);
  const { absolute } = await boundedPath(root, file, { write: true });
  if (value === null) { await unlink(absolute); return; }
  if (value.link !== undefined) {
    if (typeof value.link !== 'string' || !value.link || value.link.includes('\0') || linkEntry(value.link).hash !== value.hash) throw new Error(`delivery_integrity: enlace corrupto: ${file}`);
    await mkdir(path.dirname(absolute), { recursive: true });
    const temp = path.join(path.dirname(absolute), `.phantom-publish-${randomUUID()}`);
    try {
      await symlink(value.link, temp);
      await boundedPath(root, file, { write: true });
      await rename(temp, absolute);
    } finally { await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
    return;
  }
  const bytes = Buffer.from(value.content, 'base64');
  if (hash(bytes) !== value.hash) throw new Error(`delivery_integrity: contenido corrupto: ${file}`);
  await mkdir(path.dirname(absolute), { recursive: true });
  const temp = path.join(path.dirname(absolute), `.phantom-publish-${randomUUID()}`);
  try {
    await writeFile(temp, bytes, { flag: 'wx', mode: 0o600 }); await chmod(temp, value.mode);
    await boundedPath(root, file, { write: true });
    await rename(temp, absolute);
  } finally { await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
}

export async function applyFiles(root, files, { expected, signal, beforeWrite = async () => {}, afterWrite = async () => {} } = {}) {
  let current = expected;
  for (const [file, value] of Object.entries(files)) {
    signal?.throwIfAborted();
    if (current) await assertSnapshot(root, current);
    await beforeWrite(file, value);
    signal?.throwIfAborted();
    await writeEntry(root, file, value);
    if (current) { current = afterFiles(current, { [file]: value }); await assertSnapshot(root, current); }
    await afterWrite(file, value);
  }
  return current ?? snapshot(root);
}

async function linkDependencies(root, target) {
  const destination = path.join(target, 'node_modules');
  try { await lstat(destination); return; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  let source;
  try {
    source = await realpath(path.join(root, 'node_modules'));
    if (!(await stat(source)).isDirectory()) return;
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) return;
    throw error;
  }
  // Dependencias compartidas de solo lectura por convención; Git las ignora.
  await symlink(source, destination, 'dir');
}

// Sin commits, checkout de filtros, ramas nuevas ni cambios al índice del usuario.
// El índice privado y los bytes reproducen también cambios staged/unstaged y nuevos.
export async function createWorktree(root, target, base, files, signal, tracker) {
  signal?.throwIfAborted();
  if (!base.revision) throw new Error('La coordinación requiere un repositorio con un commit inicial');
  if (base.index.split('\0').filter(Boolean).some(line => !/^\d+ [a-f0-9]+ 0\t/.test(line))) throw new Error('Resuelve los conflictos del índice antes de coordinar');
  try { await lstat(target); throw new Error('El worktree de destino ya existe'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  await git(root, ['worktree', 'add', '--detach', '--no-checkout', target, base.revision], undefined, tracker, signal);
  signal?.throwIfAborted();
  await git(target, ['read-tree', '--empty'], undefined, tracker, signal);
  await git(target, ['update-index', '-z', '--index-info'], base.index, tracker, signal);
  await applyFiles(target, files, { signal });
  await assertSnapshot(target, base);
  await linkDependencies(root, target);
  return target;
}

export async function removeWorktree(root, target, tracker) {
  try { await lstat(target); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
  await git(root, ['worktree', 'remove', '--force', target], undefined, tracker);
  await git(root, ['worktree', 'prune'], undefined, tracker);
}
