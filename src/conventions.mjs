import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { hash, projectIdentity, boundedPath } from './workspace.mjs';
import { canonicalArguments } from './skills-mcp.mjs';

const id = z.string().min(1).max(80).regex(/^[a-z][a-z0-9.-]*$/);
const version = z.string().max(60).regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const text = z.string().min(1).max(4000).refine(s => s.trim().length > 0 && !s.includes('\0'), 'Texto vacío o NUL no permitido');
const action = z.string().min(1).max(100).regex(/^[a-z][a-z0-9_.-]*$/);
function safePath(s) {
  return s === '.' || (s.length > 0 && !s.includes('\\') && !s.includes('\0') && !s.includes(':') &&
    !s.split('/').some(p => !p || ['.', '..', '.git', '.phantom'].includes(p)) && !/[?*\[\]{}]/.test(s));
}
const relative = z.string().max(500).refine(safePath, 'Ruta relativa insegura (sin globs)');
const unique = schema => z.array(schema).max(100).refine(a => new Set(a.map(v => canonicalArguments(v))).size === a.length, 'Duplicados');
const source = z.strictObject({ kind: z.enum(['declaration', 'conversation', 'file', 'url']), value: text, sha256: digest.optional() })
  .superRefine((s, ctx) => { if (s.kind === 'file' && !safePath(s.value)) ctx.addIssue({ code: 'custom', message: 'Ruta de fuente insegura' }); });
const sources = unique(source).min(1);
const check = z.strictObject({ id, description: text, argv: z.array(z.string().min(1).max(500).refine(s => !s.includes('\0'))).min(1).max(40), cwd: relative });
const checks = unique(check).refine(a => new Set(a.map(c => c.id)).size === a.length, 'IDs de comprobación duplicados');
const scope = z.strictObject({ actions: unique(action), paths: unique(relative).min(1) });
const convention = z.strictObject({ id, text, scope, sources, checks, conflictsWith: unique(id) });
const base = z.strictObject({ id, version, description: text, conventions: z.array(convention).min(1).max(100) });
const reference = z.strictObject({ scope: z.string().regex(/^(global|project:[a-f0-9]{64})$/), id, version, sha256: digest });
const decision = z.strictObject({ conventionId: id, state: z.enum(['adopted', 'observed', 'proposed', 'excepted']), reason: text,
  sources, scope, checks, text: text.optional() });
const workspace = z.string().min(1).max(4096).refine(p => path.isAbsolute(p) && !p.includes('\0'), 'workspace debe ser absoluto');
export const conventionSchemas = {
  conventions_register: z.strictObject({ workspace: workspace.optional(), target: z.enum(['global', 'project']), base, sha256: digest.optional() }),
  conventions_integrate: z.strictObject({ workspace: workspace.optional(), base: reference, expectedRevision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    reason: text, sources, localConventions: z.array(convention).max(100), decisions: z.array(decision).max(200) }),
  conventions_query: z.strictObject({ workspace: workspace.optional(), operation: z.enum(['bases', 'base', 'effective', 'history']),
    ref: reference.optional(), action: action.optional(), path: relative.optional(), revision: z.number().int().min(1).optional(),
    offset: z.number().int().min(0).max(1000000).optional(), limit: z.number().int().min(1).max(100).optional() }),
};
export function conventionInput(name, input) {
  if (!Object.hasOwn(conventionSchemas, name)) throw new Error('conventions_tool: operación desconocida');
  if (Buffer.byteLength(JSON.stringify(input) ?? '') > 128000) throw new Error('conventions_size: máximo 128000 bytes');
  return conventionSchemas[name].parse(input);
}
const writeAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
export const conventionTools = Object.entries(conventionSchemas).map(([name, schema]) => ({ name,
  description: ({ conventions_register: 'Registra explícitamente una versión inmutable de convencions global o de proyecto; no lee archivos ni ejecuta comprobaciones.',
    conventions_integrate: 'Reemplaza explícitamente la integración del proyecto con revisión esperada. Solo adopted es efectivo. Conserva historial; no ejecuta ni modifica el repositorio.',
    conventions_query: 'Consulta bases/versiones, integración efectiva o historial de convencions. Las comprobaciones son declaraciones, nunca ejecución verificada.' })[name],
  annotations: name === 'conventions_query' ? { readOnlyHint: true, destructiveHint: false, openWorldHint: false } : writeAnnotations,
  inputSchema: z.toJSONSchema(schema, { unrepresentable: 'any' }),
}));
const refOf = r => ({ scope: r.scope, id: r.id, version: r.version, sha256: r.sha256 });
const visible = (scope, project) => scope === 'global' || scope === `project:${project}`;
const timestamp = () => new Date().toISOString();
const execution = 'declarative_only: no se han ejecutado comprobaciones ni verificado evidencia';
function page(items) {
  const selected = []; let bytes = 0;
  for (const item of items) {
    const size = Buffer.byteLength(JSON.stringify(item));
    if (selected.length && bytes + size > 256000) break;
    selected.push(item); bytes += size;
  }
  return selected;
}
function checkWorkspace(root, args) {
  if (args.workspace !== undefined && (!root || projectIdentity(args.workspace).root !== projectIdentity(root).root)) {
    throw new Error('workspace_scope: workspace no coincide con el contexto del backend');
  }
}
function distinct(items, key, label) {
  if (new Set(items.map(v => v[key])).size !== items.length) throw new Error(`conventions_duplicate: ${label}`);
}
function definitions(items) {
  distinct(items, 'id', 'convenciones');
  const ids = new Set(items.map(c => c.id));
  for (const c of items) for (const other of c.conflictsWith) {
    if (!ids.has(other) || other === c.id) throw new Error('conventions_reference: conflicto con convención inexistente o consigo misma');
  }
}
async function validatePaths(root, value) {
  if (Array.isArray(value)) { for (const v of value) await validatePaths(root, v); }
  else if (value && typeof value === 'object') {
    if (value.paths) for (const p of value.paths) await boundedPath(root, p);
    if (value.cwd) await boundedPath(root, value.cwd);
    if (value.kind === 'file') await boundedPath(root, value.value);
    for (const v of Object.values(value)) await validatePaths(root, v);
  }
}
function applies(scope, action, file) {
  return (!action || !scope.actions.length || scope.actions.includes(action)) &&
    (!file || scope.paths.some(p => p === '.' || file === p || file.startsWith(`${p}/`)));
}

// Separado de Skills: decisiones revisables e historial no son paquetes ejecutables.
export class Conventions {
  constructor(file) {
    if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file);
    try {
      if (![0, 1].includes(this.db.prepare('PRAGMA user_version').get().user_version)) throw new Error('Versión de convencions no soportada');
      this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
        CREATE TABLE IF NOT EXISTS convention_bases(scope TEXT NOT NULL,id TEXT NOT NULL,version TEXT NOT NULL,sha256 TEXT NOT NULL,document TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(scope,id,version));
        CREATE TABLE IF NOT EXISTS convention_integrations(project TEXT NOT NULL,revision INTEGER NOT NULL,document TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(project,revision));
        PRAGMA user_version=1;`);
    } catch (error) { this.db.close(); throw error; }
  }
  close() { this.db.close(); }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  get(project, input) {
    const ref = reference.parse(input);
    if (!visible(ref.scope, project)) throw new Error('conventions_scope: referencia de otro proyecto');
    const row = this.db.prepare('SELECT * FROM convention_bases WHERE scope=? AND id=? AND version=?').get(ref.scope, ref.id, ref.version);
    if (!row) throw new Error('conventions_not_found: versión ausente');
    if (row.sha256 !== ref.sha256 || hash(row.document) !== ref.sha256) throw new Error('conventions_integrity: hash incorrecto');
    return { ref: refOf(row), base: JSON.parse(row.document), createdAt: row.created_at, execution };
  }
  async register(root, input) {
    const args = conventionInput('conventions_register', input);
    checkWorkspace(root, args);
    if (args.target === 'project' && !root) throw new Error('workspace_required');
    const project = root ? projectIdentity(root).id : null;
    if (root) await validatePaths(root, args.base);
    definitions(args.base.conventions);
    const scope = args.target === 'global' ? 'global' : `project:${project}`;
    const document = canonicalArguments(args.base), sha256 = hash(document);
    if (args.sha256 && args.sha256 !== sha256) throw new Error('conventions_integrity: hash incorrecto');
    return this.transaction(() => {
      const old = this.db.prepare('SELECT * FROM convention_bases WHERE scope=? AND id=? AND version=?').get(scope, args.base.id, args.base.version);
      if (old && old.sha256 !== sha256) throw new Error('conventions_immutable: publica una versión nueva');
      if (!old) this.db.prepare('INSERT INTO convention_bases VALUES(?,?,?,?,?,?)').run(scope, args.base.id, args.base.version, sha256, document, timestamp());
      return { ...this.get(project, { scope, id: args.base.id, version: args.base.version, sha256 }), created: !old };
    });
  }
  async integrate(root, input) {
    const args = conventionInput('conventions_integrate', input);
    checkWorkspace(root, args);
    if (!root) throw new Error('workspace_required');
    const project = projectIdentity(root).id;
    const fixed = this.get(project, args.base);
    const all = [...fixed.base.conventions, ...args.localConventions];
    definitions(all); distinct(args.decisions, 'conventionId', 'decisiones');
    const byId = new Map(all.map(c => [c.id, c]));
    const adopted = new Set(args.decisions.filter(d => d.state === 'adopted').map(d => d.conventionId));
    for (const d of args.decisions) {
      if (!byId.has(d.conventionId)) throw new Error('conventions_reference: decisión sobre convención inexistente');
      distinct([...byId.get(d.conventionId).checks, ...d.checks], 'id', 'comprobaciones efectivas');
      if (adopted.has(d.conventionId) && byId.get(d.conventionId).conflictsWith.some(id => adopted.has(id))) throw new Error('conventions_conflict: resuelve el conflicto explícitamente antes de adoptar');
    }
    await validatePaths(root, [args, fixed.base]);
    return this.transaction(() => {
      const current = this.db.prepare('SELECT MAX(revision) AS revision FROM convention_integrations WHERE project=?').get(project).revision ?? 0;
      if (current !== args.expectedRevision) throw new Error(`conventions_revision_conflict: revisión actual ${current}`);
      const revision = current + 1, createdAt = timestamp();
      const { workspace: _workspace, expectedRevision: _expected, ...document } = args;
      this.db.prepare('INSERT INTO convention_integrations VALUES(?,?,?,?)').run(project, revision, canonicalArguments(document), createdAt);
      return { project, revision, createdAt, ...document, execution };
    });
  }
  async query(root, input) {
    const args = conventionInput('conventions_query', input);
    checkWorkspace(root, args);
    const project = root ? projectIdentity(root).id : null;
    const { operation } = args;
    const allowed = { bases: ['offset', 'limit'], base: ['ref'], effective: ['action', 'path', 'revision'], history: ['offset', 'limit'] }[operation];
    for (const key of Object.keys(args)) if (!['workspace', 'operation', ...allowed].includes(key)) throw new Error(`conventions_query: campo incompatible ${key}`);
    if (operation === 'base') {
      if (!args.ref) throw new Error('conventions_reference: ref requerida');
      return this.get(project, args.ref);
    }
    const limit = args.limit ?? 20, offset = args.offset ?? 0;
    if (operation === 'bases') {
      const where = "scope='global' OR scope=?", scope = `project:${project}`;
      const total = this.db.prepare(`SELECT COUNT(*) AS n FROM convention_bases WHERE ${where}`).get(scope).n;
      const rows = this.db.prepare(`SELECT * FROM convention_bases WHERE ${where} ORDER BY scope,id,version LIMIT ? OFFSET ?`).all(scope, limit, offset);
      const bases = page(rows.map(r => ({ ref: refOf(r), description: JSON.parse(r.document).description, createdAt: r.created_at })));
      return { bases, total, offset, truncated: offset + bases.length < total, execution };
    }
    if (!root) throw new Error('workspace_required');
    if (args.path) await boundedPath(root, args.path);
    const decode = row => ({ project, revision: row.revision, createdAt: row.created_at, ...JSON.parse(row.document), execution });
    if (operation === 'history') {
      const total = this.db.prepare('SELECT COUNT(*) AS n FROM convention_integrations WHERE project=?').get(project).n;
      const rows = this.db.prepare('SELECT * FROM convention_integrations WHERE project=? ORDER BY revision DESC LIMIT ? OFFSET ?').all(project, limit, offset);
      const history = page(rows.map(decode));
      return { project, history, total, offset, truncated: offset + history.length < total, execution };
    }
    const row = args.revision
      ? this.db.prepare('SELECT * FROM convention_integrations WHERE project=? AND revision=?').get(project, args.revision)
      : this.db.prepare('SELECT * FROM convention_integrations WHERE project=? ORDER BY revision DESC LIMIT 1').get(project);
    if (!row) {
      if (args.revision) throw new Error('conventions_not_found: revisión ausente');
      return { project, revision: 0, effective: [], decisions: [], execution };
    }
    const integration = decode(row), fixed = this.get(project, integration.base);
    const all = [...fixed.base.conventions, ...integration.localConventions], byId = new Map(all.map(c => [c.id, c]));
    const decisions = integration.decisions.filter(d => applies(byId.get(d.conventionId).scope, args.action, args.path) && applies(d.scope, args.action, args.path));
    const effective = decisions.filter(d => d.state === 'adopted').map(d => {
      const c = byId.get(d.conventionId);
      return { id: c.id, text: d.text ?? c.text, originalText: c.text, adapted: d.text !== undefined,
        scope: c.scope, decisionScope: d.scope, checks: [...c.checks, ...d.checks], sources: [...c.sources, ...d.sources], reason: d.reason };
    });
    return { ...integration, decisions, effective, conflicts: all.flatMap(c => c.conflictsWith.map(other => ({ conventionId: c.id, conflictsWith: other }))),
      unselected: all.filter(c => !integration.decisions.some(d => d.conventionId === c.id)).map(c => c.id), execution };
  }
}
