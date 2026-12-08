/**
 * Los comentarios del lienzo vistos por la mesa: qué hilos tocan al espacio en pantalla, dónde va cada pin y
 * cómo se cuenta cada hilo con las piezas del sistema de diseño (`CommentThread`). Puro: se prueba con `node --test`.
 */
import type { CommentThread } from '@ds/patterns/canvas';
import type { StatusKey } from '@ds/components/Status';
import { assigneeOf, commentAge, commentSpace, pinPoint, repliesOf, type CanvasCommentDocument } from '../../../shared/canvas-comments';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Un pin en pantalla: el hilo y su punto del plano. */
export interface PlacedComment {
  comment: CanvasCommentDocument;
  /** Punto del plano donde se clava. */
  x: number;
  y: number;
}

/** Lo que la mesa sabe de un nodo para colocar sus hilos: su caja y su espacio. `undefined`: ya no está. */
export type NodeLookup = (id: string) => { box: Box; spaceId: string } | undefined;

/**
 * Los hilos del espacio en pantalla, con su punto. Un hilo clavado en un nodo vive donde viva su nodo (si se
 * pasa a otro espacio, se va con él) y no se pinta si el nodo está cerrado o ya no existe. Uno del lienzo cuyo
 * espacio se borró es del principal, como todo lo demás.
 */
export function placedComments(comments: readonly CanvasCommentDocument[], spaceId: string, node: NodeLookup, spaceExists: (id: string) => boolean): PlacedComment[] {
  const out: PlacedComment[] = [];
  for (const comment of comments) {
    const found = comment.nodeId ? node(comment.nodeId) : undefined;
    const space = commentSpace(comment, () => found?.spaceId);
    if (space === undefined || (space && spaceExists(space) ? space : '') !== spaceId) continue;
    const point = pinPoint(comment, found?.box);
    if (point) out.push({ comment, ...point });
  }
  return out;
}

/** Cómo va lo encargado: la palabra y el tono de la sesión que lo tiene, si sigue abierta. */
export type SessionWord = (sessionId: string) => { title: string; tone: StatusKey; word: string } | undefined;

const HANDOFF_WORD: Record<NonNullable<CanvasCommentDocument['handoff']>['status'], { tone: StatusKey; word: string }> = {
  sending: { tone: 'working', word: 'Enviando' },
  sent: { tone: 'done', word: 'Enviado' },
  queued: { tone: 'paused', word: 'En cola' },
  failed: { tone: 'error', word: 'No se envió' },
  uncertain: { tone: 'attention', word: 'Envío dudoso' },
};

/** El hilo como lo pintan `CommentPins` y `CommentThreads`. `at` lo pone quien lo clava. */
export function toThread(comment: CanvasCommentDocument, now: number, session: SessionWord): CommentThread {
  const first = comment.messages[0]!;
  const replies = repliesOf(comment).length;
  const assigned = assigneeOf(comment);
  const live = assigned ? session(assigned.sessionId) : undefined;
  return {
    id: comment.id,
    author: first.author,
    text: first.text,
    age: commentAge(first.createdAt, now),
    ...(replies ? { replies } : {}),
    /* Encargado a una sesión; si no, entregado a Phantom por el host (el texto lo nombró con @phantom). */
    ...(assigned
      ? { assignee: { kind: 'session' as const, title: live?.title ?? assigned.title }, ...(live ? { outcome: { tone: live.tone, word: live.word } } : {}) }
      : comment.handoff
        ? { assignee: { kind: 'titi' as const, title: 'Phantom' }, outcome: HANDOFF_WORD[comment.handoff.status] }
        : {}),
    ...(comment.resolved ? { resolved: true } : {}),
  };
}
