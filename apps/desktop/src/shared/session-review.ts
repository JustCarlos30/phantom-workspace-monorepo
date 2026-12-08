/**
 * Revisión de los cambios de una sesión del host: documentos que cruzan el IPC y las funciones puras que
 * comparten main y renderer (leer un diff de Git, devolver un trozo a la base, atribuir archivos a una sesión).
 * Aquí no hay I/O: quien habla con el host es `main/session-review.ts`.
 */
import type { Hunk, Review, ReviewComment, ReviewFile } from '@ds/patterns/review';
import type { ChatDocument } from './workspace';

/**
 * Dónde trabaja la sesión. `worktree`: copia y rama propias (`phantom/terminal-<nodo>`), lo que el host da a un
 * nodo cuando se le abre una terminal. `checkout`: la carpeta del proyecto, compartida con las demás sesiones
 * sin copia propia; ahí no hay rama que integrar.
 */
export type ReviewScope = 'worktree' | 'checkout';
/** Lo que el host dice de la rama respecto a la base. `ready`: hay trabajo y nada lo impide. */
export type SessionIntegration = 'ready' | 'queued' | 'conflict' | 'failed' | 'rejected';

export interface SessionChangeSummary {
  files: number;
  added: number;
  removed: number;
  list: { path: string; added?: number; removed?: number; kind?: 'new' | 'deleted' }[];
}

/** Lo que el main sabe de los cambios de una sesión en un momento dado. */
export interface SessionReviewDocument {
  sessionId: string;
  scope: ReviewScope;
  /** Rama de la sesión, o la del proyecto si trabaja en su carpeta. */
  branch: string;
  base: string;
  /** Sin cambios: `null`, y tampoco hay revisión. */
  changes: SessionChangeSummary | null;
  /** Archivos con cambios sin registrar (commit) atribuibles a la sesión. */
  uncommitted: number;
  integration?: SessionIntegration;
  /** La cola de incorporaciones del host está activa en el proyecto. */
  queue: boolean;
  review: Review | null;
  /** Huella del diff de cada archivo por ruta: si cambia, lo que marcaste como visto ya no lo está. */
  signatures: Record<string, string>;
  /** Límites de esta lectura (archivos omitidos, diffs recortados), ya redactados. */
  notes: string[];
}

export type IntegrateOutcome = 'integrated' | 'queued' | 'conflict' | 'failed';
export interface IntegrateResult {
  outcome: IntegrateOutcome;
  /** Qué pasó, para contarlo tal cual (checks que fallaron, por qué queda en cola). */
  detail?: string;
  conflicts?: string[];
  document: SessionReviewDocument | null;
}

export interface DiscardTarget { fileId: string; hunkId?: string }

/**
 * Lo que se queda en disco si se cierra una sesión (o una terminal) con copia propia y cambios sin incorporar:
 * el host solo retira la copia y la rama cuando no se pierde nada.
 */
export interface SessionLeftover {
  branch: string;
  /** Carpeta de la copia de trabajo (el worktree). */
  path: string;
  /** Archivos que cambian respecto a la base, registrados o no. */
  files: number;
  /** De ellos, los que tienen cambios sin registrar (commit). */
  uncommitted: number;
}

/** La consecuencia de cerrar, en una frase: qué tiene y qué se queda. */
export function leftoverSummary(leftover: SessionLeftover): string {
  const files = `${leftover.files} ${leftover.files === 1 ? 'archivo' : 'archivos'}`;
  const loose = leftover.uncommitted === 0 ? '' : leftover.uncommitted === leftover.files ? ', sin registrar' : ` (${leftover.uncommitted} sin registrar)`;
  return `Tiene ${files} con cambios sin incorporar${loose}. Si la cierras, el host no los borra: su copia y su rama se quedan en disco.`;
}

/* ---------- Diff de un archivo ---------- */

export interface ParsedHunk extends Hunk {
  oldStart: number;
  newStart: number;
  /** La última línea de ese lado no termina en salto (`\ No newline at end of file`). */
  oldNoNewline?: boolean;
  newNoNewline?: boolean;
}
export interface ParsedDiff { hunks: ParsedHunk[]; binary: boolean }

/** Huella corta y estable de un texto (FNV-1a de 32 bits): compara diffs, no protege nada. */
export function signature(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * El diff de UN archivo (`repo.diff` del host) como trozos de revisión. Las cabeceras previas al primer `@@` se
 * ignoran: la ruta y el tipo los da `repo.changes`, no el texto del parche.
 */
export function parseFileDiff(text: string, fileId: string): ParsedDiff {
  const hunks: ParsedHunk[] = [];
  let hunk: ParsedHunk | undefined, oldLine = 0, newLine = 0, oldEnd = 1, last: 'add' | 'del' | 'context' | undefined, binary = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('@@ ')) {
      const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/.exec(line);
      if (!match) throw new Error('Cabecera de diff inválida');
      oldLine = Number(match[1]); newLine = Number(match[3]);
      const count = oldLine - oldEnd;
      // El id sale de la línea de la BASE donde empieza: descartar otro trozo del archivo no lo cambia.
      let id = `${fileId}-h${oldLine}`;
      while (hunks.some(item => item.id === id)) id += 'b';
      hunk = { id, lines: [], oldStart: oldLine, newStart: newLine, ...(match[5]?.trim() ? { scope: match[5].trim() } : {}), ...(count > 0 ? { gap: { count } } : {}) };
      oldEnd = oldLine + (match[2] === undefined ? 1 : Number(match[2]));
      hunks.push(hunk); last = undefined;
    } else if (!hunk) { if (/^(Binary files .* differ|GIT binary patch)$/.test(line)) binary = true; }
    else if (line.startsWith('+')) { hunk.lines.push({ kind: 'add', new: newLine++, text: line.slice(1) }); last = 'add'; }
    else if (line.startsWith('-')) { hunk.lines.push({ kind: 'del', old: oldLine++, text: line.slice(1) }); last = 'del'; }
    else if (line.startsWith(' ')) { hunk.lines.push({ kind: 'context', old: oldLine++, new: newLine++, text: line.slice(1) }); last = 'context'; }
    else if (line.startsWith('\\')) {
      if (last === 'del' || last === 'context') hunk.oldNoNewline = true;
      if (last === 'add' || last === 'context') hunk.newNoNewline = true;
    } else if (line.startsWith('diff --git ')) hunk = undefined;
  }
  return { hunks, binary };
}

const same = (lines: string[], at: number, block: string[]) => at >= 0 && at + block.length <= lines.length && block.every((text, index) => lines[at + index] === text);

/**
 * Devuelve un trozo a como estaba en la base, sobre el contenido ACTUAL del archivo. El trozo se busca por su
 * lado nuevo (contexto y añadidas): si ya no está tal cual, o aparece en más de un sitio lejos de donde se leyó,
 * no se toca nada. Nunca adivina.
 */
export function revertHunk(content: string, hunk: ParsedHunk): string {
  const lines = content.split('\n');
  const after = hunk.lines.filter(line => line.kind !== 'del').map(line => line.text);
  const before = hunk.lines.filter(line => line.kind !== 'add').map(line => line.text);
  // Un trozo que solo borra al final del archivo no deja líneas nuevas: se inserta donde Git dice.
  const expected = after.length ? hunk.newStart - 1 : hunk.newStart;
  let at = -1;
  if (same(lines, expected, after)) at = expected;
  else if (after.length) {
    const found: number[] = [];
    for (let i = 0; i + after.length <= lines.length; i++) if (same(lines, i, after)) found.push(i);
    if (found.length === 1) at = found[0]!;
  }
  if (at < 0) throw new Error('El archivo cambió desde que leíste este bloque. Cierra la revisión y vuelve a abrirla.');
  const end = at + after.length;
  const tail = lines.slice(end);
  // ¿El lado nuevo llegaba al final del archivo? (sin salto final, o seguido solo del elemento vacío del salto)
  const atEnd = tail.length === 0 || (tail.length === 1 && tail[0] === '');
  const next = [...lines.slice(0, at), ...before, ...tail];
  if (atEnd && before.length) {
    const endsWithNewline = next.at(-1) === '';
    if (hunk.oldNoNewline && endsWithNewline) next.pop();
    else if (!hunk.oldNoNewline && hunk.newNoNewline && !endsWithNewline) next.push('');
  }
  return next.join('\n');
}

/** Devuelve varios trozos del mismo archivo, de abajo arriba para que las posiciones leídas sigan valiendo. */
export function revertHunks(content: string, hunks: readonly ParsedHunk[]): string {
  return [...hunks].sort((a, b) => b.newStart - a.newStart).reduce(revertHunk, content);
}

/* ---------- Qué archivos tocó una sesión ---------- */

const EDIT_TOOLS = /^(edit|write|multiedit|notebookedit|apply_patch|patch|str_replace_editor|create)$/i;

/**
 * Rutas (relativas a la carpeta de trabajo) que la conversación editó con sus herramientas. Es la única
 * atribución posible cuando la sesión trabaja en la carpeta del proyecto: lo que cambió por una orden de shell
 * no aparece aquí.
 */
export function touchedPaths(chat: ChatDocument, root?: string): Set<string> {
  const paths = new Set<string>();
  for (const message of chat.messages) for (const part of message.parts) {
    if (part['type'] !== 'tool' || typeof part['name'] !== 'string' || typeof part['detail'] !== 'string' || !EDIT_TOOLS.test(part['name'])) continue;
    for (const raw of part['detail'].split(', ')) {
      let path = raw.trim();
      if (root && path.startsWith(`${root}/`)) path = path.slice(root.length + 1);
      path = path.replace(/^\.\//, '');
      if (path && !path.startsWith('/')) paths.add(path);
    }
  }
  return paths;
}

/* ---------- Mensajes a la sesión ---------- */

/** El mensaje de «Pedir cambios»: un comentario por línea, con la ruta completa y el tramo. */
export function changesMessage(review: Review, comments: readonly ReviewComment[]): string {
  const lines = comments.map(comment => {
    const file = review.files.find(item => item.id === comment.fileId);
    return `- ${file?.path ?? comment.fileId}, ${comment.label}: ${comment.text}`;
  });
  return `Revisé tus cambios en ${review.branch}. Antes de integrar, atiende ${comments.length === 1 ? 'este comentario' : `estos ${comments.length} comentarios`}:\n${lines.join('\n')}`;
}

/** El mensaje de «Pedir que lo resuelva». */
export function resolveMessage(branch: string, base: string, conflicts: readonly string[], queue: boolean): string {
  const where = conflicts.length ? ` en ${conflicts.slice(0, 10).join(', ')}${conflicts.length > 10 ? '…' : ''}` : '';
  return `Tu rama ${branch} choca con ${base}${where}. Trae ${base} a tu rama (\`git merge ${base}\`), resuelve los conflictos, vuelve a pasar las pruebas y deja el resultado en un commit${queue ? '; después solicita de nuevo la incorporación' : ''}. No toques la rama ${base}.`;
}

const GENERATED = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|[^/]+\.snap)$/;
export const isGenerated = (path: string) => GENERATED.test(path);

/** Id de archivo estable entre lecturas (sale de la ruta) y válido como atributo y selector. */
export function fileId(path: string, taken: ReadonlySet<string>): string {
  let id = `file-${signature(path)}`;
  while (taken.has(id)) id += 'b';
  return id;
}

/** Archivos de revisión a partir de la lista de `repo.changes` y el diff de cada uno. */
export interface ChangeEntry { path: string; originalPath?: string; status: string; added: number | null; removed: number | null; committed?: boolean; uncommitted?: boolean }
export function toReviewFile(entry: ChangeEntry, id: string, diff: ParsedDiff | null, conflict: boolean): ReviewFile {
  const binary = diff?.binary || (entry.added === null && entry.removed === null && entry.status !== 'D');
  const kind: ReviewFile['kind'] = binary ? 'binary' : entry.status === 'A' ? 'new' : entry.status === 'D' ? 'deleted' : entry.status === 'R' ? 'renamed' : 'modified';
  return {
    id, path: entry.path, kind, hunks: diff && !binary ? diff.hunks.map(({ oldStart: _old, newStart: _new, oldNoNewline: _a, newNoNewline: _b, ...hunk }) => hunk) : [],
    ...(entry.originalPath ? { from: entry.originalPath } : {}), ...(isGenerated(entry.path) ? { generated: true } : {}), ...(conflict ? { conflict: true } : {}),
    ...(kind === 'deleted' && entry.removed != null ? { removedLines: entry.removed } : {}),
  };
}
