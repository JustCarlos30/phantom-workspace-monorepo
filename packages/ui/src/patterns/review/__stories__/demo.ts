/**
 * Lo que una maqueta hace con una revisión entre vueltas: lo que descartaste deja de estar, lo que pediste
 * vuelve tocado y lo que habías visto sigue visto. Para las stories; en la app la revisión sale del Git del
 * worktree de la sesión.
 */
import type { ReviewComment } from '../DiffFile';
import { reviewTotals, type Review } from '../model';

/** Lo que dejaste hecho en una vuelta. */
export interface ReviewPass {
  viewed: readonly string[];
  discardedFiles: readonly string[];
  discardedHunks: readonly string[];
}

/** La revisión sin lo descartado: en el worktree volvió a estar como en la base. */
export function withoutDiscarded(review: Review, pass: Pick<ReviewPass, 'discardedFiles' | 'discardedHunks'>): Review {
  const files = review.files
    .filter((file) => !pass.discardedFiles.includes(file.id))
    .map((file) => ({ ...file, hunks: file.hunks.filter((hunk) => !pass.discardedHunks.includes(hunk.id)) }))
    .filter((file) => file.hunks.length > 0 || file.kind === 'deleted');
  return { ...review, files };
}

/** Las cuentas que enseña el nodo, ya sin lo descartado. */
export const remainingChanges = (review: Review, pass: Pick<ReviewPass, 'discardedFiles' | 'discardedHunks'>) => reviewTotals(withoutDiscarded(review, pass));

const quote = (text: string) => (text.length > 72 ? `${text.slice(0, 71).trimEnd()}…` : text);

/**
 * La vuelta siguiente, tras pedir cambios: su archivo «cambió desde que lo viste» y deja de contar como
 * visto. Si la sesión da sus pasos (Claude, OpenCode), cada bloque comentado lo firma un paso nuevo que cita
 * lo que pediste; sin historia (Codex, terminal) no se inventa.
 */
export function afterChanges(review: Review, pass: ReviewPass, comments: readonly ReviewComment[]): Review {
  const base = withoutDiscarded(review, pass);
  const touched = new Set(comments.map((comment) => comment.fileId));
  const steps = review.files.flatMap((file) => file.hunks.flatMap((hunk) => (hunk.step ? [hunk.step.index] : [])));
  const step = steps.length ? Math.max(...steps) + 1 : undefined;
  const said = new Map<string, string>();
  if (step != null) for (const comment of comments) if (!said.has(comment.hunkId)) said.set(comment.hunkId, `Atiende tu comentario: «${quote(comment.text)}»`);
  return {
    ...base,
    files: base.files.map((file) =>
      touched.has(file.id)
        ? {
            ...file,
            changedSinceViewed: true,
            hunks: file.hunks.map((hunk) => (step != null && said.has(hunk.id) ? { ...hunk, step: { index: step, tool: 'Edit', said: said.get(hunk.id) } } : hunk)),
          }
        : { ...file, changedSinceViewed: false },
    ),
    viewed: pass.viewed.filter((id) => !touched.has(id) && base.files.some((file) => file.id === id)),
  };
}

/**
 * La vuelta siguiente, tras pedir que resuelva el conflicto: ya no choca. Lo que chocaba vuelve tocado: si lo
 * habías visto, «cambió desde que lo viste».
 */
export function afterResolving(review: Review, pass: ReviewPass): Review {
  const base = withoutDiscarded(review, pass);
  const touched = new Set(base.files.filter((file) => file.conflict).map((file) => file.id));
  return {
    ...base,
    integration: 'ready',
    files: base.files.map((file) => ({ ...file, conflict: false, changedSinceViewed: touched.has(file.id) && pass.viewed.includes(file.id) })),
    viewed: pass.viewed.filter((id) => !touched.has(id) && base.files.some((file) => file.id === id)),
  };
}
