// Documentación que sabe cuándo quedó vieja (mismo principio que la evidencia de memoria). Un documento declara al
// inicio qué código describe:
//   ---
//   sources: [packages/harness/src/knowledge.mjs, packages/harness/src/toolkit-http.mjs]
//   ---
// y git dice qué commits tocaron ese código después de la última edición del documento, más los cambios sin commit.
// Solo lectura: no escribe nada; quien actualiza es un agente con la skill de documentación.
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const git = (root, args) => execFileSync('git', ['--no-optional-locks', '-C', root, ...args], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 15000 });

// Frontmatter mínimo: `sources: [a, b]` o una lista `- a` bajo `sources:`. Lo demás se ignora.
export function docSources(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!match) return null;
  const lines = match[1].split(/\r?\n/), at = lines.findIndex(line => /^sources\s*:/.test(line));
  if (at < 0) return null;
  const inline = /^sources\s*:\s*\[(.*)\]\s*$/.exec(lines[at]);
  const clean = value => value.trim().replace(/^['"]|['"]$/g, '');
  const list = inline ? inline[1].split(',').map(clean) : lines.slice(at + 1).map(line => /^\s*-\s+(.+)$/.exec(line)?.[1]).filter((v, i, all) => v !== undefined && all.slice(0, i).every(x => x !== undefined)).map(clean);
  const sources = list.filter(Boolean);
  for (const source of sources) if (path.isAbsolute(source) || source.split('/').includes('..')) throw new Error(`sources inválido en frontmatter: ${source}`);
  return sources;
}

export async function docsStatus(root, { within = '.' } = {}) {
  const files = git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', within === '.' ? '*.md' : `${within}/*.md`]).split('\0').filter(Boolean);
  const dirty = new Set(git(root, ['status', '--porcelain', '-z', '--untracked-files=all']).split('\0').filter(Boolean).map(line => line.slice(3)));
  const docs = [];
  for (const file of files.filter(f => !f.split('/').includes('node_modules')).sort()) {
    let sources;
    try { sources = docSources(await readFile(path.join(root, file), 'utf8')); } catch (error) { docs.push({ path: file, status: 'invalid', reason: error.message }); continue; }
    if (!sources?.length) continue;
    const present = git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', ...sources]).split('\0').filter(Boolean);
    const missing = sources.filter(source => !present.some(f => f === source || f.startsWith(`${source.replace(/\/$/, '')}/`)));
    const docCommit = git(root, ['log', '-1', '--format=%H', '--', file]).trim();
    const commits = docCommit ? git(root, ['log', '--format=%h%x09%cs%x09%s', `${docCommit}..HEAD`, '--', ...present.length ? sources : ['.nada']]).split('\n').filter(Boolean)
      .map(line => { const [hash, date, subject] = line.split('\t'); return { hash, date, subject }; }) : [];
    const uncommitted = [...dirty].filter(f => sources.some(s => f === s || f.startsWith(`${s.replace(/\/$/, '')}/`)));
    // Un documento editado sin commit cuenta como en actualización: lo que cambió antes ya lo está mirando alguien.
    const editing = dirty.has(file);
    const status = missing.length ? 'missing_sources' : !editing && (commits.length || uncommitted.length) ? 'stale' : 'current';
    docs.push({ path: file, status, sources, ...(missing.length ? { missing } : {}), ...(commits.length && !editing ? { commits: commits.slice(0, 10), commitCount: commits.length } : {}),
      ...(uncommitted.length && !editing ? { uncommitted } : {}), ...(editing ? { editing: true } : {}), lastUpdate: docCommit ? docCommit.slice(0, 7) : null });
  }
  const stale = docs.filter(d => d.status !== 'current');
  return { root, docs, total: docs.length, stale: stale.length,
    next: stale.length ? 'Actualiza cada documento con la skill de documentación (diagramas y texto según el diff de sus commits) y vuelve a consultar.' : 'Toda la documentación con sources está al día.' };
}
