/**
 * Historial Git: los commits del repositorio del proyecto (su rama y las de sus sesiones), el detalle de uno
 * y el diff de cada archivo. Solo lectura. Estado: alpha. Módulo puro: sin React ni DOM.
 *
 * De dónde sale cada dato (host actual, `host/repo.mjs`):
 * - commits y refs: `repo.graph` (`git log --branches --remotes --tags HEAD --topo-order`), en ese orden;
 * - detalle y archivos con sus cuentas: `repo.commit` (un merge se compara con su primer padre);
 * - diff de un archivo: `repo.diff`, recortado por el host a 768 KB;
 * - de qué sesión es una rama: el nombre `phantom/terminal-<id de sesión>` que les pone el host.
 * Lo que el host no da no se pinta: firma, CI, quién revisó, ni si una rama remota va por delante.
 */
import type { Hunk, ReviewFile } from '../review/model';

export interface HistoryCommit {
  oid: string;
  parents: string[];
  author: string;
  email: string;
  /** ISO 8601 de autoría. */
  at: string;
  subject: string;
  /** Refs tal como las da Git (`%D`): «HEAD -> main», «origin/main», «tag: v1», «phantom/terminal-…». */
  refs: string[];
}

export interface HistoryGraph {
  /** `false`: no es un repositorio o no tiene commits; `reason` dice cuál. */
  available: boolean;
  reason?: string;
  /** Rama en la que está el proyecto; `null` con HEAD separado. */
  head: string | null;
  commits: HistoryCommit[];
  /** Hay más commits que los leídos. */
  more: boolean;
}

export type HistoryFileStatus = 'added' | 'modified' | 'deleted' | 'renamed';

export interface HistoryFile {
  path: string;
  /** Ruta anterior, si se renombró. */
  from?: string;
  status: HistoryFileStatus;
  /** `null`: binario, Git no cuenta líneas. */
  added: number | null;
  removed: number | null;
}

export interface HistoryCommitDetail {
  oid: string;
  parents: string[];
  author: string;
  email: string;
  at: string;
  committer: string;
  committedAt: string;
  /** Mensaje completo: asunto y cuerpo. */
  message: string;
  files: HistoryFile[];
}

/** El diff de un archivo en un commit, ya en trozos. */
export interface HistoryDiff {
  hunks: Hunk[];
  /** Binario: no hay líneas que enseñar. */
  binary?: boolean;
  /** El host lo recortó: faltan trozos al final. */
  truncated?: boolean;
}

export type HistoryLoad =
  | { state: 'loading' }
  | { state: 'ready'; graph: HistoryGraph; refreshing?: boolean }
  | { state: 'error'; message: string };

/* ---------- Refs ---------- */

export type HistoryRefKind = 'head' | 'branch' | 'session' | 'tag';

export interface HistoryRef {
  /** Nombre en Git, sin adornos: lo que identifica a la rama en el filtro. */
  name: string;
  kind: HistoryRefKind;
  /** Lo que se lee: la rama, o el título de la sesión dueña. */
  label: string;
  /** Es donde está el proyecto ahora (HEAD). */
  current: boolean;
  sessionId?: string;
}

const SESSION_BRANCH = /^phantom\/terminal-(.+)$/;

/** Títulos de las sesiones abiertas, por id: para nombrar sus ramas. */
export type SessionTitles = Readonly<Record<string, string>>;

export function parseRef(raw: string, sessions: SessionTitles = {}): HistoryRef {
  const text = raw.trim();
  if (text.startsWith('tag: ')) return { name: text.slice(5), kind: 'tag', label: text.slice(5), current: false };
  const current = text === 'HEAD' || text.startsWith('HEAD -> ');
  const name = text.startsWith('HEAD -> ') ? text.slice(8) : text;
  const session = SESSION_BRANCH.exec(name);
  if (session) {
    const id = session[1]!;
    return { name, kind: 'session', label: sessions[id] ?? 'Sesión cerrada', current, sessionId: id };
  }
  if (name === 'HEAD') return { name, kind: 'head', label: 'HEAD separado', current: true };
  return { name, kind: current ? 'head' : 'branch', label: name, current };
}

export const refsOf = (commit: HistoryCommit, sessions?: SessionTitles) => commit.refs.map((raw) => parseRef(raw, sessions));

export interface HistoryBranch extends HistoryRef {
  /** Commit en el que está la rama. */
  tip: string;
}

export const ALL_BRANCHES = ':todas';

/** Las ramas que se pueden elegir: la del proyecto primero, luego las de sesiones y el resto. Las etiquetas no. */
export function branchesOf(graph: HistoryGraph, sessions?: SessionTitles): HistoryBranch[] {
  const found = new Map<string, HistoryBranch>();
  for (const commit of graph.commits) {
    for (const ref of refsOf(commit, sessions)) {
      if (ref.kind !== 'tag' && !found.has(ref.name)) found.set(ref.name, { ...ref, tip: commit.oid });
    }
  }
  const rank = (branch: HistoryBranch) => (branch.current ? 0 : branch.kind === 'session' ? 1 : 2);
  return [...found.values()].sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, 'es'));
}

/** Los commits de una rama: su punta y lo que alcanza por sus padres, dentro de lo leído y en su orden. */
export function commitsOf(graph: HistoryGraph, branch: HistoryBranch | undefined): HistoryCommit[] {
  if (!branch) return graph.commits;
  const byOid = new Map(graph.commits.map((commit) => [commit.oid, commit]));
  const reached = new Set<string>();
  const pending = [branch.tip];
  while (pending.length) {
    const oid = pending.pop()!;
    if (reached.has(oid)) continue;
    const commit = byOid.get(oid);
    if (!commit) continue;
    reached.add(oid);
    pending.push(...commit.parents);
  }
  return graph.commits.filter((commit) => reached.has(commit.oid));
}

/* ---------- Grafo ---------- */

export interface HistoryRow {
  commit: HistoryCommit;
  /** Carril del commit. */
  lane: number;
  /** Carriles que llegan a él desde arriba (sus hijos). Vacío: es la punta de una rama. */
  from: number[];
  /** Carriles a los que salen sus padres, en el orden de los padres. Vacío: es una raíz. */
  to: number[];
  /** Carriles que pasan de largo. */
  through: number[];
  /** Está en la línea de la rama del proyecto (HEAD y sus primeros padres). */
  main: boolean;
  /** Carril de la línea del proyecto en esta fila, pase o no por el commit. */
  mainLane: number | null;
}

/** La línea de la rama del proyecto: HEAD y sus primeros padres. Vacía si HEAD no está entre lo leído. */
export function mainlineOf(commits: readonly HistoryCommit[]): Set<string> {
  const mainline = new Set<string>();
  const byOid = new Map(commits.map((commit) => [commit.oid, commit]));
  let at = commits.find((commit) => commit.refs.some((ref) => ref === 'HEAD' || ref.startsWith('HEAD -> ')));
  while (at && !mainline.has(at.oid)) {
    mainline.add(at.oid);
    at = at.parents[0] ? byOid.get(at.parents[0]) : undefined;
  }
  return mainline;
}

/**
 * Reparte los commits en carriles, en el orden en que llegan (hijos antes que padres). Un carril guarda el
 * commit que espera. La línea de la rama del proyecto (HEAD y sus primeros padres) tiene el carril 0 para
 * ella sola y baja recta; las demás ramas toman el primer carril libre a su derecha, su primer padre lo
 * hereda y las mezclas entran de lado.
 */
export function layoutGraph(commits: readonly HistoryCommit[], mainline: ReadonlySet<string> = mainlineOf(commits)): HistoryRow[] {
  /* `lanes[0]` es de la línea del proyecto; hasta que llega su punta, nadie baja por él. Si no hay nada de
     ella entre estos commits (una rama de sesión filtrada), no se le guarda carril. */
  const reserved = commits.some((commit) => mainline.has(commit.oid)) ? 1 : 0;
  const lanes: (string | null)[] = reserved ? [null] : [];
  let tipSeen = false;
  const free = () => {
    const index = lanes.indexOf(null, reserved);
    return index === -1 ? lanes.length : index;
  };
  return commits.map((commit) => {
    const main = mainline.has(commit.oid);
    const from = lanes.flatMap((oid, index) => (oid === commit.oid ? [index] : []));
    const lane = main ? 0 : (from[0] ?? free());
    for (const index of from) lanes[index] = null;
    if (lane >= lanes.length) lanes[lane] = null;
    if (main) tipSeen = true;
    const through = lanes.flatMap((oid, index) => (oid != null ? [index] : []));
    const to = commit.parents.map((parent, index) => {
      /* La línea del proyecto sigue recta, aunque su padre ya esperase en otro carril: entrará por los dos. */
      if (main && index === 0) {
        lanes[0] = parent;
        return 0;
      }
      let target = lanes.indexOf(parent);
      if (target === -1) {
        if (mainline.has(parent) && tipSeen && lanes[0] == null) target = 0;
        else target = index === 0 && !main && lanes[lane] == null ? lane : free();
        lanes[target] = parent;
      }
      return target;
    });
    while (lanes.length > reserved && lanes[lanes.length - 1] == null) lanes.pop();
    const waiting = reserved === 1 && lanes[0] != null && mainline.has(lanes[0]!);
    return { commit, lane, from, to, through, main, mainLane: main || waiting ? 0 : null };
  });
}

/** Cuántos carriles ocupa el grafo: el ancho de su columna. */
export const graphWidth = (rows: readonly HistoryRow[]) => rows.reduce((width, row) => Math.max(width, row.lane + 1, ...row.from.map((lane) => lane + 1), ...row.to.map((lane) => lane + 1), ...row.through.map((lane) => lane + 1)), 1);

/* ---------- Texto ---------- */

export const shortOid = (oid: string) => oid.slice(0, 7);

const DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const DAY_YEAR = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const TIME = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
const FULL = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeStyle: 'short' });

/** La fecha en la lista: la hora si es de hoy, el día si es de este año, y con año si no. */
export function listDate(iso: string, now: Date): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  if (date.toDateString() === now.toDateString()) return TIME.format(date);
  return date.getFullYear() === now.getFullYear() ? DAY.format(date) : DAY_YEAR.format(date);
}

export function fullDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : FULL.format(date);
}

/** Asunto y cuerpo del mensaje. */
export function splitMessage(message: string): { subject: string; body: string } {
  const [subject = '', ...rest] = message.split('\n');
  return { subject, body: rest.join('\n').trim() };
}

const FILE_KIND: Record<HistoryFileStatus, ReviewFile['kind']> = { added: 'new', modified: 'modified', deleted: 'deleted', renamed: 'renamed' };

/** El archivo de un commit como lo pinta `DiffFile`; sin diff leído, sin trozos. */
export function reviewFile(file: HistoryFile, diff?: HistoryDiff): ReviewFile {
  return {
    id: file.path,
    path: file.path,
    ...(file.from ? { from: file.from } : {}),
    kind: diff?.binary || file.added == null ? 'binary' : FILE_KIND[file.status],
    hunks: diff?.hunks ?? [],
  };
}

export function commitTotals(detail: HistoryCommitDetail) {
  return detail.files.reduce((sum, file) => ({ files: sum.files + 1, added: sum.added + (file.added ?? 0), removed: sum.removed + (file.removed ?? 0) }), { files: 0, added: 0, removed: 0 });
}
