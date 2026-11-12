import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { projectIdentity } from './workspace.mjs';
import { skillManifest, skillHash, skillRef, skillIdentity, skillKey, skillAction, skillFields, skillRequirements, resourceName } from './skill-format.mjs';

const now = () => new Date().toISOString();
const visible = (scope, project) => scope === 'global' || scope === `project:${project}`;
const refOf = row => ({ scope: row.scope, id: row.id, version: row.version, sha256: row.sha256 });
const describe = row => {
  const m = JSON.parse(row.document);
  return { ref: refOf(row), description: m.description, actions: m.actions, requiresTools: m.requiresTools, resourceCount: m.resources.length };
};

export class Skills {
  constructor(file) {
    this.file = file;
    if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file);
    try {
      const version = this.db.prepare('PRAGMA user_version').get().user_version;
      if (![0, 1].includes(version)) throw new Error('Versión de catálogo de skills no soportada');
      this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
        CREATE TABLE IF NOT EXISTS skill_versions(scope TEXT NOT NULL,id TEXT NOT NULL,version TEXT NOT NULL,sha256 TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('published','retired')),document TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(scope,id,version));
        CREATE TABLE IF NOT EXISTS skill_active(scope TEXT NOT NULL,id TEXT NOT NULL,version TEXT NOT NULL,PRIMARY KEY(scope,id),FOREIGN KEY(scope,id,version) REFERENCES skill_versions(scope,id,version));
        CREATE TABLE IF NOT EXISTS skill_events(seq INTEGER PRIMARY KEY AUTOINCREMENT,at TEXT NOT NULL,type TEXT NOT NULL,data TEXT NOT NULL);
        PRAGMA user_version=1;`);
    } catch (error) { this.db.close(); throw error; }
  }
  close() { this.db.close(); }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  event(type, data) { this.db.prepare('INSERT INTO skill_events(at,type,data) VALUES(?,?,?)').run(now(), type, JSON.stringify(data)); }
  async scope(workspace) { return workspace ? `project:${(await projectIdentity(workspace)).id}` : 'global'; }
  async publish(workspace, input) {
    const scope = await this.scope(workspace), manifest = skillManifest(input), document = JSON.stringify(manifest), sha256 = skillHash(document);
    return this.transaction(() => {
      const old = this.db.prepare('SELECT * FROM skill_versions WHERE scope=? AND id=? AND version=?').get(scope, manifest.id, manifest.version);
      if (old && old.sha256 !== sha256) throw new Error('skill_immutable: publica una versión nueva para cambiar el paquete');
      if (old?.state === 'retired') throw new Error('skill_retired: una versión retirada no se reactiva implícitamente');
      if (old) return { ...describe(old), state: old.state, created: false, active: Boolean(this.db.prepare('SELECT 1 FROM skill_active WHERE scope=? AND id=? AND version=?').get(scope, manifest.id, manifest.version)) };
      this.db.prepare('INSERT INTO skill_versions VALUES(?,?,?,?,?,?,?)').run(scope, manifest.id, manifest.version, sha256, 'published', document, now());
      this.db.prepare('INSERT INTO skill_active VALUES(?,?,?) ON CONFLICT(scope,id) DO UPDATE SET version=excluded.version').run(scope, manifest.id, manifest.version);
      const row = this.db.prepare('SELECT * FROM skill_versions WHERE scope=? AND id=? AND version=?').get(scope, manifest.id, manifest.version);
      this.event('skill.published', refOf(row));
      return { ...describe(row), state: 'published', created: true, active: true };
    });
  }
  async select(workspace, id, version) {
    const scope = await this.scope(workspace);
    const row = version
      ? this.db.prepare('SELECT * FROM skill_versions WHERE scope=? AND id=? AND version=?').get(scope, id, version)
      : this.db.prepare('SELECT v.* FROM skill_active a JOIN skill_versions v USING(scope,id,version) WHERE a.scope=? AND a.id=?').get(scope, id);
    if (!row) throw new Error('skill_not_found: no existe esa versión en el ámbito indicado');
    return { ...describe(row), state: row.state, manifest: JSON.parse(row.document) };
  }
  async activate(workspace, id, version) {
    const scope = await this.scope(workspace);
    return this.transaction(() => {
      const row = this.db.prepare('SELECT * FROM skill_versions WHERE scope=? AND id=? AND version=?').get(scope, id, version);
      if (!row || row.state !== 'published') throw new Error('skill_not_available: versión ausente o retirada');
      this.db.prepare('INSERT INTO skill_active VALUES(?,?,?) ON CONFLICT(scope,id) DO UPDATE SET version=excluded.version').run(scope, id, version);
      this.event('skill.activated', refOf(row)); return describe(row);
    });
  }
  async retire(workspace, id, version) {
    const scope = await this.scope(workspace);
    return this.transaction(() => {
      const row = this.db.prepare('SELECT * FROM skill_versions WHERE scope=? AND id=? AND version=?').get(scope, id, version);
      if (!row) throw new Error('skill_not_found: versión desconocida');
      this.db.prepare("UPDATE skill_versions SET state='retired' WHERE scope=? AND id=? AND version=?").run(scope, id, version);
      this.db.prepare('DELETE FROM skill_active WHERE scope=? AND id=? AND version=?').run(scope, id, version);
      this.event('skill.retired', refOf(row)); return { ...describe(row), state: 'retired' };
    });
  }
  entries(project, allVersions = false) {
    return this.db.prepare(allVersions
      ? "SELECT v.* FROM skill_versions v WHERE v.scope='global' OR v.scope=? ORDER BY v.scope,v.id,v.created_at"
      : "SELECT v.* FROM skill_active a JOIN skill_versions v USING(scope,id,version) WHERE v.state='published' AND (v.scope='global' OR v.scope=?) ORDER BY v.scope,v.id")
      .all(`project:${project}`).map(row => ({ ...describe(row), state: row.state }));
  }
  async list(workspace, allVersions = false) { return this.entries(workspace ? (await projectIdentity(workspace)).id : '', allVersions); }
  get(project, input) {
    const ref = skillRef(input);
    if (!visible(ref.scope, project)) throw new Error('skill_scope: referencia de otro proyecto');
    const row = this.db.prepare('SELECT * FROM skill_versions WHERE scope=? AND id=? AND version=?').get(ref.scope, ref.id, ref.version);
    if (!row) throw new Error('skill_not_found: versión fijada ausente');
    if (row.state !== 'published') throw new Error('skill_retired: la versión fijada fue retirada');
    if (row.sha256 !== ref.sha256 || skillHash(row.document) !== ref.sha256) throw new Error('skill_integrity: hash del paquete incorrecto');
    return { ref, manifest: JSON.parse(row.document) };
  }
}

export class SkillSession {
  constructor(registry, project, { tools = [], maxBytes = 16000, record = () => {} } = {}) {
    this.registry = registry; this.project = project; this.tools = new Set(tools); this.maxBytes = maxBytes; this.record = record;
    this.pins = new Map(); this.loaded = new Map(); this.resources = new Map(); this.actions = new Map();
    this.delivered = new Set(); this.deliveredResources = new Set();
    this.required = new Set(); this.bytes = 0; this.prepared = false; this.fault = null;
  }
  get available() { return this.registry.entries(this.project).length > 0; }
  meta(ref) {
    const { manifest: m } = this.registry.get(this.project, ref);
    const missingTools = m.requiresTools.filter(t => !this.tools.has(t));
    return { ref, description: m.description, actions: m.actions, requiresTools: m.requiresTools, resourceCount: m.resources.length, compatible: !missingTools.length, missingTools };
  }
  pin(input) {
    const ref = skillRef(input), identity = skillIdentity(ref), old = this.pins.get(identity);
    this.registry.get(this.project, ref);
    if (old && skillKey(old) !== skillKey(ref)) throw new Error('skill_version_conflict: el intento ya fijó otra versión de esta skill');
    this.pins.set(identity, ref); return ref;
  }
  note(type, data) {
    try { this.record(type, data, this.snapshot()); }
    catch (error) { this.fault = `skill_evidence: ${error.message}`; throw new Error(this.fault); }
  }
  resolve(args, { complete = false } = {}) {
    if (this.fault) throw new Error(this.fault);
    skillFields(args, ['action', 'query', 'limit'], 'skills.resolve');
    const action = args.action === undefined ? null : skillAction(args.action), query = args.query ?? '';
    if (typeof query !== 'string' || query.length > 500 || !action && !query.trim()) throw new Error('skills.resolve requiere action o query');
    const limit = args.limit ?? 8;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 20) throw new Error('skills.resolve.limit debe estar entre 1 y 20');
    let matches;
    if (action && this.actions.has(action)) matches = this.actions.get(action).map(ref => this.meta(ref));
    else {
      const candidates = new Map(this.registry.entries(this.project).map(m => [skillIdentity(m.ref), m.ref]));
      for (const [identity, ref] of this.pins) candidates.set(identity, ref);
      matches = [...candidates.values()].map(ref => this.meta(ref)).filter(m => !action || m.actions.includes(action));
      if (action) {
        const ids = new Map();
        for (const m of matches) {
          const old = ids.get(m.ref.id);
          if (old && old.ref.sha256 !== m.ref.sha256) throw new Error(`skill_conflict: ${m.ref.id} tiene definiciones general y de proyecto; usa IDs distintos para componerlas`);
          ids.set(m.ref.id, m);
        }
        matches = [...ids.values()];
        matches.forEach(m => this.pin(m.ref)); this.actions.set(action, matches.map(m => m.ref));
      }
    }
    const words = query.toLocaleLowerCase().match(/[\p{L}\p{N}_.-]+/gu) ?? [];
    if (words.length) matches = matches.map(m => ({ m, score: words.filter(w => `${m.ref.id} ${m.description} ${m.actions.join(' ')}`.toLocaleLowerCase().includes(w)).length }))
      .filter(r => r.score).sort((a, b) => b.score - a.score || a.m.ref.id.localeCompare(b.m.ref.id)).map(r => r.m);
    const total = matches.length;
    if (complete && total > 32) throw new Error('skill_budget: más de 32 skills obligatorias para una acción');
    const selected = complete ? matches : matches.slice(0, limit);
    selected.forEach(m => this.pin(m.ref));
    const result = { project: this.project, action, skills: selected, total, truncated: selected.length < total };
    this.note('skills.resolved', { action, query, references: selected.map(m => m.ref), total, truncated: result.truncated });
    return result;
  }
  load(args, via = 'mcp') {
    if (this.fault) throw new Error(this.fault);
    skillFields(args, ['ref', 'reload'], 'skills.load');
    if (args.reload !== undefined && typeof args.reload !== 'boolean') throw new Error('skills.load.reload debe ser booleano');
    const ref = skillRef(args.ref), key = skillKey(ref);
    if (skillKey(this.pins.get(skillIdentity(ref)) ?? ref) !== key || !this.pins.has(skillIdentity(ref))) throw new Error('skill_not_resolved: resuelve la referencia antes de cargarla');
    const { manifest: m } = this.registry.get(this.project, ref), missingTools = m.requiresTools.filter(t => !this.tools.has(t));
    if (missingTools.length) throw new Error(`skill_incompatible: faltan herramientas ${missingTools.join(', ')}`);
    for (const old of this.loaded.values()) if (old.ref.id === ref.id && old.ref.scope !== ref.scope && old.ref.sha256 !== ref.sha256) {
      throw new Error(`skill_conflict: ${ref.id} ya tiene otra definición cargada en este intento`);
    }
    if (this.loaded.has(key) && this.delivered.has(key) && !args.reload) {
      this.note('skill.reused', { ref, via });
      return { status: 'already_loaded', ref, hint: 'Se entregó antes en este intento. Si el texto salió del contexto, usa reload:true.' };
    }
    const identical = [...this.loaded.values()].find(v => v.ref.sha256 === ref.sha256 && this.delivered.has(skillKey(v.ref)));
    if (identical && !args.reload) {
      const alias = { status: 'already_loaded', ref, sameContentAs: identical.ref };
      this.loaded.set(key, alias); this.delivered.add(key); this.note('skill.reused', { ref, via, sameContentAs: identical.ref }); return alias;
    }
    const bytes = Buffer.byteLength(m.body);
    this.charge(bytes);
    const value = { status: 'loaded', ref, body: m.body, requiresTools: m.requiresTools,
      ...(m.bodySource ? { bodySource: m.bodySource } : {}),
      resources: m.resources.map(({ content, ...r }) => ({ ...r, bytes: Buffer.byteLength(content) })) };
    this.loaded.set(key, value);
    if (via !== 'mcp_pending') this.delivered.add(key);
    this.note('skill.loaded', { ref, via, reload: args.reload ?? false, bytes });
    return value;
  }
  resource(args, via = 'mcp') {
    if (this.fault) throw new Error(this.fault);
    skillFields(args, ['ref', 'name', 'reload'], 'skills.resource');
    if (args.reload !== undefined && typeof args.reload !== 'boolean') throw new Error('skills.resource.reload debe ser booleano');
    const ref = skillRef(args.ref), name = resourceName(args.name), key = `${skillKey(ref)}\0${name}`;
    if (!this.delivered.has(skillKey(ref))) throw new Error('skill_not_loaded: carga las instrucciones antes del recurso');
    const { manifest: m } = this.registry.get(this.project, ref), r = m.resources.find(r => r.name === name);
    if (!r) throw new Error('skill_resource_missing: recurso inexistente en esta versión');
    if (this.resources.has(key) && this.deliveredResources.has(key) && !args.reload) {
      this.note('skill.resource_reused', { ref, name }); return { status: 'already_loaded', ref, name, sha256: r.sha256 };
    }
    this.charge(Buffer.byteLength(r.content));
    const value = { status: 'loaded', ref, ...r };
    this.resources.set(key, value);
    if (via !== 'mcp_pending') this.deliveredResources.add(key);
    this.note('skill.resource_loaded', { ref, name, via, sha256: r.sha256, bytes: Buffer.byteLength(r.content), reload: args.reload ?? false });
    return value;
  }
  acknowledge(method, args) {
    if (!['load', 'resource'].includes(method)) return;
    const ref = skillRef(args.ref);
    if (method === 'load') {
      const key = skillKey(ref);
      if (!this.loaded.has(key) || this.delivered.has(key)) return;
      this.delivered.add(key); this.note('skill.delivered', { ref, via: 'mcp' });
    } else {
      const key = `${skillKey(ref)}\0${resourceName(args.name)}`;
      if (!this.resources.has(key) || this.deliveredResources.has(key)) return;
      this.deliveredResources.add(key); this.note('skill.resource_delivered', { ref, name: args.name, via: 'mcp' });
    }
  }
  charge(bytes) {
    if (this.fault) throw new Error(this.fault);
    if (this.bytes + bytes > this.maxBytes) throw new Error('skill_budget: contenido solicitado excede skills.maxBytes');
    this.bytes += bytes;
  }
  prepare(input = {}) {
    const requirements = skillRequirements({ ...input, maxBytes: input.maxBytes ?? this.maxBytes });
    this.maxBytes = requirements.maxBytes;
    for (const ref of requirements.required) { this.pin(ref); this.required.add(skillKey(ref)); }
    for (const action of requirements.actions) {
      const result = this.resolve({ action }, { complete: true });
      if (!result.total) throw new Error(`skill_required_missing: no hay skills vigentes para ${action}`);
      result.skills.forEach(m => this.required.add(skillKey(m.ref)));
    }
    for (const ref of this.pins.values()) if (this.required.has(skillKey(ref))) this.load({ ref }, 'initial');
    this.prepared = true;
    this.note('skills.prepared', { actions: requirements.actions, required: [...this.pins.values()].filter(ref => this.required.has(skillKey(ref))) });
    return { available: this.available || this.pins.size > 0, project: this.project, maxBytes: this.maxBytes,
      required: [...this.loaded.values()], tools: ['phantom_skills_resolve', 'phantom_skills_load', 'phantom_skills_resource'] };
  }
  assertReady() {
    if (this.fault) throw new Error(this.fault);
    if (!this.prepared) throw new Error('skills_not_prepared: contexto requerido aún no preparado');
    for (const key of this.required) if (!this.delivered.has(key)) throw new Error('skill_required_missing: falta cargar una referencia requerida');
    for (const { ref } of this.loaded.values()) this.registry.get(this.project, ref);
  }
  snapshot() {
    return { project: this.project, actions: [...this.actions.entries()].map(([action, refs]) => ({ action, refs })),
      required: [...this.pins.values()].filter(ref => this.required.has(skillKey(ref))), references: [...this.loaded.values()].filter(v => this.delivered.has(skillKey(v.ref))).map(v => v.ref),
      loaded: [...this.loaded.entries()].map(([key, v]) => ({ ...v, delivered: this.delivered.has(key) })),
      resources: [...this.resources.entries()].map(([key, v]) => ({ ...v, delivered: this.deliveredResources.has(key) })), bytes: this.bytes, maxBytes: this.maxBytes };
  }
}
