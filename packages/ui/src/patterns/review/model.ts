/**
 * Revisión de cambios: lo que una sesión dejó en su worktree, leído en el orden de su historia. Estado: alpha.
 *
 * Forma PROPUESTA: hoy el modelo de sesión solo trae conteos (`SessionChanges`). De dónde saldría cada dato:
 * - trozos y líneas: Git del worktree de la sesión (base…HEAD más lo no confirmado). Sirve para cualquier
 *   proveedor, también Codex y la terminal;
 * - paso que lo hizo: las ediciones de Claude y OpenCode. Codex y la terminal no lo dan: no se pinta;
 * - alcance: el `scope` del contrato de la tarea, si la sesión delegó en Phantom;
 * - checks y juez: la ejecución del harness (`run.evidence`, `run.judge`), con sus nombres de campo;
 * - integración: el controlador de integración del host. El harness no la registra (`closure.integration` es
 *   siempre `not_recorded`): es estado local de la UI, igual que lo visto y lo descartado.
 */
import type { SessionProvider } from '../session/model';

export type LineKind = 'context' | 'add' | 'del';

export interface DiffLine {
  kind: LineKind;
  /** Número en la versión anterior (contexto y borradas). */
  old?: number;
  /** Número en la versión nueva (contexto y añadidas). */
  new?: number;
  text: string;
}

/** Quién lo hizo: el paso de la conversación. Solo Claude y OpenCode. */
export interface HunkStep {
  /** Número del paso en la conversación. */
  index: number;
  tool: string;
  /** Lo que dijo el agente justo antes de editar. */
  said?: string;
}

export interface Hunk {
  id: string;
  /** Dónde está: el bloque que lo contiene (lo que Git pone tras `@@`). */
  scope?: string;
  lines: DiffLine[];
  /** Líneas sin cambios entre el trozo anterior y este. Con `lines`, se pueden desplegar. */
  gap?: { count: number; lines?: string[] };
  step?: HunkStep;
}

export type FileKind = 'modified' | 'new' | 'deleted' | 'renamed' | 'binary';

export type CodeLanguage = 'css' | 'ts' | 'json' | 'mdx' | 'text';

export interface ReviewFile {
  id: string;
  path: string;
  /** Ruta anterior, si se renombró. */
  from?: string;
  kind: FileKind;
  hunks: Hunk[];
  /** Lockfiles, snapshots, salidas de build: se pliegan. */
  generated?: boolean;
  /** El contrato de la tarea no lo permitía. */
  outOfScope?: boolean;
  /** Choca con la rama base al integrar. */
  conflict?: boolean;
  /** Fase del plan en la que lo tocó por primera vez. Sin plan, se ordena por carpetas. */
  phase?: string;
  /** Lo marcaste como visto y el agente lo volvió a tocar. */
  changedSinceViewed?: boolean;
  /** Borrados sin trozos o binarios: cuántas líneas tenía o cuánto pesa. */
  removedLines?: number;
  size?: string;
}

/** Un check del contrato con su resultado en la última verificación; sin resultado, `passed` falta. */
export interface ReviewCheck {
  name: string;
  passed?: boolean;
}

/** `run.judge`: `passed` es que todos los veredictos son `met` (`judge.mjs`). */
export interface ReviewJudge {
  passed: boolean;
  summary?: string;
}

/** Estado local de la UI (controlador de integración del host), no del harness. */
export type ReviewIntegration = 'ready' | 'queued' | 'conflict';

export interface Review {
  sessionId: string;
  title: string;
  provider: SessionProvider;
  branch: string;
  base: string;
  /** Lo que pediste: el objetivo de la tarea o tu primer mensaje. */
  goal?: string;
  /** Fases del plan: dan el orden de la historia. */
  phases?: { id: string; title: string; status: 'done' | 'running' | 'pending' | 'blocked' }[];
  files: ReviewFile[];
  checks?: ReviewCheck[];
  judge?: ReviewJudge;
  integration?: ReviewIntegration;
  /** Ids de los archivos que ya marcaste como vistos. */
  viewed?: string[];
}

/* ---------- Derivados ---------- */

export const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const fileDir = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);

export function languageOf(path: string): CodeLanguage {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'css') return 'css';
  if (['ts', 'tsx', 'js', 'mjs', 'jsx'].includes(ext)) return 'ts';
  if (ext === 'json') return 'json';
  if (ext === 'mdx' || ext === 'md') return 'mdx';
  return 'text';
}

export function fileStats(file: ReviewFile): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const hunk of file.hunks) {
    for (const line of hunk.lines) {
      if (line.kind === 'add') added += 1;
      else if (line.kind === 'del') removed += 1;
    }
  }
  if (file.kind === 'deleted' && file.removedLines != null) removed = Math.max(removed, file.removedLines);
  return { added, removed };
}

export function reviewTotals(review: Review) {
  return review.files.reduce(
    (sum, file) => {
      const { added, removed } = fileStats(file);
      return { files: sum.files + 1, added: sum.added + added, removed: sum.removed + removed };
    },
    { files: 0, added: 0, removed: 0 },
  );
}

const CONFIG = /(^|\/)(package\.json|tsconfig[^/]*\.json|Dockerfile|compose\.ya?ml|\.env[^/]*|[^/]*\.config\.[cm]?[jt]s)$/;

/** Los riesgos de más a menos grave: un conflicto bloquea la integración, la configuración solo pide mirar. */
const RISKS = ['conflicto', 'fuera de alcance', 'borrado', 'configuración'] as const;

/** Por qué un archivo va arriba, en «Ojo». Lo primero que se cumple. */
export function riskOf(file: ReviewFile): (typeof RISKS)[number] | undefined {
  if (file.conflict) return 'conflicto';
  if (file.outOfScope) return 'fuera de alcance';
  if (file.kind === 'deleted') return 'borrado';
  if (!file.generated && CONFIG.test(file.path)) return 'configuración';
  return undefined;
}

const riskRank = (file: ReviewFile) => {
  const risk = riskOf(file);
  return risk ? RISKS.indexOf(risk) : RISKS.length;
};

export interface ReviewGroup {
  id: string;
  title: string;
  /** Fase hecha, en curso…; solo en los grupos de fase. */
  status?: 'done' | 'running' | 'pending' | 'blocked';
  /** Se pliega al abrir (generados). */
  folded?: boolean;
  files: ReviewFile[];
}

/**
 * El orden de lectura: arriba lo arriesgado, luego la historia (fases del plan en orden) y al final lo
 * generado. Sin plan, la historia pasa a ser el árbol de carpetas.
 */
export function reviewGroups(review: Review): ReviewGroup[] {
  const risky = review.files.filter((file) => riskOf(file)).sort((a, b) => riskRank(a) - riskRank(b));
  const generated = review.files.filter((file) => file.generated && !riskOf(file));
  const rest = review.files.filter((file) => !riskOf(file) && !file.generated);
  const groups: ReviewGroup[] = [];
  if (risky.length) groups.push({ id: 'risk', title: 'Ojo', files: risky });
  if (review.phases?.length) {
    review.phases.forEach((phase, index) => {
      const files = rest.filter((file) => file.phase === phase.id);
      if (files.length) groups.push({ id: phase.id, title: `${index + 1}. ${phase.title}`, status: phase.status, files });
    });
    const loose = rest.filter((file) => !review.phases!.some((phase) => phase.id === file.phase));
    if (loose.length) groups.push({ id: 'loose', title: 'Sin fase', files: loose });
  } else {
    const dirs = new Map<string, ReviewFile[]>();
    for (const file of [...rest].sort((a, b) => a.path.localeCompare(b.path))) {
      const dir = fileDir(file.path) || './';
      dirs.set(dir, [...(dirs.get(dir) ?? []), file]);
    }
    for (const [dir, files] of dirs) groups.push({ id: `dir:${dir}`, title: dir, files });
  }
  if (generated.length) groups.push({ id: 'generated', title: 'Generados', folded: true, files: generated });
  return groups;
}

/** El orden en que se recorren los archivos: el de los grupos. */
export const reviewOrder = (review: Review) => reviewGroups(review).flatMap((group) => group.files);

/* ---------- Palabras que cambiaron ---------- */

const WORD = /[\p{L}\p{N}_$-]/u;

/**
 * Para cada línea borrada seguida de su añadida (en orden, una a una), el tramo que cambió en cada una:
 * prefijo y sufijo comunes fuera, ajustado a palabras. Si cambió casi toda la línea, no se marca.
 */
export function changedWords(lines: readonly DiffLine[]): Map<number, [number, number]> {
  const marks = new Map<number, [number, number]>();
  let i = 0;
  while (i < lines.length) {
    if (lines[i]!.kind !== 'del') {
      i += 1;
      continue;
    }
    const dels: number[] = [];
    while (i < lines.length && lines[i]!.kind === 'del') dels.push(i++);
    const adds: number[] = [];
    while (i < lines.length && lines[i]!.kind === 'add') adds.push(i++);
    const pairs = Math.min(dels.length, adds.length);
    for (let p = 0; p < pairs; p += 1) {
      const a = lines[dels[p]!]!.text;
      const b = lines[adds[p]!]!.text;
      let start = 0;
      while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
      let end = 0;
      while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
      const snap = (text: string, from: number, to: number): [number, number] | undefined => {
        let s = from;
        let e = to;
        while (s > 0 && WORD.test(text[s - 1]!) && WORD.test(text[s]!)) s -= 1;
        while (e < text.length && e > 0 && WORD.test(text[e - 1]!) && WORD.test(text[e]!)) e += 1;
        const body = text.trim().length || 1;
        return e > s && (e - s) / body < 0.7 ? [s, e] : undefined;
      };
      const markA = snap(a, start, a.length - end);
      const markB = snap(b, start, b.length - end);
      if (markA) marks.set(dels[p]!, markA);
      if (markB) marks.set(adds[p]!, markB);
    }
  }
  return marks;
}

/** Filas de la vista dividida: antes a la izquierda, después a la derecha. Índices sobre `lines`. */
export function splitRows(lines: readonly DiffLine[]): { left?: number; right?: number }[] {
  const rows: { left?: number; right?: number }[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.kind === 'context') {
      rows.push({ left: i, right: i });
      i += 1;
      continue;
    }
    const dels: number[] = [];
    while (i < lines.length && lines[i]!.kind === 'del') dels.push(i++);
    const adds: number[] = [];
    while (i < lines.length && lines[i]!.kind === 'add') adds.push(i++);
    for (let p = 0; p < Math.max(dels.length, adds.length); p += 1) rows.push({ left: dels[p], right: adds[p] });
  }
  return rows;
}

/** «línea 14» o «líneas 14–15», con el número que enseña cada línea del tramo (el nuevo si lo tiene). */
export function linesLabel(lines: readonly DiffLine[], from: number, to: number): string {
  const numbers = lines.slice(Math.min(from, to), Math.max(from, to) + 1).map((line) => line.new ?? line.old ?? 0);
  const a = Math.min(...numbers);
  const b = Math.max(...numbers);
  return a === b ? `línea ${a}` : `líneas ${a}–${b}`;
}
