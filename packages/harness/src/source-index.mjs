import { execFileSync } from 'node:child_process';
import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { hash, boundedPath } from './workspace.mjs';

export const indexLimits = { maxFiles: 4000, maxFileBytes: 262144, maxTotalBytes: 33554432 };
const chunkVersion = 1;

export function installIndex(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS source_files(
    workspace_id TEXT NOT NULL REFERENCES knowledge_workspaces(id), path TEXT NOT NULL,
    hash TEXT, bytes INTEGER NOT NULL, status TEXT NOT NULL, reason TEXT,
    PRIMARY KEY(workspace_id,path));
    CREATE TABLE IF NOT EXISTS source_chunks(
      id INTEGER PRIMARY KEY AUTOINCREMENT, citation TEXT UNIQUE NOT NULL,
      workspace_id TEXT NOT NULL, path TEXT NOT NULL, ordinal INTEGER NOT NULL,
      source_hash TEXT NOT NULL, start_char INTEGER NOT NULL, end_char INTEGER NOT NULL,
      start_line INTEGER NOT NULL, end_line INTEGER NOT NULL, body TEXT NOT NULL,
      UNIQUE(workspace_id,path,ordinal),
      FOREIGN KEY(workspace_id,path) REFERENCES source_files(workspace_id,path) ON DELETE CASCADE);
    CREATE VIRTUAL TABLE IF NOT EXISTS source_fts USING fts5(body,path,content='source_chunks',content_rowid='id',tokenize='unicode61 remove_diacritics 2');
    CREATE TRIGGER IF NOT EXISTS source_ai AFTER INSERT ON source_chunks BEGIN
      INSERT INTO source_fts(rowid,body,path) VALUES(new.id,new.body,new.path); END;
    CREATE TRIGGER IF NOT EXISTS source_ad AFTER DELETE ON source_chunks BEGIN
      INSERT INTO source_fts(source_fts,rowid,body,path) VALUES('delete',old.id,old.body,old.path); END;
    CREATE TRIGGER IF NOT EXISTS source_au AFTER UPDATE ON source_chunks BEGIN
      INSERT INTO source_fts(source_fts,rowid,body,path) VALUES('delete',old.id,old.body,old.path);
      INSERT INTO source_fts(rowid,body,path) VALUES(new.id,new.body,new.path); END;`);
}

export function ftsQuery(value) {
  const words = [...new Set((value.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []))].slice(0, 16);
  return words.map(word => `"${word}"`).join(' OR ');
}

export function chunks(text) {
  const out = []; let start = 0, line = 1;
  while (start < text.length) {
    let end = Math.min(start + 1600, text.length);
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    const newline = text.lastIndexOf('\n', end - 1);
    if (end < text.length && newline > start + 800) end = newline + 1;
    else if (end < text.length) {
      let boundary = end;
      while (boundary > start && /[\p{L}\p{N}_]/u.test(text[boundary - 1]) && /[\p{L}\p{N}_]/u.test(text[boundary])) boundary--;
      if (boundary > start) end = boundary;
    }
    const body = text.slice(start, end), newlines = (body.match(/\n/g) ?? []).length;
    out.push({ ordinal: out.length, start, end, startLine: line, endLine: line + newlines - (body.endsWith('\n') ? 1 : 0), body });
    start = end; line += newlines;
  }
  return out;
}

function exclusion(file) {
  const parts = file.split('/'), name = parts.at(-1);
  if (parts.some(p => ['.git', '.phantom', 'node_modules'].includes(p))) return 'internal_or_dependencies';
  if (/^\.env(?:\.|$)/.test(name) && !/\.(example|sample|template)$/.test(name)) return 'environment_file';
  if (/\.(pem|key|p12|pfx)$/i.test(name)) return 'key_material';
  return null;
}

export async function readIndexedText(root, file, maxBytes = indexLimits.maxFileBytes) {
  const { absolute } = await boundedPath(root, file);
  const handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
  let bytes;
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error('not_regular_file');
    if (stat.size > maxBytes) throw new Error('file_too_large');
    const buffer = Buffer.alloc(maxBytes + 1); let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, null);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset > maxBytes) throw new Error('file_too_large');
    bytes = buffer.subarray(0, offset);
  } finally { await handle.close(); }
  if (bytes.includes(0)) throw new Error('binary');
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw new Error('invalid_utf8'); }
  return { text, hash: hash(bytes), bytes: bytes.length };
}

export async function refreshIndex(knowledge, workspace, limits = indexLimits, { force = false, signal } = {}) {
  signal?.throwIfAborted();
  const started = performance.now();
  const previous = knowledge.workspaceRow(workspace.id);
  const files = [...new Set(execFileSync('git', ['--no-optional-locks', 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    cwd: workspace.root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 10000,
  }).split('\0').filter(Boolean))].sort();
  const records = []; let totalBytes = 0, budgetExceeded = false;
  for (const file of files) {
    signal?.throwIfAborted();
    if (records.length >= limits.maxFiles || totalBytes >= limits.maxTotalBytes) { budgetExceeded = true; break; }
    const excluded = exclusion(file);
    if (excluded) { records.push({ path: file, bytes: 0, status: 'excluded', reason: excluded }); continue; }
    try {
      const source = await readIndexedText(workspace.root, file, limits.maxFileBytes);
      if (totalBytes + source.bytes > limits.maxTotalBytes) { budgetExceeded = true; break; }
      totalBytes += source.bytes; records.push({ path: file, status: 'indexed', ...source });
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      const intentional = ['binary', 'invalid_utf8', 'file_too_large', 'not_regular_file'].includes(error.message);
      records.push({ path: file, bytes: 0, status: intentional ? 'excluded' : 'error', reason: error.message });
    }
  }
  const receipt = { status: 'ready', generation: previous.generation + 1, chunkVersion,
    indexed: records.filter(r => r.status === 'indexed').length,
    excluded: records.filter(r => r.status === 'excluded').length,
    failed: records.filter(r => r.status === 'error').length, inventoryFiles: files.length,
    bytesRead: totalBytes, budgetExceeded, changedFiles: 0, reusedFiles: 0, removedFiles: 0,
    checkedAt: new Date().toISOString(), limits, errors: records.filter(r => r.status === 'error').map(r => ({ path: r.path, reason: r.reason })),
    excludedExamples: records.filter(r => r.status === 'excluded').slice(0, 20).map(r => ({ path: r.path, reason: r.reason })),
  };
  if (receipt.failed || budgetExceeded) receipt.status = 'partial';
  signal?.throwIfAborted();
  knowledge.transaction(() => {
    if (knowledge.workspaceRow(workspace.id).generation !== previous.generation) throw new Error('index_conflict: otro proceso actualizó el índice durante el scan');
    if (force) {
      knowledge.db.exec("INSERT INTO source_fts(source_fts) VALUES('rebuild'); INSERT INTO memory_fts(memory_fts) VALUES('rebuild');");
    }
    const old = new Map(knowledge.db.prepare('SELECT * FROM source_files WHERE workspace_id=?').all(workspace.id).map(r => [r.path, r]));
    const remove = knowledge.db.prepare('DELETE FROM source_files WHERE workspace_id=? AND path=?');
    const insertFile = knowledge.db.prepare('INSERT INTO source_files VALUES (?,?,?,?,?,?)');
    const insertChunk = knowledge.db.prepare('INSERT INTO source_chunks(citation,workspace_id,path,ordinal,source_hash,start_char,end_char,start_line,end_line,body) VALUES (?,?,?,?,?,?,?,?,?,?)');
    for (const source of records) {
      const prior = old.get(source.path); old.delete(source.path);
      if (!force && prior && prior.status === 'indexed' && source.status === 'indexed' && prior.hash === source.hash && previous.index?.chunkVersion === chunkVersion) { receipt.reusedFiles++; continue; }
      remove.run(workspace.id, source.path);
      insertFile.run(workspace.id, source.path, source.hash ?? null, source.bytes, source.status, source.reason ?? null);
      receipt.changedFiles++;
      if (source.status !== 'indexed') continue;
      for (const chunk of chunks(source.text)) {
        const citation = hash(JSON.stringify([workspace.id, source.path, source.hash, chunkVersion, chunk.ordinal]));
        insertChunk.run(citation, workspace.id, source.path, chunk.ordinal, source.hash, chunk.start, chunk.end, chunk.startLine, chunk.endLine, chunk.body);
      }
    }
    // Si el scan quedó parcial, las filas no observadas se retiran: no se conserva
    // cobertura vieja como si acabara de comprobarse.
    for (const file of old.keys()) { remove.run(workspace.id, file); receipt.removedFiles++; }
    receipt.durationMs = Math.round((performance.now() - started) * 100) / 100;
    knowledge.db.prepare('UPDATE knowledge_workspaces SET generation=?,index_state=? WHERE id=?').run(receipt.generation, JSON.stringify(receipt), workspace.id);
  });
  return receipt;
}

export async function searchIndex(knowledge, workspace, query, { limit = 6, within = '.' } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new Error('limit debe estar entre 1 y 20');
  if (typeof query !== 'string' || query.length > 2000) throw new Error('Consulta demasiado larga');
  const area = (await boundedPath(workspace.root, within)).relative;
  const expression = ftsQuery(query), status = knowledge.workspaceRow(workspace.id).index;
  if (!expression) return { status, hits: [], stale: [], queryEmpty: true };
  const rows = knowledge.db.prepare(`SELECT c.*,bm25(source_fts,1.0,3.0) AS rank,
    snippet(source_fts,0,'','',' … ',48) AS preview
    FROM source_fts JOIN source_chunks c ON c.id=source_fts.rowid
    WHERE source_fts MATCH ? AND c.workspace_id=?
      AND (?='' OR c.path=? OR substr(c.path,1,length(?)+1)=? || '/')
    ORDER BY rank LIMIT 200`).all(expression, workspace.id, area, area, area, area);
  const hits = [], stale = [], checked = new Map();
  for (const row of rows) {
    if (area && row.path !== area && !row.path.startsWith(`${area}/`)) continue;
    if (!checked.has(row.path)) {
      try { checked.set(row.path, await readIndexedText(workspace.root, row.path)); }
      catch (error) { checked.set(row.path, { error: error.message }); }
    }
    const current = checked.get(row.path);
    if (current.hash !== row.source_hash) { if (!stale.some(s => s.path === row.path)) stale.push({ path: row.path, reason: current.error ?? 'hash_changed' }); continue; }
    hits.push({ citation: row.citation, path: row.path, hash: row.source_hash, startLine: row.start_line, endLine: row.end_line, preview: row.preview, why: 'lexical_fts5_bm25', rank: row.rank });
    if (hits.length === limit) break;
  }
  return { status: stale.length ? { ...status, status: 'stale' } : status, hits, stale };
}

export async function readCitation(knowledge, workspace, citation) {
  const row = knowledge.db.prepare('SELECT * FROM source_chunks WHERE workspace_id=? AND citation=?').get(workspace.id, citation);
  if (!row) return { status: 'not_found', citation, hint: 'Busca de nuevo; la cita puede haber sido reemplazada.' };
  let current;
  try { current = await readIndexedText(workspace.root, row.path); }
  catch (error) { return { status: 'unavailable', citation, path: row.path, reason: error.message }; }
  if (current.hash !== row.source_hash) return { status: 'stale', citation, path: row.path, expectedHash: row.source_hash, currentHash: current.hash };
  return { status: 'current', citation, path: row.path, hash: row.source_hash, startLine: row.start_line, endLine: row.end_line, body: current.text.slice(row.start_char, row.end_char) };
}

export function invalidateIndex(knowledge, workspace, files) {
  knowledge.transaction(() => {
    const row = knowledge.workspaceRow(workspace.id);
    for (const file of files) knowledge.db.prepare('DELETE FROM source_files WHERE workspace_id=? AND path=?').run(workspace.id, file);
    const state = { ...row.index, status: 'dirty', dirtyPaths: files, generation: row.generation + 1 };
    knowledge.db.prepare('UPDATE knowledge_workspaces SET generation=?,index_state=? WHERE id=?').run(state.generation, JSON.stringify(state), workspace.id);
  });
}
