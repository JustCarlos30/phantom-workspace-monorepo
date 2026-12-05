import { execFileSync } from 'node:child_process';
import { open } from 'node:fs/promises';
import { constants, existsSync } from 'node:fs';
import path from 'node:path';
import { hash, boundedPath } from './workspace.mjs';

export const indexLimits = { maxFiles: 4000, maxFileBytes: 262144, maxTotalBytes: 33554432 };
const chunkVersion = 1;
// Formato del recibo: 2 = fragmentos por contenido. Un harness anterior ve otro formato y reindexa en su esquema
// (source_chunks) en lugar de reutilizar inventarios que para él no tienen cuerpos; lo suyo se migra aquí después.
const indexFormat = 2;

// Índice por contenido (dedup): cada worktree guarda solo su inventario (source_files: ruta → hash) y los
// fragmentos viven una vez por hash en source_blob_chunks. Antes cada worktree copiaba cuerpos y FTS: un
// proyecto con 791 worktrees ocupaba 920 MB. source_chunks/source_fts se conservan vacíos para que harness
// anteriores (esquema 2) sigan abriendo el archivo; lo que escriban ahí se migra al abrir.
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
      INSERT INTO source_fts(rowid,body,path) VALUES(new.id,new.body,new.path); END;
    CREATE INDEX IF NOT EXISTS source_files_hash ON source_files(hash);
    CREATE TABLE IF NOT EXISTS source_blob_chunks(
      id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, chunk_version INTEGER NOT NULL, ordinal INTEGER NOT NULL,
      start_char INTEGER NOT NULL, end_char INTEGER NOT NULL, start_line INTEGER NOT NULL, end_line INTEGER NOT NULL,
      path TEXT NOT NULL, body TEXT NOT NULL, UNIQUE(hash,chunk_version,ordinal));
    CREATE VIRTUAL TABLE IF NOT EXISTS source_blob_fts USING fts5(body,path,content='source_blob_chunks',content_rowid='id',tokenize='unicode61 remove_diacritics 2');
    CREATE TRIGGER IF NOT EXISTS source_blob_ai AFTER INSERT ON source_blob_chunks BEGIN
      INSERT INTO source_blob_fts(rowid,body,path) VALUES(new.id,new.body,new.path); END;
    CREATE TRIGGER IF NOT EXISTS source_blob_ad AFTER DELETE ON source_blob_chunks BEGIN
      INSERT INTO source_blob_fts(source_blob_fts,rowid,body,path) VALUES('delete',old.id,old.body,old.path); END;
    CREATE TABLE IF NOT EXISTS source_citations(citation TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, path TEXT NOT NULL,
      hash TEXT NOT NULL, ordinal INTEGER NOT NULL, at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS source_citations_workspace ON source_citations(workspace_id);
    CREATE TABLE IF NOT EXISTS knowledge_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  migrateLegacyChunks(db);
}

// Cuerpos escritos por el esquema anterior (o por un harness anterior que comparte el archivo): se copian una
// vez por hash y se vacían source_chunks/source_fts. Sus filas de source_files siguen valiendo tal cual.
function migrateLegacyChunks(db) {
  if (!db.prepare('SELECT 1 FROM source_chunks LIMIT 1').get()) return 0;
  const moved = db.prepare(`INSERT OR IGNORE INTO source_blob_chunks(hash,chunk_version,ordinal,start_char,end_char,start_line,end_line,path,body)
    SELECT source_hash,1,ordinal,start_char,end_char,start_line,end_line,path,body FROM source_chunks ORDER BY id`).run().changes;
  db.exec(`DROP TRIGGER IF EXISTS source_ad; DELETE FROM source_chunks; INSERT INTO source_fts(source_fts) VALUES('delete-all');
    CREATE TRIGGER IF NOT EXISTS source_ad AFTER DELETE ON source_chunks BEGIN
      INSERT INTO source_fts(source_fts,rowid,body,path) VALUES('delete',old.id,old.body,old.path); END;`);
  return moved;
}

// Borra los fragmentos cuyo hash ya no aparece en ningún inventario.
function dropUnreferenced(db, hashes) {
  const referenced = db.prepare('SELECT 1 FROM source_files WHERE hash=? LIMIT 1'), drop = db.prepare('DELETE FROM source_blob_chunks WHERE hash=?');
  let removed = 0;
  for (const value of hashes) if (value && !referenced.get(value)) removed += drop.run(value).changes;
  return removed;
}

const citationOf = (workspaceId, file, sourceHash, ordinal) => hash(JSON.stringify([workspaceId, file, sourceHash, chunkVersion, ordinal]));

// Limpieza: inventarios de worktrees que ya no existen, fragmentos sin referencia y citas viejas.
// No borra knowledge_workspaces (las memorias cuelgan de ellos); solo marca su índice como no indexado.
export function collectIndexGarbage(knowledge, { dryRun = false, citationsOlderThanMs = 30 * 86_400_000, exists = root => existsSync(root), vacuum = false } = {}) {
  const db = knowledge.db, before = { files: db.prepare('SELECT count(*) n FROM source_files').get().n, chunks: db.prepare('SELECT count(*) n FROM source_blob_chunks').get().n };
  const missing = db.prepare('SELECT id, root FROM knowledge_workspaces').all().filter(row => !exists(row.root));
  const missingIds = new Set(missing.map(row => row.id));
  const missingFiles = missing.reduce((sum, row) => sum + db.prepare('SELECT count(*) n FROM source_files WHERE workspace_id=?').get(row.id).n, 0);
  const cutoff = new Date(Date.now() - citationsOlderThanMs).toISOString();
  const report = { dryRun, missingWorkspaces: missing.length, removedFiles: missingFiles, removedChunks: 0, removedCitations: 0, before };
  if (dryRun) {
    // Fragmentos que quedarían sin referencia si se quitan los inventarios ausentes.
    report.removedChunks = db.prepare(`SELECT count(*) n FROM source_blob_chunks b WHERE NOT EXISTS (SELECT 1 FROM source_files f WHERE f.hash=b.hash AND f.workspace_id NOT IN (${[...missingIds].map(() => '?').join(',') || "''"}))`).get(...missingIds).n;
    report.removedCitations = db.prepare('SELECT count(*) n FROM source_citations WHERE at<? OR workspace_id IN (SELECT value FROM json_each(?))').get(cutoff, JSON.stringify([...missingIds])).n;
    return report;
  }
  knowledge.transaction(() => {
    const reset = db.prepare('UPDATE knowledge_workspaces SET index_state=? WHERE id=?');
    for (const row of missing) {
      db.prepare('DELETE FROM source_files WHERE workspace_id=?').run(row.id);
      reset.run(JSON.stringify({ status: 'not_indexed', generation: knowledge.workspaceRow(row.id).generation, reason: 'workspace_missing' }), row.id);
    }
    report.removedChunks = db.prepare('DELETE FROM source_blob_chunks WHERE hash NOT IN (SELECT hash FROM source_files WHERE hash IS NOT NULL)').run().changes;
    report.removedCitations = db.prepare('DELETE FROM source_citations WHERE at<? OR workspace_id IN (SELECT value FROM json_each(?))').run(cutoff, JSON.stringify([...missingIds])).changes;
    db.prepare("INSERT INTO knowledge_meta(key,value) VALUES('gc.at',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(new Date().toISOString());
  });
  if (vacuum) db.exec('VACUUM');
  report.after = { files: db.prepare('SELECT count(*) n FROM source_files').get().n, chunks: db.prepare('SELECT count(*) n FROM source_blob_chunks').get().n };
  return report;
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
  const receipt = { status: 'ready', generation: previous.generation + 1, chunkVersion: indexFormat,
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
      knowledge.db.exec("INSERT INTO source_blob_fts(source_blob_fts) VALUES('rebuild'); INSERT INTO memory_fts(memory_fts) VALUES('rebuild');");
    }
    migrateLegacyChunks(knowledge.db); // lo que un harness anterior escribió mientras este proceso seguía vivo
    const old = new Map(knowledge.db.prepare('SELECT * FROM source_files WHERE workspace_id=?').all(workspace.id).map(r => [r.path, r]));
    const remove = knowledge.db.prepare('DELETE FROM source_files WHERE workspace_id=? AND path=?');
    const insertFile = knowledge.db.prepare('INSERT INTO source_files VALUES (?,?,?,?,?,?)');
    const known = knowledge.db.prepare('SELECT 1 FROM source_blob_chunks WHERE hash=? AND chunk_version=? LIMIT 1');
    const insertChunk = knowledge.db.prepare('INSERT OR IGNORE INTO source_blob_chunks(hash,chunk_version,ordinal,start_char,end_char,start_line,end_line,path,body) VALUES (?,?,?,?,?,?,?,?,?)');
    const released = new Set();
    for (const source of records) {
      const prior = old.get(source.path); old.delete(source.path);
      const blobReady = source.status === 'indexed' && known.get(source.hash, chunkVersion);
      if (!force && prior && prior.status === 'indexed' && source.status === 'indexed' && prior.hash === source.hash && previous.index?.chunkVersion === indexFormat && blobReady) { receipt.reusedFiles++; continue; }
      if (prior?.hash && prior.hash !== source.hash) released.add(prior.hash);
      remove.run(workspace.id, source.path);
      insertFile.run(workspace.id, source.path, source.hash ?? null, source.bytes, source.status, source.reason ?? null);
      receipt.changedFiles++;
      if (source.status !== 'indexed') continue;
      // El mismo contenido en otro worktree (o en otra ruta) ya está fragmentado: solo se apunta a él.
      if (blobReady && !force) { receipt.sharedFiles = (receipt.sharedFiles ?? 0) + 1; continue; }
      for (const chunk of chunks(source.text)) insertChunk.run(source.hash, chunkVersion, chunk.ordinal, chunk.start, chunk.end, chunk.startLine, chunk.endLine, source.path, chunk.body);
    }
    // Si el scan quedó parcial, las filas no observadas se retiran: no se conserva
    // cobertura vieja como si acabara de comprobarse.
    for (const [file, row] of old) { remove.run(workspace.id, file); receipt.removedFiles++; if (row.hash) released.add(row.hash); }
    dropUnreferenced(knowledge.db, released);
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
  const rows = knowledge.db.prepare(`SELECT f.path AS path, b.hash AS source_hash, b.ordinal, b.start_line, b.end_line,
    bm25(source_blob_fts,1.0,3.0) AS rank, snippet(source_blob_fts,0,'','',' … ',48) AS preview
    FROM source_blob_fts JOIN source_blob_chunks b ON b.id=source_blob_fts.rowid
    JOIN source_files f ON f.hash=b.hash AND f.workspace_id=? AND f.status='indexed'
    WHERE source_blob_fts MATCH ? AND b.chunk_version=?
      AND (?='' OR f.path=? OR substr(f.path,1,length(?)+1)=? || '/')
    ORDER BY rank LIMIT 200`).all(workspace.id, expression, chunkVersion, area, area, area, area);
  const remember = knowledge.db.prepare('INSERT INTO source_citations(citation,workspace_id,path,hash,ordinal,at) VALUES (?,?,?,?,?,?) ON CONFLICT(citation) DO UPDATE SET at=excluded.at');
  const hits = [], stale = [], checked = new Map();
  for (const row of rows) {
    if (area && row.path !== area && !row.path.startsWith(`${area}/`)) continue;
    if (!checked.has(row.path)) {
      try { checked.set(row.path, await readIndexedText(workspace.root, row.path)); }
      catch (error) { checked.set(row.path, { error: error.message }); }
    }
    const current = checked.get(row.path);
    if (current.hash !== row.source_hash) { if (!stale.some(s => s.path === row.path)) stale.push({ path: row.path, reason: current.error ?? 'hash_changed' }); continue; }
    // Solo se registran las citas entregadas: son las únicas que source podrá resolver.
    const citation = citationOf(workspace.id, row.path, row.source_hash, row.ordinal);
    remember.run(citation, workspace.id, row.path, row.source_hash, row.ordinal, new Date().toISOString());
    hits.push({ citation, path: row.path, hash: row.source_hash, startLine: row.start_line, endLine: row.end_line, preview: row.preview, why: 'lexical_fts5_bm25', rank: row.rank });
    if (hits.length === limit) break;
  }
  return { status: stale.length ? { ...status, status: 'stale' } : status, hits, stale };
}

export async function readCitation(knowledge, workspace, citation) {
  const row = knowledge.db.prepare(`SELECT c.path, c.hash AS source_hash, b.start_char, b.end_char, b.start_line, b.end_line
    FROM source_citations c JOIN source_files f ON f.workspace_id=c.workspace_id AND f.path=c.path AND f.hash=c.hash AND f.status='indexed'
    JOIN source_blob_chunks b ON b.hash=c.hash AND b.chunk_version=? AND b.ordinal=c.ordinal
    WHERE c.workspace_id=? AND c.citation=?`).get(chunkVersion, workspace.id, typeof citation === 'string' ? citation : '');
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
    const released = new Set();
    for (const file of files) {
      const prior = knowledge.db.prepare('SELECT hash FROM source_files WHERE workspace_id=? AND path=?').get(workspace.id, file);
      knowledge.db.prepare('DELETE FROM source_files WHERE workspace_id=? AND path=?').run(workspace.id, file);
      if (prior?.hash) released.add(prior.hash);
    }
    dropUnreferenced(knowledge.db, released);
    const state = { ...row.index, status: 'dirty', dirtyPaths: files, generation: row.generation + 1 };
    knowledge.db.prepare('UPDATE knowledge_workspaces SET generation=?,index_state=? WHERE id=?').run(state.generation, JSON.stringify(state), workspace.id);
  });
}
