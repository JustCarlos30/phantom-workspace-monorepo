/**
 * Contexto: lo que sabe cada proyecto (memoria), lo que sabe hacer (skills) y lo que tiene escrito y nadie lee
 * (documentos). Modelo puro, sin React. Estado: alpha.
 *
 * Forma leída de los datos reales (2026-12-04, solo lectura):
 * - memoria: `phantom memory-list --workspace RUTA --json` (un array de registros) y
 *   `phantom memory-history ID --workspace RUTA --json` (revisiones con `reason`). `MemoryRecord` copia sus
 *   nombres de campo; lo que falta en Phantom va marcado como PROPUESTA;
 * - skills: `phantom skill-list --global --json` y `--workspace RUTA` (`ref`, `actions`, `state`), los
 *   `skill.json` de las skills de la app, el toolkit del harness y `~/.claude/skills` (sin versión);
 * - documentos: los `.md` del repositorio y quién los nombra en alguna skill o instrucción de arranque.
 */

/* ---------- Memoria ---------- */

/** Tipos que Phantom ya admite (`kind`). `hypothesis` existe en la skill `phantom-memory`, aunque hoy no hay ninguna. */
export type PhantomMemoryKind = 'decision' | 'fact' | 'rule' | 'hypothesis';
/** PROPUESTA: los que pide Carlos para documentar lo que hoy no se documenta. Phantom no los acepta todavía. */
export type ProposedMemoryKind = 'bug' | 'incident' | 'process' | 'flow';
export type MemoryKind = PhantomMemoryKind | ProposedMemoryKind;

export const MEMORY_KINDS: readonly MemoryKind[] = ['decision', 'rule', 'fact', 'hypothesis', 'bug', 'incident', 'process', 'flow'];
export const PROPOSED_KINDS: ReadonlySet<MemoryKind> = new Set<MemoryKind>(['bug', 'incident', 'process', 'flow']);

export const MEMORY_KIND_LABEL: Record<MemoryKind, string> = {
  decision: 'Decisión',
  rule: 'Regla',
  fact: 'Hecho',
  hypothesis: 'Hipótesis',
  bug: 'Bug',
  incident: 'Incidente',
  process: 'Proceso',
  flow: 'Flujo',
};

/** Lo que significa cada tipo, en una línea: va en la ayuda del filtro y en el estado vacío. */
export const MEMORY_KIND_HINT: Record<MemoryKind, string> = {
  decision: 'Lo que Carlos decidió, con su motivo y alcance.',
  rule: 'Cómo se trabaja aquí, dicho por Carlos.',
  fact: 'Lo observado en el repositorio, con sus fuentes.',
  hypothesis: 'Una sospecha y cómo comprobarla.',
  bug: 'Un fallo, cómo se reproduce y si sigue abierto.',
  incident: 'Lo que salió mal, por qué y qué regla dejó.',
  process: 'Los pasos para hacer algo que se repite.',
  flow: 'Por dónde pasa algo de punta a punta.',
};

/** `validity.status`. `current` puede traer `changedEvidence` (ver `freshness`). */
export type MemoryValidityStatus = 'current' | 'stale' | 'retired';

export interface ChangedEvidence {
  path: string;
  /** `hash_changed` o el error de lectura (`ENOENT: …`) tal cual lo da Phantom. */
  reason: string;
}

export interface MemoryEvidence {
  /** Relativa a la raíz del proyecto. */
  path: string;
  observedAt: string;
}

export interface MemoryRecord {
  id: string;
  key: string;
  kind: MemoryKind;
  title: string;
  /** Archivo o carpeta a la que aplica; `.` es todo el proyecto. */
  scope: string;
  /** `project`: la ven todos los worktrees del proyecto; `workspace`: solo el worktree que la escribió. */
  space: 'project' | 'workspace';
  revision: number;
  state: 'active' | 'retired';
  validity: { status: MemoryValidityStatus; changedEvidence?: ChangedEvidence[] };
  evidence: MemoryEvidence[];
  /** Hoy siempre `local_operator`: la escribió el operador desde una terminal. */
  origin: { kind: string; declared: boolean };
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  /**
   * PROPUESTA: de qué tarea, sesión o conversación salió. Phantom no lo guarda; mientras tanto, el cuerpo a
   * veces nombra la tarea (`task_…`) y se lee de ahí (`bodyTasks`).
   */
  source?: MemorySource;
  /** Las `task_…` que nombra el cuerpo. Se sacan al leer, el cuerpo no se trae. */
  bodyTasks?: string[];
  /** `memory-history`: se pide al abrir la entrada. */
  history?: MemoryRevision[];
}

export type MemorySource =
  | { kind: 'task'; id: string; title?: string }
  | { kind: 'session'; id: string; title?: string }
  | { kind: 'chat'; title: string };

export interface MemoryRevision {
  revision: number;
  /** `created` o el motivo escrito al corregir o retirar. */
  reason: string;
  at: string;
  title: string;
}

/**
 * PROPUESTA: lo que una sesión propone guardar al cerrar (`memory.consolidate`) y aún no está en Phantom. La skill
 * ya pide esta forma (tipo, ámbito, clave, motivo, evidencia y un ejemplo de recuperación), pero hoy se queda en
 * el informe del hijo: nadie la guarda ni la enseña.
 */
export interface MemoryProposal {
  id: string;
  op: 'add' | 'edit' | 'retire';
  kind: MemoryKind;
  key: string;
  title: string;
  scope: string;
  reason: string;
  /** Rutas del repo que la sostienen. */
  evidence: string[];
  /** La tarea futura y la consulta que la recuperarían. */
  recall?: string;
  /** En `edit` y `retire`: la entrada que cambia y su revisión esperada. */
  target?: { id: string; revision: number };
  from: MemorySource;
  proposedAt: string;
}

export type Freshness = 'current' | 'changed' | 'missing' | 'retired';

/**
 * Cómo está la entrada, leído de su evidencia y no solo del estado: Phantom deja `current` una entrada cuya fuente
 * ya no existe (`design-system-v3-fase-1`, ENOENT), y eso no se puede pintar como vigente.
 */
export function freshness(record: MemoryRecord): Freshness {
  if (record.state === 'retired' || record.validity.status === 'retired') return 'retired';
  const changed = record.validity.changedEvidence ?? [];
  if (changed.some((item) => item.reason !== 'hash_changed')) return 'missing';
  if (record.validity.status === 'stale' || changed.length) return 'changed';
  return 'current';
}

export const FRESHNESS_LABEL: Record<Freshness, string> = {
  current: 'Vigente',
  changed: 'Su fuente cambió',
  missing: 'Su fuente no está',
  retired: 'Retirada',
};

/** De dónde salió: lo guardado o, si no, la primera tarea que nombra el cuerpo. */
export function sourceOf(record: MemoryRecord): MemorySource | undefined {
  if (record.source) return record.source;
  const task = record.bodyTasks?.[0];
  return task ? { kind: 'task', id: task } : undefined;
}

export function sourceLabel(source: MemorySource): string {
  if (source.kind === 'chat') return source.title;
  const word = source.kind === 'task' ? 'Tarea' : 'Sesión';
  return source.title ? `${word} «${source.title}»` : `${word} ${source.id}`;
}

/* ---------- Skills ---------- */

/** Por dónde llega una skill a un agente (INVENTARIO §12). */
export type SkillOrigin = 'toolkit' | 'catalog' | 'app' | 'claude' | 'project';

export const SKILL_ORIGINS: readonly SkillOrigin[] = ['toolkit', 'catalog', 'app', 'project', 'claude'];

export const SKILL_ORIGIN_LABEL: Record<SkillOrigin, string> = {
  toolkit: 'Toolkit del harness',
  catalog: 'Catálogo central',
  app: 'Skills de la app',
  project: 'Del proyecto',
  claude: 'Claude Code',
};

export const SKILL_ORIGIN_HINT: Record<SkillOrigin, string> = {
  toolkit: 'harness_engineer/toolkit. Cualquier agente las resuelve por el MCP phantom.',
  catalog: 'phantom skill-list --global. Versiones publicadas e inmutables, en todos los proyectos.',
  app: 'phantom-workspace/skills. Llegan a cada terminal que abre la app.',
  project: 'phantom skill-list --workspace. Publicadas solo para un proyecto.',
  claude: '~/.claude/skills. Solo las ve Claude Code, sin versión.',
};

export interface SkillEntry {
  /** El nombre con el que se resuelve (`phantom-card`, `impeccable`). */
  id: string;
  origin: SkillOrigin;
  /** Sin versión: las de Claude Code. */
  version?: string;
  actions: string[];
  /** `published`: en Phantom, inmutable; `local`: un archivo que nadie publicó; `retired`: bloqueada. */
  state: 'published' | 'local' | 'retired';
  description?: string;
  /** Solo en `project`. */
  project?: string;
  /** Para comparar copias sin versión (Claude Code contra el toolkit): líneas de su SKILL.md. */
  lines?: number;
  /** Las que agrupa un plugin (superset) o un paquete sincronizado (anthropic-skills). */
  bundle?: { name: string; count: number };
}

export type SkillConflictKind = 'version' | 'unpublished' | 'diverged' | 'duplicate' | 'action';

export interface SkillConflict {
  kind: SkillConflictKind;
  /** La skill o, en `action`, la acción que dos skills reclaman. */
  subject: string;
  entries: SkillEntry[];
  text: string;
}

export const SKILL_CONFLICT_LABEL: Record<SkillConflictKind, string> = {
  version: 'Versiones distintas',
  unpublished: 'Sin publicar',
  diverged: 'Copias distintas',
  duplicate: 'Duplicada',
  action: 'Acción en dos skills',
};

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
/** El origen dentro de una frase: en minúscula salvo los nombres propios. */
const WHERE: Record<SkillOrigin, string> = { toolkit: 'el toolkit del harness', catalog: 'el catálogo central', app: 'las skills de la app', project: 'el proyecto', claude: 'Claude Code' };
const where = (entry: SkillEntry) => (entry.origin === 'project' && entry.project ? entry.project : WHERE[entry.origin]);

/**
 * Lo que hay que mirar entre orígenes: la misma skill con versiones distintas (el catálogo atrasado), una skill
 * de la app o del toolkit que no está en el catálogo, dos copias sin versión que ya no coinciden, la misma
 * versión en dos sitios y dos skills distintas que dicen hacer la misma acción.
 */
export function skillConflicts(entries: readonly SkillEntry[]): SkillConflict[] {
  const byId = new Map<string, SkillEntry[]>();
  for (const entry of entries) byId.set(entry.id, [...(byId.get(entry.id) ?? []), entry]);
  const conflicts: SkillConflict[] = [];

  for (const [id, copies] of byId) {
    const versioned = copies.filter((copy) => copy.version);
    const versions = [...new Set(versioned.map((copy) => copy.version!))].sort(cmp);
    if (versions.length > 1) {
      const newest = versions[versions.length - 1];
      const behind = versioned.filter((copy) => copy.version !== newest).map((copy) => `${where(copy)}, la ${copy.version}`);
      const ahead = versioned.find((copy) => copy.version === newest)!;
      conflicts.push({ kind: 'version', subject: id, entries: copies, text: `${cap(where(ahead))} tiene la ${newest}; ${behind.join(', ')}.` });
    }
    /* Que la app o el toolkit tengan la misma versión que el catálogo es lo normal: son su fuente. Duplicada es
       la misma skill publicada dos veces, en general y para un proyecto. */
    const published = copies.filter((copy) => copy.state === 'published');
    if (versions.length === 1 && published.length > 1) {
      conflicts.push({ kind: 'duplicate', subject: id, entries: published, text: `la ${versions[0]} está publicada en ${published.map(where).join(' y ')}.` });
    }
    const unversioned = copies.filter((copy) => !copy.version && copy.lines != null);
    const reference = copies.find((copy) => copy.origin === 'toolkit' && copy.lines != null);
    for (const copy of unversioned) {
      if (reference && copy !== reference && copy.lines !== reference.lines) {
        conflicts.push({
          kind: 'diverged',
          subject: id,
          entries: [reference, copy],
          text: `la copia de ${where(copy)} (${copy.lines} líneas) no es la del toolkit (${reference.lines}).`,
        });
      }
    }
    const loose = copies.filter((copy) => (copy.origin === 'app' || copy.origin === 'toolkit') && copy.state === 'local' && copy.version);
    if (loose.length && !copies.some((copy) => copy.origin === 'catalog' || copy.origin === 'project')) {
      conflicts.push({ kind: 'unpublished', subject: id, entries: loose, text: `está en ${loose.map(where).join(' y ')}, pero no en Phantom: skill-resolve no la encuentra.` });
    }
  }

  const byAction = new Map<string, Set<string>>();
  for (const entry of entries) for (const action of entry.actions) byAction.set(action, new Set([...(byAction.get(action) ?? []), entry.id]));
  for (const [action, ids] of byAction) {
    if (ids.size > 1) {
      conflicts.push({
        kind: 'action',
        subject: action,
        entries: entries.filter((entry) => ids.has(entry.id) && entry.actions.includes(action)),
        text: `${[...ids].join(' y ')} dicen hacer ${action}.`,
      });
    }
  }
  const rank: SkillConflictKind[] = ['version', 'diverged', 'unpublished', 'action', 'duplicate'];
  return conflicts.sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind) || a.subject.localeCompare(b.subject));
}

/** La versión que Phantom tiene publicada de la skill de un archivo (app o toolkit), si la tiene. */
export function publishedVersion(entry: SkillEntry, entries: readonly SkillEntry[]): string | undefined {
  if (entry.state === 'published') return entry.version;
  const versions = entries.filter((other) => other.id === entry.id && other.state === 'published' && other.version).map((other) => other.version!);
  return versions.sort(cmp).at(-1);
}

/** Conflictos que tocan a una entrada concreta: van como marca en su fila. */
export const conflictsOf = (entry: SkillEntry, conflicts: readonly SkillConflict[]) => conflicts.filter((conflict) => conflict.entries.includes(entry));

/** Las skills que ve un proyecto: todo lo general más las suyas. «Todos» (`undefined`) las ve todas. */
export function skillsFor(entries: readonly SkillEntry[], project?: string): SkillEntry[] {
  return entries.filter((entry) => entry.origin !== 'project' || project == null || entry.project === project);
}

export function skillsByOrigin(entries: readonly SkillEntry[]): { origin: SkillOrigin; entries: SkillEntry[] }[] {
  return SKILL_ORIGINS.map((origin) => ({ origin, entries: entries.filter((entry) => entry.origin === origin).sort((a, b) => a.id.localeCompare(b.id)) })).filter(
    (group) => group.entries.length,
  );
}

/* ---------- Documentos ---------- */

export type DocumentTarget = 'memory' | 'skill' | 'stay';

export interface ProjectDocument {
  path: string;
  title: string;
  lines: number;
  /** Último commit que lo tocó (AAAA-MM-DD). */
  updated: string;
  /** Skills o instrucciones de arranque que lo nombran. Vacío: ningún agente lo lee. */
  readBy: string[];
  proposal: {
    to: DocumentTarget;
    /** En `memory`: el tipo; en `skill`: la skill que lo recibiría. */
    kind?: MemoryKind;
    skill?: string;
    /** Qué parte, en una frase. */
    what: string;
  };
}

export const DOCUMENT_TARGET_LABEL: Record<DocumentTarget, string> = {
  memory: 'A memoria',
  skill: 'A skill',
  stay: 'Se queda',
};

export const isUnread = (doc: ProjectDocument) => doc.readBy.length === 0;

/* ---------- Proyecto y vista ---------- */

export type ProjectTone = 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'yellow' | 'green' | 'cyan';

export interface ContextProject {
  id: string;
  name: string;
  tone: ProjectTone;
  memories: MemoryRecord[];
  proposals: MemoryProposal[];
  documents: ProjectDocument[];
}

export interface ContextData {
  projects: ContextProject[];
  /** Todas las skills de todos los orígenes; las de proyecto llevan `project`. */
  skills: SkillEntry[];
}

/** Una entrada en la vista «Todos»: la memoria con el proyecto al que pertenece. */
export interface ScopedMemory {
  project: ContextProject;
  record: MemoryRecord;
}

export interface ScopedProposal {
  project: ContextProject;
  proposal: MemoryProposal;
}

export const ALL = 'all';

export function projectsIn(data: ContextData, projectId: string): ContextProject[] {
  return projectId === ALL ? data.projects : data.projects.filter((project) => project.id === projectId);
}

export function memoriesIn(data: ContextData, projectId: string): ScopedMemory[] {
  return projectsIn(data, projectId)
    .flatMap((project) => project.memories.map((record) => ({ project, record })))
    .sort((a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt));
}

export const proposalsIn = (data: ContextData, projectId: string): ScopedProposal[] =>
  projectsIn(data, projectId).flatMap((project) => project.proposals.map((proposal) => ({ project, proposal })));

export const documentsIn = (data: ContextData, projectId: string) =>
  projectsIn(data, projectId).flatMap((project) => project.documents.map((doc) => ({ project, doc })));

export function kindCounts(memories: readonly ScopedMemory[]): Record<MemoryKind, number> {
  const counts = Object.fromEntries(MEMORY_KINDS.map((kind) => [kind, 0])) as Record<MemoryKind, number>;
  for (const { record } of memories) if (freshness(record) !== 'retired') counts[record.kind] += 1;
  return counts;
}

export interface MemoryGroup {
  id: Freshness | 'attention';
  title: string;
  folded?: boolean;
  items: ScopedMemory[];
}

/** Arriba lo que pide mirar (fuente cambiada o perdida), luego lo vigente y, plegado, lo retirado. */
export function memoryGroups(memories: readonly ScopedMemory[], kinds?: ReadonlySet<MemoryKind>): MemoryGroup[] {
  const shown = kinds?.size ? memories.filter(({ record }) => kinds.has(record.kind)) : memories;
  const of = (...states: Freshness[]) => shown.filter(({ record }) => states.includes(freshness(record)));
  const groups: MemoryGroup[] = [
    { id: 'attention', title: 'Revisar la fuente', items: of('missing', 'changed') },
    { id: 'current', title: 'Vigentes', items: of('current') },
    { id: 'retired', title: 'Retiradas', folded: true, items: of('retired') },
  ];
  return groups.filter((group) => group.items.length);
}

export interface ProjectSummary {
  memories: number;
  attention: number;
  proposals: number;
  unreadDocs: number;
}

export function projectSummary(project: ContextProject): ProjectSummary {
  const live = project.memories.filter((record) => freshness(record) !== 'retired');
  return {
    memories: live.length,
    attention: live.filter((record) => freshness(record) !== 'current').length,
    proposals: project.proposals.length,
    unreadDocs: project.documents.filter(isUnread).length,
  };
}

/* ---------- Fechas ---------- */

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

/** «3 dic»; con otro año, «3 dic 2025». Fecha UTC, como la guarda Phantom. */
export function shortDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const day = `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
  return date.getUTCFullYear() === now.getUTCFullYear() ? day : `${day} ${date.getUTCFullYear()}`;
}
