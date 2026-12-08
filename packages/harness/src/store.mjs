import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync, lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { contract, lintContract, budgetCeiling } from './contract.mjs';
import { processIdentity, processStatus } from './process-identity.mjs';
import { projectIdentity, workspaceRoot } from './workspace.mjs';
import { enginePolicy, engineDenial, declaredModels, judgePolicySync } from './policy.mjs';
import { classifyBlock } from './board.mjs';
import { nextStep } from './next-step.mjs';
import { parseLimitWait } from './waiting.mjs';
import { retryBusy } from './sqlite-busy.mjs';

const now = () => new Date().toISOString();
const id = prefix => `${prefix}_${randomUUID()}`;
const parse = row => row ? JSON.parse(row.document) : undefined;

export class Store {
  constructor(file, { readOnly = false } = {}) {
    this.file = file;
    if (!readOnly) mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file, { readOnly });
    const version = this.db.prepare('PRAGMA user_version').get().user_version;
    if (![0, 1].includes(version)) { this.db.close(); throw new Error(`Versión de estado no soportada: ${version}`); }
    // Un lector también espera al escritor: sin esto, en journal DELETE falla al instante con SQLITE_BUSY.
    this.db.exec('PRAGMA busy_timeout=5000');
    if (readOnly) return;
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, document TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id), document TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS leases(workspace TEXT PRIMARY KEY, run_id TEXT UNIQUE NOT NULL REFERENCES runs(id));
      CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT REFERENCES runs(id), task_id TEXT REFERENCES tasks(id), at TEXT NOT NULL, type TEXT NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS check_durations(seq INTEGER PRIMARY KEY AUTOINCREMENT, project TEXT NOT NULL, check_key TEXT NOT NULL, at TEXT NOT NULL, duration_ms INTEGER NOT NULL, passed INTEGER NOT NULL, outcome TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS check_durations_key ON check_durations(project, check_key, seq);
      CREATE INDEX IF NOT EXISTS events_task ON events(task_id, seq);
      PRAGMA user_version=1;`);
    // check_durations y events_task son aditivos: el esquema sigue en 1 para que otras copias del harness que compartan este estado lo abran.
  }
  // Duraciones medidas por proyecto y check (ADR 0010): ventana acotada de las últimas corridas por clave.
  recordCheckDuration(project, key, { durationMs, passed, outcome }, window = 20) {
    if (!Number.isFinite(durationMs) || durationMs < 0) return;
    this.transaction(() => {
      this.db.prepare('INSERT INTO check_durations(project,check_key,at,duration_ms,passed,outcome) VALUES (?,?,?,?,?,?)').run(project, key, now(), Math.round(durationMs), passed ? 1 : 0, outcome ?? (passed ? 'passed' : 'failed'));
      this.db.prepare('DELETE FROM check_durations WHERE project=? AND check_key=? AND seq NOT IN (SELECT seq FROM check_durations WHERE project=? AND check_key=? ORDER BY seq DESC LIMIT ?)').run(project, key, project, key, window);
    });
  }
  // Duraciones de las corridas aprobadas dentro de la ventana, de la más reciente a la más antigua.
  checkDurations(project, key) {
    if (!this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='check_durations'").get()) return [];
    return this.db.prepare('SELECT duration_ms FROM check_durations WHERE project=? AND check_key=? AND passed=1 ORDER BY seq DESC').all(project, key).map(row => row.duration_ms);
  }
  close() { this.db.close(); }
  transaction(fn) {
    retryBusy(() => this.db.exec('BEGIN IMMEDIATE'));
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  event(taskId, runId, type, data = {}) {
    const insert = this.db.prepare('INSERT INTO events(task_id,run_id,at,type,data) VALUES (?,?,?,?,?)'), args = [taskId, runId, now(), type, JSON.stringify(data)];
    // Dentro de una transacción ya se tiene el lock: no hay BUSY que reintentar. Suelta, es autocommit y reintentable.
    if (this.db.isTransaction) insert.run(...args); else retryBusy(() => insert.run(...args));
  }
  create(input, { supersedes } = {}) {
    const spec = contract(input);
    // Identidad del proyecto y política fuera de la transacción: lanzan git y leen archivos, y dentro retenían el
    // lock de escritura ~5 ms por tarea (causa principal de «database is locked» con varios escritores).
    const prepared = this.prepareTask(spec);
    return this.transaction(() => {
      if (supersedes === undefined) return this.insertTask(spec, {}, prepared);
      const old = this.task(supersedes);
      if (!['blocked', 'cancelled'].includes(old.status)) throw new Error(`--supersedes requiere una tarea blocked o cancelled, no ${old.status}`);
      const task = this.insertTask(spec, { supersedes }, prepared);
      if (!old.project?.id || old.project.id !== task.project.id) throw new Error('--supersedes requiere una tarea del mismo proyecto');
      return task;
    });
  }
  // Caducidad: solo tareas ready/blocked sin intento activo ni lease; un hijo solo caduca con su card.
  expire({ olderThanDays, dryRun = false, filter = () => true, at = Date.now() } = {}) {
    if (!Number.isSafeInteger(olderThanDays) || olderThanDays < 1) throw new Error('--older-than debe ser un entero de días >= 1');
    const limit = at - olderThanDays * 86400000;
    const run = () => {
      const expired = new Set(), affected = [];
      const active = taskId => this.db.prepare('SELECT document FROM runs WHERE task_id=?').all(taskId).map(parse)
        .some(r => ['running', 'verifying', 'recovering'].includes(r.status) || this.db.prepare('SELECT 1 FROM leases WHERE run_id=?').get(r.id));
      for (const task of this.list()) {
        if (task.status === 'expired') { expired.add(task.id); continue; }
        if (!['ready', 'blocked'].includes(task.status) || !(Date.parse(task.updatedAt) < limit) || !filter(task) || active(task.id)) continue;
        if (task.parentTaskId && !expired.has(task.parentTaskId)) continue;
        expired.add(task.id);
        const reason = `Caducada: sin cambios desde hace más de ${olderThanDays} días`;
        affected.push({ id: task.id, kind: task.kind, from: task.status, updatedAt: task.updatedAt });
        if (dryRun) continue;
        task.status = 'expired'; task.reason = reason; this.saveTask(task);
        this.event(task.id, null, 'task.expired', { reason, olderThanDays });
      }
      return affected;
    };
    return dryRun ? run() : this.transaction(run);
  }
  // Lo costoso de registrar una tarea (git, política del proyecto), calculable antes de tomar el lock.
  prepareTask(spec, relation = {}) {
    let projectWorkspace = spec.workspace;
    if (relation.parentTaskId) {
      // Coordinación registra el contrato antes de materializar el worktree.
      // Su repositorio de origen es el workspace del padre aprobado; cuando
      // el destino ya existe, su propia identidad sigue siendo la autoridad.
      try { lstatSync(projectWorkspace); }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        projectWorkspace = this.task(relation.parentTaskId).contract.workspace;
      }
    }
    const models = declaredModels(spec);
    if (models.length) {
      const denial = engineDenial(judgePolicySync(projectWorkspace), models, 'create');
      if (denial) throw new Error(denial);
    }
    return projectIdentity(projectWorkspace);
  }
  insertTask(spec, relation = {}, prepared = this.prepareTask(spec, relation)) {
    for (const dep of spec.dependencies) this.task(dep);
    const { id: projectId, commonDir } = prepared;
    const task = { id: id('task'), kind: spec.lane === 'coordinated' ? 'card' : 'task', status: 'ready', contract: spec, contractRevision: 1, createdAt: now(), updatedAt: now(), latestRun: null, ...relation, project: { id: projectId, commonDir } };
    this.db.prepare('INSERT INTO tasks VALUES (?,?)').run(task.id, JSON.stringify(task));
    this.event(task.id, null, 'task.created', { kind: task.kind, contract: spec });
    return task;
  }
  // Contrato que el plan aprobado de la card exige para un hijo en este intento.
  plannedChild(run, task, key, workspace) {
    const child = task.contract.coordination?.children.find(c => c.key === key);
    if (task.status !== 'running' || !child || run.children.some(c => c.key === key)) throw new Error('Delegación desconocida o duplicada');
    const { key: _key, dependencies, ...fields } = child;
    const inherited = run.skills?.required ?? [];
    const requirements = fields.skills || inherited.length ? { ...fields.skills, required: [...inherited, ...(fields.skills?.required ?? [])], maxBytes: fields.skills?.maxBytes ?? task.contract.skills?.maxBytes ?? 16000 } : undefined;
    return contract({ ...fields, ...(requirements ? { skills: requirements } : {}), workspace, lane: 'direct', dependencies: dependencies.map(dep => {
      const found = run.children.find(c => c.key === dep);
      if (!found) throw new Error(`Registra primero la dependencia ${dep}`);
      return found.taskId;
    }) });
  }
  createChild(parentRunId, key, input) {
    const spec = contract(input);
    // Igual que create(): git y política no retienen el lock. La autoridad y el contrato se revalidan dentro.
    const parentTaskId = this.run(parentRunId).taskId;
    const prepared = this.prepareTask(spec, { parentTaskId });
    return this.transaction(() => {
      const { run, task } = this.active(parentRunId);
      const expected = this.plannedChild(run, task, key, spec.workspace);
      if (JSON.stringify(spec) !== JSON.stringify(expected)) throw new Error('El hijo no corresponde a su contrato aprobado');
      const created = this.insertTask(spec, { parentTaskId: task.id, parentRunId, childKey: key }, prepared);
      run.children.push({ key, taskId: created.id, workspace: spec.workspace }); this.saveRun(run);
      this.event(task.id, parentRunId, 'child.created', { key, taskId: created.id, workspace: spec.workspace });
      return created;
    });
  }
  // Intentos anteriores de una card (del más antiguo al más reciente), sin el vigente.
  previousRuns(taskId, currentRunId) {
    return this.db.prepare('SELECT document FROM runs WHERE task_id=? ORDER BY rowid').all(taskId).map(parse).filter(run => run.id !== currentRunId);
  }
  // Entregas aceptadas de intentos anteriores de ESTA card: por key, el hijo completado más reciente
  // y la cadena de intentos que lo arrastraron. No valida su evidencia; eso corresponde a coordination-resume.
  reuseCandidates(taskId, currentRunId) {
    const task = this.task(taskId), found = new Map(), runs = this.previousRuns(taskId, currentRunId);
    if (runs.some(run => ['running', 'recovering'].includes(run.status))) throw new Error('Hay un intento anterior sin resolver; usa recover antes de reintentar');
    for (const run of runs.reverse()) for (const link of run.children ?? []) {
      if (found.has(link.key)) continue;
      const child = this.task(link.taskId);
      if (child.status !== 'completed' || !child.latestRun || child.parentTaskId !== task.id || child.childKey !== link.key) continue;
      found.set(link.key, { link, source: run, child, chain: [...(link.reusedFrom?.chain ?? []), run.id] });
    }
    return found;
  }
  // Registra en el intento vigente una entrega ya aceptada, sin mutar el hijo ni su intento.
  reuseChild(parentRunId, key, taskId) {
    return this.transaction(() => {
      const { run, task } = this.active(parentRunId);
      const candidate = this.reuseCandidates(task.id, parentRunId).get(key);
      if (!candidate || candidate.child.id !== taskId) throw new Error(`Entrega no reutilizable: ${key} no pertenece a esta card`);
      const { child } = candidate;
      if (child.project?.id !== task.project?.id || this.run(child.latestRun).status !== 'completed') throw new Error(`Entrega no reutilizable: ${key}`);
      const expected = this.plannedChild(run, task, key, child.contract.workspace);
      if (JSON.stringify(child.contract) !== JSON.stringify(expected)) throw new Error(`reuse_invalid: el contrato del hijo ${key} ya no corresponde al plan aprobado`);
      const reusedFrom = { parentRunId: child.parentRunId, runId: child.latestRun, previousRunId: candidate.source.id, chain: candidate.chain };
      run.children.push({ key, taskId, workspace: child.contract.workspace, reusedFrom }); this.saveRun(run);
      this.event(task.id, parentRunId, 'child.reused', { key, taskId, ...reusedFrom });
      return reusedFrom;
    });
  }
  // Rechazo dirigido (coordination.retryChildren): devuelve a `ready` un hijo completado de ESTE intento para repetirlo
  // dentro del mismo run y lease del padre. Solo hijos propios (no reutilizados) y como máximo maxRounds veces por key.
  reopenChild(parentRunId, key, data = {}) {
    return this.transaction(() => {
      const { run, task } = this.active(parentRunId);
      const limit = task.contract.coordination?.retryChildren?.maxRounds;
      if (!limit) throw new Error('El contrato no admite repetición dirigida de hijos');
      const link = (run.children ?? []).find(c => c.key === key);
      if (!link || link.reusedFrom) throw new Error(`Repetición no admitida: ${key} no es un hijo propio de este intento`);
      const child = this.task(link.taskId);
      if (child.status !== 'completed' || child.parentRunId !== parentRunId) throw new Error(`Repetición no admitida: el hijo ${key} no está completado en este intento`);
      run.childRetries = { ...run.childRetries, [key]: (run.childRetries?.[key] ?? 0) + 1 };
      if (run.childRetries[key] > limit) throw new Error(`Repetición no admitida: ${key} agotó coordination.retryChildren.maxRounds`);
      child.status = 'ready'; child.reason = null; child.updatedAt = now();
      this.saveRun(run); this.saveTask(child);
      this.event(child.id, null, 'task.reopened', { parentRunId, key, ...data });
      return child;
    });
  }
  task(taskId) {
    const task = parse(this.db.prepare('SELECT document FROM tasks WHERE id=?').get(taskId));
    if (!task) throw new Error(`Tarea desconocida: ${taskId}`);
    return task;
  }
  list() { return this.db.prepare('SELECT document FROM tasks ORDER BY rowid').all().map(parse); }
  resolveProject(task) {
    if (task.project?.id) return task.project;
    try {
      const { id, commonDir } = projectIdentity(task.contract.workspace);
      return { id, commonDir };
    } catch (error) {
      // Solo una ruta desaparecida puede recurrir a la identidad histórica.
      if (error.code !== 'ENOENT') return null;
      try { lstatSync(task.contract.workspace); return null; }
      catch (missing) { if (missing.code !== 'ENOENT') return null; }
    }
    const file = path.join(path.dirname(this.file), 'knowledge.sqlite');
    try { lstatSync(file); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    const knowledge = new DatabaseSync(file, { readOnly: true });
    try {
      if (!knowledge.prepare('PRAGMA table_info(knowledge_workspaces)').all().some(c => c.name === 'project_id')) return null;
      const row = knowledge.prepare('SELECT project_id FROM knowledge_workspaces WHERE root=?').get(path.resolve(task.contract.workspace));
      if (!row?.project_id) return null;
      const hasProjects = knowledge.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='knowledge_projects'").get();
      const project = hasProjects ? knowledge.prepare('SELECT common_dir FROM knowledge_projects WHERE id=?').get(row.project_id) : null;
      return { id: row.project_id, commonDir: project?.common_dir ?? null };
    } finally { knowledge.close(); }
  }
  async taskScope(workspace, scope = 'project') {
    if (!['project', 'worktree'].includes(scope)) throw new Error('scope debe ser project o worktree');
    const root = await workspaceRoot(workspace);
    const projectId = scope === 'project' ? projectIdentity(root).id : null;
    return task => {
      if (scope === 'project') return this.resolveProject(task)?.id === projectId;
      try { return realpathSync(task.contract.workspace) === root; } catch { return false; }
    };
  }
  migrateProjects({ dryRun = false } = {}) {
    const migrate = () => {
      const report = { assigned: 0, unresolved: 0, already: 0 };
      for (const task of this.list()) {
        if (task.project?.id) { report.already++; continue; }
        const project = this.resolveProject(task);
        if (!project) { report.unresolved++; continue; }
        report.assigned++;
        if (!dryRun) {
          task.project = project; this.saveTask(task);
          this.event(task.id, null, 'task.project_assigned', { project });
        }
      }
      return report;
    };
    return dryRun ? migrate() : this.transaction(migrate);
  }
  cancel(taskId, reason = 'Cancelado por el usuario') {
    return this.transaction(() => {
      const task = this.task(taskId);
      if (!['ready', 'blocked'].includes(task.status)) throw new Error('Una ejecución activa se cancela con Ctrl+C en su terminal; una tarea completada conserva su resultado');
      task.status = 'cancelled'; task.reason = reason; this.saveTask(task);
      this.event(taskId, null, 'task.cancelled', { reason: task.reason });
      return task;
    });
  }
  // Amplía maxTokens/maxTurns/maxTools de una tarea detenida sin tocar el resto del contrato.
  // Todos los campos pedidos se validan antes de mutar (atómico), solo crecen, exigen motivo
  // y dejan historial con el consumo observado del intento previo. No altera runs ni evidencias.
  // `expected` conserva su semántica histórica (límite de tokens esperado);
  // `expectedRevision` compara la revisión del contrato y sirve para cualquier combinación.
  amendBudget(taskId, { maxTokens, maxTurns, maxTools, reason, expected, expectedRevision } = {}) {
    const requested = [['maxTokens', maxTokens, 100000000], ['maxTurns', maxTurns, null], ['maxTools', maxTools, null]].filter(([, value]) => value !== undefined);
    if (!requested.length) throw new Error('Indica al menos un límite a ampliar: maxTokens, maxTurns o maxTools');
    for (const [field, value, max] of requested) {
      if (!Number.isSafeInteger(value) || value < 1 || (max !== null && value > max)) throw new Error(max === null ? `${field} debe ser un entero positivo` : `${field} debe estar entre 1 y ${max}`);
    }
    if (typeof reason !== 'string' || !reason.trim()) throw new Error('Se requiere un motivo (--reason)');
    if (expected !== undefined && maxTokens === undefined) throw new Error('--revision compara el límite de tokens esperado y requiere --max-tokens; usa --contract-revision para la revisión del contrato');
    if (expectedRevision !== undefined && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1)) throw new Error('--contract-revision debe ser un entero positivo');
    return this.transaction(() => {
      const task = this.task(taskId);
      if (!['ready', 'blocked'].includes(task.status)) throw new Error(`Solo se amplía el presupuesto de una tarea ready o blocked, no ${task.status}`);
      if (task.parentTaskId) throw new Error('El presupuesto de un hijo forma parte del plan aprobado de su card; amplía el de la card');
      const fromRevision = task.contractRevision ?? 1;
      if (expectedRevision !== undefined && expectedRevision !== fromRevision) throw new Error(`Revisión concurrente: la revisión vigente es ${fromRevision}, no ${expectedRevision}`);
      const ceiling = budgetCeiling(Boolean(task.contract.coordination));
      const budget = task.contract.budget;
      const changes = requested.map(([field, to]) => {
        const from = budget[field] ?? null;
        if (field === 'maxTokens' && expected !== undefined && expected !== from) throw new Error(`El límite vigente es ${from}, no ${expected}`);
        if (field !== 'maxTokens' && to > ceiling[field]) throw new Error(`${field} debe estar entre 1 y ${ceiling[field]}`);
        if (from !== null && to <= from) throw new Error(`El nuevo límite de ${field} debe superar el vigente (${from})`);
        return { field, from, to };
      });
      const previous = task.latestRun ? this.run(task.latestRun) : null;
      for (const { field, to } of changes) budget[field] = to;
      task.contractRevision = fromRevision + 1;
      const tokens = changes.find(change => change.field === 'maxTokens');
      const entry = { at: now(), ...(tokens ? { from: tokens.from, to: tokens.to } : {}), changes, fromRevision, toRevision: task.contractRevision, reason: reason.trim(), afterRun: task.latestRun ?? null,
        tokensSpent: previous?.tokensSpent ?? null, observed: previous ? { turns: previous.turns ?? 0, tools: previous.tools ?? 0, tokensSpent: previous.tokensSpent ?? null } : null };
      task.budgetHistory = [...(task.budgetHistory ?? []), entry];
      this.saveTask(task); this.event(taskId, null, 'task.budget_amended', entry);
      return task;
    });
  }
  async revise(taskId, input, { expectedRevision, reason } = {}) {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) throw new Error('Se requiere --revision con la revisión vigente del contrato');
    if (typeof reason !== 'string' || !reason.trim()) throw new Error('Se requiere un motivo (--reason)');
    input = structuredClone(input);
    const spec = contract(input);
    const { errors, warnings } = await lintContract(input, spec);
    if (errors.length) throw new Error(`Admisión de contrato:\n${errors.join('\n')}`);
    const project = projectIdentity(spec.workspace);
    const engines = await enginePolicy(spec.workspace);
    return this.transaction(() => {
      const task = this.task(taskId);
      const revision = task.contractRevision ?? 1;
      if (revision !== expectedRevision) throw new Error(`Revisión concurrente: la revisión vigente es ${revision}, no ${expectedRevision}`);
      if (task.contract.lane !== 'direct' || task.parentTaskId || this.list().some(other => other.parentTaskId === taskId)) throw new Error('revise requiere una tarea direct sin padre ni hijos');
      if (!['ready', 'blocked'].includes(task.status)) throw new Error(`revise requiere una tarea inactiva ready o blocked, no ${task.status}`);
      if (task.project?.id && task.project.id !== project.id) throw new Error('La identidad del proyecto cambió');
      if (this.db.prepare('SELECT 1 FROM leases WHERE workspace=?').get(project.root)) throw new Error('Hay un intento activo o en recuperación en el workspace');
      const runs = this.db.prepare('SELECT document FROM runs WHERE task_id=?').all(taskId).map(parse);
      if (runs.some(run => ['running', 'recovering'].includes(run.status) || this.db.prepare('SELECT 1 FROM leases WHERE run_id=?').get(run.id))) throw new Error('Hay un intento activo o en recuperación');
      for (const key of new Set([...Object.keys(task.contract), ...Object.keys(spec)])) {
        if (!['scope', 'checks', 'dependencies', 'model', 'variant'].includes(key) && JSON.stringify(task.contract[key]) !== JSON.stringify(spec[key])) throw new Error(`revise solo modifica scope, checks, dependencies, model y variant; campo distinto: ${key}`);
      }
      if (JSON.stringify(task.contract) === JSON.stringify(spec)) throw new Error('La revisión no contiene cambios');
      if (task.contract.model !== spec.model || task.contract.variant !== spec.variant) {
        if (!spec.model || !engines.includes(spec.model.split('/')[0])) throw new Error('engine_not_enabled: revise requiere un model explícito con proveedor autorizado por engines en phantom.policy.json');
      }
      const visiting = new Set(), visited = new Set();
      const visit = taskId => {
        if (visiting.has(taskId)) throw new Error('Ciclo en las dependencias');
        if (visited.has(taskId)) return;
        const dependencies = taskId === task.id ? spec.dependencies : this.task(taskId).contract.dependencies;
        visiting.add(taskId); dependencies.forEach(visit); visiting.delete(taskId); visited.add(taskId);
      };
      visit(task.id);
      const entry = { at: now(), fromRevision: revision, toRevision: revision + 1, reason: reason.trim(), afterRun: task.latestRun, before: task.contract, after: spec };
      task.contract = spec; task.contractRevision = revision + 1;
      task.contractHistory = [...(task.contractHistory ?? []), entry];
      task.admission = null; task.admissionWarnings = warnings;
      this.saveTask(task); this.event(taskId, null, 'task.contract_revised', entry);
      return task;
    });
  }
  run(runId) {
    const run = parse(this.db.prepare('SELECT document FROM runs WHERE id=?').get(runId));
    if (!run) throw new Error(`Intento desconocido: ${runId}`);
    return run;
  }
  saveTask(task) {
    task.updatedAt = now();
    if (task.status !== 'blocked') { delete task.cause; delete task.waiting; delete task.next; }
    this.db.prepare('UPDATE tasks SET document=? WHERE id=?').run(JSON.stringify(task), task.id);
  }
  saveRun(run) { this.db.prepare('UPDATE runs SET document=? WHERE id=?').run(JSON.stringify(run), run.id); }
  blockAdmission(taskId, reason) {
    return this.transaction(() => {
      const task = this.task(taskId);
      if (!['ready', 'blocked'].includes(task.status)) throw new Error(`No se puede cambiar la admisión de una tarea ${task.status}`);
      const found = classifyBlock(reason), cause = found === 'unknown' ? 'contract' : found;
      task.status = 'blocked'; task.reason = reason; task.cause = cause; task.admission = { status: 'blocked', at: now(), reason };
      const wait = parseLimitWait(reason);
      if (wait) task.waiting = { ...wait, since: task.admission.at }; else delete task.waiting;
      this.saveTask(task); this.event(taskId, null, 'task.admission_blocked', { ...task.admission, cause });
      return task;
    });
  }
  begin(taskId, base, workspace, { recoveryOf, expectedRevision } = {}) {
    return this.transaction(() => {
      const task = this.task(taskId);
      if (!['ready', 'blocked'].includes(task.status)) throw new Error(`La tarea está ${task.status}`);
      if (expectedRevision !== undefined && expectedRevision !== (task.contractRevision ?? 1)) throw new Error('El contrato cambió durante la admisión; vuelve a iniciar');
      let recovered;
      if (recoveryOf) {
        recovered = this.run(recoveryOf);
        if ((recovered.contractRevision ?? 1) !== (task.contractRevision ?? 1)) throw new Error('La revisión del contrato cambió; se requiere un nuevo intento, no verify');
        if (task.latestRun !== recoveryOf || recovered.taskId !== task.id || !this.reconciliationOrigin(recoveryOf)) throw new Error('La verificación requiere una cadena de intentos reconciliada');
        if ((recovered.children ?? []).some(c => this.task(c.taskId).status !== 'completed')) throw new Error('La card conserva hijos incompletos; revisa sus entregas o inicia un nuevo intento');
      }
      if (task.contract.lane === 'coordinated' && !task.contract.coordination) throw new Error('La etapa 3 requiere un plan coordination con contratos de hijos');
      if (task.parentRunId) {
        const parent = this.active(task.parentRunId);
        if (parent.task.status !== 'running') throw new Error('El padre ya no admite hijos');
      }
      for (const dep of task.contract.dependencies) if (this.task(dep).status !== 'completed') throw new Error(`Dependencia pendiente: ${dep}`);
      const run = { id: id('run'), taskId, contractRevision: task.contractRevision ?? 1, contract: task.contract, status: 'running', pid: process.pid, owner: processIdentity(), startedAt: now(), endedAt: null, workspace, sessionId: null, turns: 0, tools: 0, base, evidence: [], usage: null, processes: [] };
      if (recoveryOf) { run.mode = 'verification'; run.recoveryOf = recoveryOf; }
      if (recoveryOf && recovered.children) run.reusedChildrenOf = recovered.reusedChildrenOf ?? recoveryOf;
      if (task.parentRunId) run.parentRunId = task.parentRunId;
      if (task.contract.coordination) run.children = recovered?.children ?? [];
      this.db.prepare('INSERT INTO runs VALUES (?,?,?)').run(run.id, taskId, JSON.stringify(run));
      try { this.db.prepare('INSERT INTO leases VALUES (?,?)').run(workspace, run.id); }
      catch { throw new Error('Hay un intento sin resolver en este workspace; revisa su registro antes de iniciar otro'); }
      task.status = 'running'; task.latestRun = run.id; task.reason = null; task.admission = null;
      this.saveTask(task);
      this.event(taskId, run.id, 'run.started', { base, workspace });
      return run;
    });
  }
  active(runId) {
    const run = this.run(runId);
    const task = this.task(run.taskId);
    if (run.status !== 'running' || task.latestRun !== runId || !['running', 'verifying'].includes(task.status)) throw new Error('Intento terminado o sustituido');
    return { run, task };
  }
  patchRun(runId, patch) {
    this.transaction(() => { const { run } = this.active(runId); Object.assign(run, patch); this.saveRun(run); });
  }
  reserveProcess(runId, kind, directory) {
    return this.transaction(() => {
      const { run, task } = this.active(runId);
      const processId = id('process'), record = { protocol: 1, id: processId, nonce: randomUUID(), kind, state: 'intended', authorized: false, identity: null, journal: path.join(directory, `${processId}.json`) };
      run.processes ??= []; run.processes.push(record); this.saveRun(run);
      this.event(task.id, runId, 'process.intended', record); return record;
    });
  }
  processPrepared(runId, processId, identity) {
    this.transaction(() => {
      const { run, task } = this.active(runId), record = run.processes.find(p => p.id === processId);
      if (!record || record.state !== 'intended' || identity.group !== identity.pid || identity.session !== identity.pid) throw new Error('Identidad de grupo inválida o proceso duplicado');
      Object.assign(record, { identity, state: 'prepared' }); this.saveRun(run); this.event(task.id, runId, 'process.prepared', { id: processId, identity });
    });
  }
  processAuthorized(runId, processId) {
    this.transaction(() => {
      const { run, task } = this.active(runId), record = run.processes.find(p => p.id === processId);
      if (!record || record.state !== 'prepared') throw new Error('Proceso no preparado');
      Object.assign(record, { state: 'running', authorized: true }); this.saveRun(run); this.event(task.id, runId, 'process.authorized', { id: processId });
    });
  }
  processExited(runId, processId, outcome) {
    this.transaction(() => {
      const { run, task } = this.active(runId), record = run.processes.find(p => p.id === processId);
      if (!record) throw new Error('Proceso desconocido');
      Object.assign(record, { state: 'exited', endedAt: now(), outcome, quiet: outcome.quiet === true }); this.saveRun(run);
      this.event(task.id, runId, 'process.exited', { id: processId, ...outcome });
    });
  }
  skillContext(runId, type, data, context) {
    this.transaction(() => {
      const { run, task } = this.active(runId);
      const references = { project: context.project, actions: context.actions, required: context.required, references: context.references,
        resources: context.resources.filter(r => r.delivered).map(r => ({ ref: r.ref, name: r.name, sha256: r.sha256 })), bytes: context.bytes, maxBytes: context.maxBytes };
      run.skills = references; task.skillContext = { runId, ...references };
      this.saveRun(run); this.saveTask(task); this.event(task.id, runId, type, data);
    });
  }
  aggregateTokenLimit(runId) {
    const run = this.run(runId);
    if (!run.parentRunId) return null;
    const parent = this.run(run.parentRunId);
    return this.task(parent.taskId).contract.budget.maxTokens ?? null;
  }
  chargeTokens(runId, spent) {
    if (!Number.isSafeInteger(spent) || spent < 0) throw new Error('Consumo de tokens no medible');
    return this.transaction(() => {
      const { run } = this.active(runId);
      run.tokensSpent = spent;
      this.saveRun(run);
      let aggregate = null, aggregateLimit = null;
      if (run.parentRunId) {
        const parent = this.active(run.parentRunId);
        parent.run.childTokens = { ...parent.run.childTokens, [run.id]: spent };
        this.saveRun(parent.run);
        aggregate = Object.values(parent.run.childTokens).reduce((sum, value) => sum + value, 0);
        aggregateLimit = parent.task.contract.budget.maxTokens ?? null;
      }
      return { spent, aggregate, aggregateLimit };
    });
  }
  consume(runId, kind) {
    return this.transaction(() => {
      const { run, task } = this.active(runId);
      if (run.mode === 'verification') throw new Error('La reconciliación solo admite checks, no modelos ni herramientas');
      if (task.status !== 'running') throw new Error('La ejecución está en verificación');
      const field = kind === 'model' ? 'turns' : 'tools';
      const charged = [{ run, task }];
      if (run.parentRunId) charged.push(this.active(run.parentRunId));
      for (const entry of charged) {
        if (entry.task.status !== 'running') throw new Error('El padre ya no admite efectos de hijos');
        if (Date.now() - Date.parse(entry.run.startedAt) >= entry.task.contract.budget.timeoutMs) throw new Error('Presupuesto de tiempo agotado');
        const limit = kind === 'model' ? entry.task.contract.budget.maxTurns : entry.task.contract.budget.maxTools;
        if (entry.run[field] >= limit) throw new Error(`Presupuesto ${entry === charged[0] ? 'local' : 'agregado'} de ${field} agotado`);
      }
      for (const entry of charged) { entry.run[field]++; this.saveRun(entry.run); }
    });
  }
  phase(runId, status) {
    if (!['running', 'verifying'].includes(status)) throw new Error('Transición no permitida');
    this.transaction(() => { const { task } = this.active(runId); task.status = status; this.saveTask(task); this.event(task.id, runId, `task.${status}`); });
  }
  evidence(runId, item) {
    this.transaction(() => { const { run } = this.active(runId); run.evidence.push(item); this.saveRun(run); this.event(run.taskId, runId, 'verification.recorded', item); });
  }
  finish(runId, status, reason, result = {}) {
    if (!['completed', 'blocked', 'cancelled'].includes(status)) throw new Error('Desenlace inválido');
    return this.transaction(() => {
      const { run, task } = this.active(runId);
      // Un judge ligero proporcional (judge.auto) omitido por tamaño sobre este mismo artefacto equivale a no exigir veredicto.
      const skippedBySize = task.contract.judge?.auto && !run.judge && run.judgeSkipped?.reason === 'below_threshold' && run.judgeSkipped.snapshot === result.snapshot;
      if (status === 'completed' && task.contract.judge && !skippedBySize && (run.judge?.passed !== true || run.judge.snapshot !== result.snapshot)) throw new Error('judge_required: falta un veredicto vigente del judge para el artefacto final');
      if ((run.processes ?? []).some(p => p.state !== 'exited' || !p.quiet)) throw new Error('Hay procesos sin resolver; conserva el lease y usa recover tras detener el controlador');
      if (run.children) {
        const children = run.children.map(c => this.task(c.taskId));
        if (children.some(c => ['ready', 'running', 'verifying', 'recovering'].includes(c.status))) throw new Error('Resuelve los hijos pendientes antes de cerrar el padre');
        if (status === 'completed') {
          const receipts = run.evidence.at(-1)?.children ?? [];
          if (children.length !== task.contract.coordination.children.length || receipts.length !== children.length || new Set(receipts.map(r => r.taskId)).size !== children.length || children.some(c => {
            const proof = receipts.find(r => r.taskId === c.id);
            return c.status !== 'completed' || !proof || proof.runId !== c.latestRun || proof.snapshot !== this.run(c.latestRun).result.snapshot;
          })) throw new Error('Falta evidencia vigente de todas las entregas hijas');
          const final = run.evidence.at(-1);
          if (final.stage !== 'publication' || final.workspace !== run.workspace) throw new Error('Falta verificación sobre el workspace publicado');
        }
      }
      if (status === 'completed') {
        const proof = run.evidence.at(-1);
        if (task.status !== 'verifying' || !proof?.passed || proof.snapshot !== result.snapshot) throw new Error('Falta evidencia vigente para completar');
      }
      run.status = status === 'blocked' ? 'failed' : status;
      run.endedAt = now(); run.reason = reason; Object.assign(run, { result });
      task.status = status; task.reason = reason;
      const cause = status === 'blocked' ? classifyBlock(reason) : undefined;
      const next = cause ? nextStep(cause, task, reason) : undefined;
      if (cause) { task.cause = cause; run.cause = cause; task.next = next; run.next = next; }
      const wait = status === 'blocked' ? parseLimitWait(reason) : null;
      if (wait) task.waiting = { ...wait, since: now() }; else delete task.waiting;
      this.saveRun(run); this.saveTask(task);
      this.db.prepare('DELETE FROM leases WHERE run_id=?').run(runId);
      this.event(task.id, runId, `task.${status}`, { reason, result, ...(cause ? { cause, next } : {}) });
      if (status === 'completed' && task.supersedes) {
        const old = this.task(task.supersedes);
        if (['blocked', 'cancelled'].includes(old.status)) {
          old.status = 'superseded'; old.supersededBy = task.id; this.saveTask(old);
          this.event(old.id, null, 'task.superseded', { supersededBy: task.id });
        }
      }
      return task;
    });
  }
  events(taskId) {
    this.task(taskId);
    return this.db.prepare('SELECT * FROM events WHERE task_id=? ORDER BY seq').all(taskId).map(e => ({ ...e, data: JSON.parse(e.data) }));
  }
  // Lectura incremental del diario (sin efectos). Solo ve filas ya confirmadas: los escritores
  // serializan con BEGIN IMMEDIATE, así que el orden por seq coincide con el orden de commit y
  // un lector que avanza por seq nunca se salta una fila que se confirme después.
  eventHead() { return this.db.prepare('SELECT COALESCE(MAX(seq),0) AS head FROM events').get().head; }
  // Hasta `limit` filas con seq > after, en orden. `data` se devuelve como texto JSON sin interpretar.
  eventsAfter(after, limit = 500) {
    if (!Number.isSafeInteger(after) || after < 0 || !Number.isSafeInteger(limit) || limit < 1) throw new Error('Lectura de eventos inválida');
    return this.db.prepare('SELECT seq, task_id AS taskId, run_id AS runId, at, type, data FROM events WHERE seq>? ORDER BY seq LIMIT ?').all(after, Math.min(limit, 1000));
  }
  // Parentesco y proyecto de una tarea; undefined si no existe. No muta nada.
  taskLineage(taskId) {
    const row = this.db.prepare('SELECT document FROM tasks WHERE id=?').get(taskId);
    if (!row) return undefined;
    const task = parse(row);
    return { id: task.id, parentTaskId: task.parentTaskId ?? null, projectId: (task.project?.id ?? this.resolveProject(task)?.id) ?? null };
  }
  recoveryTree(taskId) {
    let task = this.task(taskId);
    if (task.parentRunId) {
      const parent = this.run(task.parentRunId), owner = this.task(parent.taskId);
      if (owner.latestRun !== parent.id) throw new Error('El hijo pertenece a un intento anterior; consulta su padre y evidencia');
      task = owner;
    }
    if (!task.latestRun) return { task, run: null, members: [] };
    const run = this.run(task.latestRun), members = [{ task, run }];
    for (const link of run.children ?? []) {
      const child = this.task(link.taskId);
      // Un hijo reutilizado conserva su intento productor original; su enlace lo declara y el hijo no se reescribe.
      if (child.parentRunId !== (link.reusedFrom?.parentRunId ?? run.reusedChildrenOf ?? run.id)) throw new Error('Relación padre/hijo inconsistente');
      if (link.reusedFrom && (child.parentTaskId !== task.id || child.latestRun !== link.reusedFrom.runId)) throw new Error('Relación padre/hijo inconsistente');
      members.push({ task: child, run: child.latestRun ? this.run(child.latestRun) : null });
    }
    return { task, run, members };
  }
  reconciliationOrigin(runId) {
    const seen = new Set(); let run = this.run(runId); const taskId = run.taskId;
    while (!seen.has(run.id) && run.taskId === taskId) {
      seen.add(run.id);
      if (run.recovery?.state === 'reconciled') return run;
      if (run.mode !== 'verification' || run.status !== 'failed' || !run.recoveryOf) return null;
      run = this.run(run.recoveryOf);
    }
    return null;
  }
  claimRecovery(taskId, expectedRun, expectedClaim) {
    return this.transaction(() => {
      const tree = this.recoveryTree(taskId);
      if (tree.run?.id !== expectedRun || (tree.run.recovery?.id ?? null) !== expectedClaim) throw new Error('La recuperación cambió; vuelve a consultar el estado');
      if (!['running', 'recovering'].includes(tree.run.status)) throw new Error('El intento ya terminó');
      if (tree.run.recovery && tree.run.recovery.state !== 'unresolved' && !['gone', 'reused'].includes(processStatus(tree.run.recovery.owner).status)) throw new Error('Otra recuperación sigue activa o no se puede identificar');
      for (const member of tree.members) if (member.run && ['running', 'recovering'].includes(member.run.status)) {
        const state = processStatus(member.run.owner);
        if (!['gone', 'reused'].includes(state.status)) throw new Error(`No se toma un controlador activo o no identificado: ${member.task.id} (${state.status})`);
      }
      const recovery = { id: id('recovery'), owner: processIdentity(), state: 'observing', startedAt: now(), previous: expectedClaim };
      for (const member of tree.members) if (member.run && ['running', 'recovering'].includes(member.run.status)) {
        member.run.status = 'recovering'; member.run.recovery = { ...recovery, rootRunId: tree.run.id };
        member.task.status = 'recovering'; this.saveRun(member.run); this.saveTask(member.task);
        this.event(member.task.id, member.run.id, 'recovery.claimed', member.run.recovery);
      }
      return { ...recovery, rootRunId: tree.run.id, taskId: tree.task.id };
    });
  }
  releaseRecovery(taskId, claimId, file, reason) {
    this.transaction(() => {
      const tree = this.recoveryTree(taskId);
      if (tree.run?.recovery?.id !== claimId || tree.run.status !== 'recovering') throw new Error('Recuperación sustituida');
      for (const { task, run } of tree.members) if (run?.status === 'recovering' && run.recovery?.id === claimId) {
        run.recovery = { ...run.recovery, state: 'unresolved', file, reason, releasedAt: now() };
        this.saveRun(run); this.event(task.id, run.id, 'recovery.unresolved', { claimId, file, reason });
      }
    });
  }
  /** Causa y siguiente paso de un bloqueo que no pasa por finish (recuperación): los mismos campos que deja finish. */
  blockCause(task, run) {
    const cause = classifyBlock(run.reason), next = nextStep(cause, task, run.reason);
    task.cause = cause; run.cause = cause; task.next = next; run.next = next;
  }
  abandonRecovery(taskId, claimId, reports, file) {
    return this.transaction(() => {
      const tree = this.recoveryTree(taskId);
      if (tree.run?.recovery?.id !== claimId || tree.run.status !== 'recovering') throw new Error('Recuperación sustituida o terminada');
      for (const { task, run } of [...tree.members].reverse()) {
        if (!run && task.status === 'ready') {
          task.status = 'cancelled'; task.reason = 'No iniciado: controlador padre interrumpido'; this.saveTask(task);
          this.event(task.id, null, 'task.cancelled', { reason: task.reason, recovery: claimId }); continue;
        }
        if (!run || !['running', 'recovering'].includes(run.status)) continue;
        if (run.status !== 'recovering' || run.recovery?.id !== claimId) throw new Error('Un hijo tiene otra recuperación');
        if (!['gone', 'reused'].includes(processStatus(run.owner).status)) throw new Error(`No se toma un controlador activo o no identificado: ${task.id}`);
        const report = reports.find(r => r.runId === run.id);
        if (!report?.quiet || report.workspace?.path !== run.workspace || report.workspace.exists !== false || report.workspace.error !== 'ENOENT'
          || !Array.isArray(run.processes) || run.processes.some(p => !report.processes?.some(observed => observed.id === p.id && observed.quiet))) throw new Error('Falta quiescencia o ausencia del workspace para abandonar');
        try {
          lstatSync(run.workspace);
          throw new Error(`El workspace de ${task.id} existe; usa recover normal (sin --abandon)`);
        } catch (error) { if (error.code !== 'ENOENT') throw error; }
        run.status = 'interrupted'; run.endedAt = now(); run.reason = 'Workspace desaparecido; sin evidencia observable';
        run.recovery = { ...run.recovery, state: 'abandoned', endedAt: now(), file };
        for (const entry of run.processes) {
          const observed = report.processes.find(p => p.id === entry.id);
          Object.assign(entry, { state: 'exited', quiet: true, recovered: true, outcome: observed });
        }
        run.result = { artifacts: run.artifacts, recovery: file, workspace: report.workspace };
        task.status = 'blocked'; task.reason = run.reason;
        this.blockCause(task, run);
        this.saveRun(run); this.saveTask(task);
        this.db.prepare('DELETE FROM leases WHERE run_id=?').run(run.id);
        this.event(task.id, run.id, 'recovery.abandoned', { file, reason: run.reason, workspace: report.workspace, processes: report.processes, unconfirmedActions: report.unconfirmedActions });
      }
      return this.task(tree.task.id);
    });
  }
  finishRecovery(taskId, claimId, reports, file) {
    return this.transaction(() => {
      const tree = this.recoveryTree(taskId);
      if (tree.run?.recovery?.id !== claimId || tree.run.status !== 'recovering') throw new Error('Recuperación sustituida o terminada');
      for (const member of [...tree.members].reverse()) {
        if (!member.run && member.task.status === 'ready') {
          member.task.status = 'cancelled'; member.task.reason = 'No iniciado: controlador padre interrumpido'; this.saveTask(member.task);
          this.event(member.task.id, null, 'task.cancelled', { reason: member.task.reason, recovery: claimId }); continue;
        }
        if (member.run?.status !== 'recovering') continue;
        if (member.run.recovery?.id !== claimId) throw new Error('Un hijo tiene otra recuperación');
        const report = reports.find(r => r.runId === member.run.id);
        if (!report?.quiet || !report.snapshot || (member.run.processes ?? []).some(p => !report.processes?.some(observed => observed.id === p.id && observed.quiet))) throw new Error('Falta quiescencia o snapshot para reconciliar');
        member.run.status = 'interrupted'; member.run.endedAt = now(); member.run.reason = 'Controlador interrumpido; efectos observados sin repetir acciones';
        member.run.recovery = { ...member.run.recovery, state: 'reconciled', endedAt: now(), file, snapshot: report.snapshot.hash };
        for (const entry of member.run.processes ?? []) {
          const observed = report.processes.find(p => p.id === entry.id);
          Object.assign(entry, { state: 'exited', quiet: true, recovered: true, outcome: observed });
        }
        member.run.result = { artifacts: member.run.artifacts, recovery: file, observedSnapshot: report.snapshot.hash, changed: report.changed, patch: report.patch };
        member.task.status = 'blocked'; member.task.reason = member.run.reason;
        this.blockCause(member.task, member.run);
        this.saveRun(member.run); this.saveTask(member.task);
        this.db.prepare('DELETE FROM leases WHERE run_id=?').run(member.run.id);
        this.event(member.task.id, member.run.id, 'recovery.reconciled', { file, snapshot: report.snapshot.hash, changed: report.changed, unconfirmedActions: report.unconfirmedActions });
      }
      return this.task(tree.task.id);
    });
  }
}
