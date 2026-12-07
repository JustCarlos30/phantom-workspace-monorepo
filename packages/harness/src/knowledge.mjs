import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { workspaceRoot, boundedPath, hash, context } from './workspace.mjs';
import { relativeFile } from './contract.mjs';
import { retryBusy } from './sqlite-busy.mjs';
import { refreshIndex, searchIndex, readCitation, invalidateIndex, readIndexedText, ftsQuery } from './source-index.mjs';
import { installKnowledge } from './knowledge-schema.mjs';

const now = () => new Date().toISOString();
const normative = kind => ['rule', 'decision'].includes(kind);
const inScope = (scope, paths) => scope === '.' || paths.some(p => p === '.' || p === scope || p.startsWith(`${scope}/`) || scope.startsWith(`${p}/`));
const nonempty = (value, name, limit) => { if (typeof value !== 'string' || !value.trim() || value.length > limit) throw new Error(`${name} inválido (máximo ${limit} caracteres)`); return value.trim(); };
const measure = packet => {
  packet.metrics.bytes = 0;
  for (;;) { const bytes = Buffer.byteLength(JSON.stringify(packet)); if (bytes === packet.metrics.bytes) return bytes; packet.metrics.bytes = bytes; }
};
const indexSummary = state => Object.fromEntries(['status', 'generation', 'chunkVersion', 'indexed', 'excluded', 'failed', 'inventoryFiles', 'bytesRead', 'budgetExceeded', 'checkedAt', 'durationMs'].filter(key => state[key] !== undefined).map(key => [key, state[key]]));
const visible = "((space='workspace' AND workspace_id=?) OR (space='project' AND project_id=?))";
const recordFrom = row => ({ space: row.space ?? 'workspace', ...JSON.parse(row.document) });

export class Knowledge {
  constructor(file, { lexicalObservations = false } = {}) {
    this.lexicalObservations = lexicalObservations;
    this.indexJobs = new Map();
    if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file);
    try { installKnowledge(this.db); } catch (error) { this.db.close(); throw error; }
  }
  close() { this.db.close(); }
  transaction(fn) {
    retryBusy(() => this.db.exec('BEGIN IMMEDIATE'));
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  async workspace(root) {
    root = await workspaceRoot(root);
    const id = hash(root);
    const common = await realpath(path.resolve(root, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim()));
    const projectId = hash(common);
    // Camino de lectura: si el workspace ya está registrado con este proyecto, no se toma el lock de escritura.
    // Antes cada get/list/recall abría BEGIN IMMEDIATE y una lectura podía fallar esperando a un agente que escribe.
    const known = this.db.prepare('SELECT w.project_id FROM knowledge_workspaces w JOIN knowledge_projects p ON p.id=w.project_id WHERE w.id=?').get(id);
    if (known?.project_id === projectId) return { id, root, projectId };
    this.transaction(() => {
      const existing = this.db.prepare('SELECT project_id FROM knowledge_workspaces WHERE id=?').get(id);
      if (existing?.project_id && existing.project_id !== projectId) throw new Error('workspace_reassigned: esta ruta pertenecía a otro repositorio; requiere migración explícita');
      this.db.prepare('INSERT OR IGNORE INTO knowledge_projects VALUES(?,?)').run(projectId, common);
      this.db.prepare('INSERT OR IGNORE INTO knowledge_workspaces(id,root,project_id,index_state) VALUES(?,?,?,?)').run(id, root, projectId, JSON.stringify({ status: 'not_indexed', generation: 0 }));
      this.db.prepare('UPDATE knowledge_workspaces SET project_id=? WHERE id=?').run(projectId, id);
    });
    return { id, root, projectId };
  }
  workspaceRow(id) {
    const row = this.db.prepare('SELECT * FROM knowledge_workspaces WHERE id=?').get(id);
    if (!row) throw new Error('Workspace de conocimiento desconocido');
    return { ...row, index: JSON.parse(row.index_state) };
  }
  async refreshWorkspace(workspace, limits, options) {
    const previous = this.indexJobs.get(workspace.id) ?? Promise.resolve();
    // Cada caller conserva su resultado/error. Un fallo previo solo libera la
    // cola; no cancela consultas independientes que llegaron después.
    const operation = previous.catch(() => {}).then(() => refreshIndex(this, workspace, limits, options));
    this.indexJobs.set(workspace.id, operation);
    try { return await operation; }
    finally { if (this.indexJobs.get(workspace.id) === operation) this.indexJobs.delete(workspace.id); }
  }
  async index(root, limits, options) { return this.refreshWorkspace(await this.workspace(root), limits, options); }
  async indexStatus(root) {
    const workspace = await this.workspace(root), row = this.workspaceRow(workspace.id);
    return { ...indexSummary(row.index), freshness: 'revalidate_on_query', workspace: workspace.id };
  }
  async search(root, query, options = {}) {
    const workspace = await this.workspace(root);
    if (options.refresh !== false) await this.refreshWorkspace(workspace, undefined, { signal: options.signal });
    return searchIndex(this, workspace, query, options);
  }
  async source(root, citation) { return readCitation(this, await this.workspace(root), citation); }
  async invalidate(root, files) {
    const workspace = await this.workspace(root), normalized = [];
    for (const file of files) normalized.push((await boundedPath(workspace.root, file)).relative);
    invalidateIndex(this, workspace, normalized);
  }
  async normalize(root, input, defaults = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Memoria inválida');
    for (const key of Object.keys(input)) if (!['key', 'kind', 'title', 'body', 'scope', 'space', 'evidence', 'expiresAt'].includes(key)) throw new Error(`Campo de memoria desconocido: ${key}`);
    const kind = input.kind;
    if (!['rule', 'decision', 'fact', 'hypothesis'].includes(kind)) throw new Error('kind: rule, decision, fact o hypothesis');
    const space = input.space === undefined ? defaults.space ?? 'workspace' : input.space;
    if (!['workspace', 'project'].includes(space)) throw new Error('space: workspace o project');
    // Un hecho de proyecto (un bug, una trampa, una medición) lo ve cada worktree del repo, pero solo vale donde su
    // evidencia tiene los mismos bytes: validity lo comprueba contra el worktree que consulta, no contra el de origen.
    if (space === 'project' && !normative(kind) && !(input.evidence ?? defaults.evidence ?? []).length) throw new Error('Un fact o hypothesis de proyecto requiere evidencia del repositorio');
    const scope = input.scope === undefined ? defaults.scope ?? '.' : input.scope; if (scope !== '.') relativeFile(scope);
    const sources = input.evidence ?? [];
    if (!Array.isArray(sources) || sources.length > 12 || kind === 'fact' && !sources.length) throw new Error('Un fact requiere evidencia (máximo 12 fuentes)');
    const evidence = [];
    for (const source of sources) {
      const file = typeof source === 'string' ? source : source?.path;
      relativeFile(file);
      const current = await readIndexedText(root, file);
      evidence.push({ root, path: file, hash: current.hash, observedAt: now() });
    }
    const expiresAt = input.expiresAt === undefined ? defaults.expiresAt ?? null : input.expiresAt;
    if (expiresAt !== null) {
      const match = typeof expiresAt === 'string' && expiresAt.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/);
      const canonical = match ? `${match[1]}.${(match[2] ?? '').padEnd(3, '0')}Z` : null;
      if (!canonical || !Number.isFinite(Date.parse(canonical)) || new Date(canonical).toISOString() !== canonical) throw new Error('expiresAt requiere una fecha ISO UTC válida terminada en Z');
    }
    const key = nonempty(input.key, 'key', 120);
    if (key.startsWith('mem_')) throw new Error('El prefijo mem_ está reservado para identidades');
    return { key, kind, title: nonempty(input.title, 'title', 200), body: nonempty(input.body, 'body', 6000), scope, space, evidence, expiresAt: expiresAt === null ? null : new Date(expiresAt).toISOString() };
  }
  current(workspace, id) {
    const rows = this.db.prepare(`SELECT document,space FROM memories WHERE ${visible} AND (id=? OR key=?)`).all(workspace.id, workspace.projectId, id, id);
    if (!rows.length) throw new Error('Memoria desconocida en este workspace');
    if (rows.length > 1) throw new Error('memory_key_ambiguous: usa el ID para distinguir proyecto y workspace');
    return recordFrom(rows[0]);
  }
  save(record, reason) {
    const namespace = `${record.space}:${record.space === 'project' ? record.projectId : record.workspaceId}`;
    this.db.prepare(`INSERT INTO memories(id,workspace_id,project_id,namespace_id,space,key,revision,kind,scope,title,body,active,document) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET workspace_id=excluded.workspace_id,project_id=excluded.project_id,namespace_id=excluded.namespace_id,space=excluded.space,
        revision=excluded.revision,kind=excluded.kind,scope=excluded.scope,title=excluded.title,body=excluded.body,active=excluded.active,document=excluded.document`)
      .run(record.id, record.workspaceId, record.projectId ?? null, namespace, record.space, record.key, record.revision, record.kind, record.scope, record.title, record.body, record.state === 'active' ? 1 : 0, JSON.stringify(record));
    this.db.prepare('INSERT INTO memory_revisions VALUES(?,?,?,?,?)').run(record.id, record.revision, JSON.stringify(record), reason, now());
  }
  async add(root, input) {
    const workspace = await this.workspace(root), value = await this.normalize(workspace.root, input);
    return this.transaction(() => {
      const record = { ...value, id: `mem_${randomUUID()}`, workspaceId: workspace.id, projectId: workspace.projectId, revision: 1, state: 'active',
        origin: { kind: 'local_operator', declared: true }, createdAt: now(), updatedAt: now(),
        evidenceMeaning: 'Hashes acreditan vigencia de fuentes, no verificación semántica de la afirmación.' };
      this.save(record, 'created'); return record;
    });
  }
  async edit(root, id, expectedRevision, input, reason = 'explicit_correction') {
    const workspace = await this.workspace(root), before = this.current(workspace, id);
    if (before.revision !== expectedRevision) throw new Error('memory_conflict: la revisión cambió; vuelve a leer antes de corregir');
    const value = await this.normalize(workspace.root, input, { space: before.space, scope: before.scope, expiresAt: before.expiresAt });
    return this.transaction(() => {
      const previous = this.current(workspace, id);
      if (previous.revision !== expectedRevision) throw new Error('memory_conflict: la revisión cambió; vuelve a leer antes de corregir');
      if (previous.state !== 'active') throw new Error('Una memoria retirada no se reactiva implícitamente');
      if (value.key !== previous.key) throw new Error('La key de una memoria es inmutable');
      const record = { ...previous, ...value, workspaceId: value.space === 'workspace' ? workspace.id : previous.workspaceId,
        projectId: workspace.projectId, updatedFromWorkspace: workspace.id, revision: previous.revision + 1, updatedAt: now() };
      this.save(record, reason); return record;
    });
  }
  async retire(root, id, expectedRevision, reason = 'explicit_retraction') {
    const workspace = await this.workspace(root);
    return this.transaction(() => {
      const previous = this.current(workspace, id);
      if (previous.revision !== expectedRevision) throw new Error('memory_conflict: revisión incorrecta');
      if (previous.state !== 'active') throw new Error('La memoria ya está retirada');
      const record = { ...previous, state: 'retired', revision: previous.revision + 1, updatedAt: now() };
      this.save(record, reason); return record;
    });
  }
  async validity(root, record, cache = new Map(), signal) {
    if (record.state !== 'active') return { status: 'retired' };
    if (record.expiresAt && Date.parse(record.expiresAt) <= Date.now()) return { status: 'expired' };
    const changed = [];
    for (const source of record.evidence) {
      signal?.throwIfAborted();
      // Hechos de proyecto: la evidencia se mira en el worktree que consulta (allí tiene que valer).
      const sourceRoot = record.space === 'project' && !normative(record.kind) ? root : source.root ?? root, cacheKey = `${sourceRoot}\0${source.path}`;
      if (!cache.has(cacheKey)) {
        try { cache.set(cacheKey, { hash: (await readIndexedText(sourceRoot, source.path)).hash }); }
        catch (error) { cache.set(cacheKey, { error: error.message }); }
      }
      const observed = cache.get(cacheKey);
      if (observed.hash !== source.hash) changed.push({ path: source.path, reason: observed.error ?? 'hash_changed' });
    }
    // Una norma explícita no deja de ser normativa porque el código cambie.
    return { status: changed.length && !normative(record.kind) ? 'stale' : 'current', changedEvidence: changed };
  }
  async get(root, id) {
    const workspace = await this.workspace(root), record = this.current(workspace, id);
    return { ...record, validity: await this.validity(workspace.root, record) };
  }
  async list(root, { select = () => true, metrics, signal } = {}) {
    const workspace = await this.workspace(root), cache = new Map(), result = [];
    for (const row of this.db.prepare(`SELECT document,space FROM memories WHERE ${visible} ORDER BY rowid`).all(workspace.id, workspace.projectId)) {
      const record = recordFrom(row);
      signal?.throwIfAborted();
      if (select(record)) result.push({ ...record, validity: await this.validity(workspace.root, record, cache, signal) });
    }
    if (metrics) metrics.sourcesChecked = cache.size;
    return result;
  }
  async history(root, id) {
    const workspace = await this.workspace(root), record = this.current(workspace, id);
    return this.db.prepare('SELECT * FROM memory_revisions WHERE memory_id=? ORDER BY revision').all(record.id).map(r => ({ revision: r.revision, reason: r.reason, at: r.at, record: JSON.parse(r.document) }));
  }
  async recall(root, { query = '', scopes = [], maxBytes = 12000, signal, inheritedRules = [] } = {}) {
    signal?.throwIfAborted();
    if (!Number.isInteger(maxBytes) || maxBytes < 1024 || maxBytes > 48000) throw new Error('maxBytes debe estar entre 1024 y 48000');
    const workspace = await this.workspace(root);
    for (const s of scopes) if (s !== '.') { relativeFile(s); await boundedPath(workspace.root, s); }
    const expression = ftsQuery(query), ranked = new Map();
    if (expression) {
      const rows = this.db.prepare(`SELECT m.id,bm25(memory_fts,3.0,1.0) rank FROM memory_fts JOIN memories m ON m.rowid=memory_fts.rowid
        WHERE memory_fts MATCH ? AND ((m.space='workspace' AND m.workspace_id=?) OR (m.space='project' AND m.project_id=?))
        AND m.active=1 AND (json_extract(m.document,'$.expiresAt') IS NULL OR json_extract(m.document,'$.expiresAt') > ?)
        ORDER BY rank LIMIT 100`).all(expression, workspace.id, workspace.projectId, now());
      rows.forEach((r, i) => ranked.set(r.id, i));
    }
    const selectionMetrics = {};
    // Opción interna experimental: exige match lexical solo con expresión.
    // Por defecto conserva exactamente el fallback legacy por ámbito/evidencia.
    const observationMatch = (record, scopeMatch) => this.lexicalObservations && expression ? ranked.has(record.id)
      : ranked.has(record.id) || scopeMatch && record.scope !== '.' || record.evidence.some(s => inScope(s.path, scopes));
    const all = await this.list(workspace.root, { metrics: selectionMetrics, signal, select: record => {
      if (record.state !== 'active' || record.expiresAt && Date.parse(record.expiresAt) <= Date.now()) return true;
      const scopeMatch = inScope(record.scope, scopes);
      if (normative(record.kind)) return scopeMatch;
      if (scopes.length && record.scope !== '.' && !scopeMatch) return false;
      return observationMatch(record, scopeMatch);
    } });
    // Solo el coordinador entrega estas normas capturadas; no es un argumento
    // expuesto a los modelos. Su autoridad de origen se revalida en el gate.
    for (const rule of inheritedRules) {
      if (!normative(rule.kind) || rule.validity?.status !== 'current') throw new Error('memory_inheritance: solo se heredan normas vigentes');
      if (inScope(rule.scope, scopes) && !all.some(record => record.id === rule.id)) all.push(rule);
    }
    const rules = [], optional = [], omitted = [];
    for (const record of all) {
      if (record.validity.status !== 'current') { omitted.push({ id: record.id, status: record.validity.status }); continue; }
      const scopeMatch = inScope(record.scope, scopes);
      if (normative(record.kind)) { if (scopeMatch) rules.push(record); continue; }
      if (scopes.length && record.scope !== '.' && !scopeMatch) continue;
      if (observationMatch(record, scopeMatch)) optional.push(record);
    }
    optional.sort((a, b) => (ranked.get(a.id) ?? 1000) - (ranked.get(b.id) ?? 1000));
    for (let i = 0; i < rules.length; i++) for (const other of rules.slice(i + 1)) {
      if (rules[i].key === other.key && rules[i].body !== other.body && inScope(rules[i].scope, [other.scope])) {
        throw new Error(`memory_conflict: normas aplicables con key ${other.key}; resuelve el conflicto por ID`);
      }
    }
    // El paquete lleva lo que el modelo y los consumidores usan (id/revisión para assertPolicy y herencia,
    // vigencia, ámbito y cuerpo), no hashes, raíces ni fechas de cada evidencia: con eso una docena de normas
    // excedía el presupuesto y context fallaba para todo el proyecto. La evidencia completa sigue en memory_query.
    const compact = record => ({ id: record.id, key: record.key, kind: record.kind, space: record.space, scope: record.scope,
      title: record.title, body: record.body, revision: record.revision, ...(record.expiresAt ? { expiresAt: record.expiresAt } : {}),
      evidence: (record.evidence ?? []).map(source => source.path), validity: { status: record.validity?.status ?? 'current',
        ...(record.validity?.changedEvidence?.length ? { changedEvidence: record.validity.changedEvidence } : {}) } });
    const packet = { rules: rules.map(compact), observations: [], omittedCount: omitted.length, omitted: omitted.slice(0, 8),
      workspace: workspace.id, project: workspace.projectId, policy: 'Rules/decisions son declaraciones del operador con espacio project/workspace y ámbito de archivos; facts/hypotheses son contexto con procedencia. No sustituyen el mandato vigente.' };
    if (Buffer.byteLength(JSON.stringify(packet)) > maxBytes - 512) throw new Error('memory_budget: las normas pertinentes no caben; reduce el ámbito o revisa el perfil');
    let droppedForBudget = 0;
    for (const record of optional) {
      packet.observations.push(compact(record));
      if (Buffer.byteLength(JSON.stringify(packet)) > maxBytes - 512) { packet.observations.pop(); droppedForBudget++; }
    }
    const selected = [...rules, ...packet.observations];
    if (selected.length) {
      const latest = new Map(this.db.prepare(`SELECT id,revision,active FROM memories WHERE id IN (${selected.map(() => '?').join(',')})`).all(...selected.map(r => r.id)).map(r => [r.id, r]));
      if (selected.some(r => latest.get(r.id)?.revision !== r.revision || !latest.get(r.id)?.active || r.expiresAt && Date.parse(r.expiresAt) <= Date.now())) {
        throw new Error('memory_changed: un recuerdo cambió durante la recuperación; repite la consulta');
      }
    }
    packet.metrics = { eligible: all.length, rules: rules.length, observations: packet.observations.length, droppedForBudget, maxBytes, ...selectionMetrics };
    measure(packet);
    return packet;
  }
  async policySnapshot(root, scopes) {
    const workspace = await this.workspace(root);
    for (const s of scopes) if (s !== '.') relativeFile(s);
    const records = this.db.prepare(`SELECT document,space FROM memories WHERE ${visible} AND active=1 ORDER BY id`).all(workspace.id, workspace.projectId).map(recordFrom);
    const applicable = records.filter(r => normative(r.kind) && inScope(r.scope, scopes) && (!r.expiresAt || Date.parse(r.expiresAt) > Date.now())).map(r => [r.id, r.revision]);
    const files = new Set(['AGENTS.md']);
    for (const file of scopes) { let directory = path.dirname(file); while (directory !== '.') { files.add(`${directory}/AGENTS.md`); directory = path.dirname(directory); } }
    const instructions = [];
    for (const file of [...files].sort()) {
      const { absolute } = await boundedPath(workspace.root, file);
      try { instructions.push([file, hash(await readFile(absolute))]); }
      catch (error) { if (error.code !== 'ENOENT') throw error; instructions.push([file, null]); }
    }
    return { signature: hash(JSON.stringify({ applicable, instructions })), applicable, instructions };
  }
  async policyStamp(root, scopes) {
    return (await this.policySnapshot(root, scopes)).signature;
  }
  async prepareContext(root, spec) {
    const policy = await this.policySnapshot(root, spec.scope);
    const profile = await context(root, spec);
    profile.knowledge = { memory: await this.recall(root, { query: spec.goal, scopes: spec.scope }), index: await this.indexStatus(root) };
    const loaded = profile.knowledge.memory.rules.map(r => [r.id, r.revision]).sort(([a], [b]) => a.localeCompare(b));
    const expected = [...policy.applicable].sort(([a], [b]) => a.localeCompare(b));
    const sources = new Map(profile.sources.filter(s => s.kind === 'explicit_instructions').map(s => [s.path, s.hash]));
    if (JSON.stringify(loaded) !== JSON.stringify(expected) || policy.instructions.some(([file, digest]) => (sources.get(file) ?? null) !== digest)) {
      throw new Error('policy_changed: el contexto capturado no corresponde a la revisión de las normas');
    }
    await this.assertPolicy(root, spec.scope, policy.signature);
    return { profile, policyStamp: policy.signature };
  }
  async assertPolicy(root, scopes, expected) {
    if (await this.policyStamp(root, scopes) !== expected) throw new Error('policy_changed: las normas cambiaron durante el intento; inicia otro con el contexto vigente');
  }
  async contextPacket(root, { query = '', scopes = [], within = '.', maxBytes = 14000, signal, inheritedRules = [] } = {}) {
    const memory = await this.recall(root, { query, scopes, maxBytes: Math.min(maxBytes - 2048, 16000), signal, inheritedRules });
    const search = await this.search(root, query, { within, limit: 6, signal });
    const packet = { memory, index: indexSummary(search.status), sources: [], staleSources: search.stale.slice(0, 6), staleSourceCount: search.stale.length, metrics: { maxBytes, droppedSources: 0 } };
    for (const hit of search.hits) {
      packet.sources.push(hit);
      if (Buffer.byteLength(JSON.stringify(packet)) > maxBytes - 128) { packet.sources.pop(); packet.metrics.droppedSources++; }
    }
    measure(packet);
    if (packet.metrics.bytes > maxBytes) throw new Error('context_budget: el estado del índice y normas exceden el presupuesto');
    return packet;
  }
}
