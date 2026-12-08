/**
 * Frontera entre los comentarios del lienzo y el host (`comment.*`, que ya los guarda por proyecto). Lo que el
 * renderer envía se valida con esquemas estrictos; lo que llega del host se lee con tolerancia (un hilo raro
 * falta, no rompe la foto). Encargar un hilo a una sesión es un `chat.send` más una respuesta en el hilo: el
 * host no tiene otra forma de anotar a quién se encargó.
 */
import { z } from 'zod';
import { ASSIGN_AUTHOR, assignBrief, assignNote, COMMENT_LIMITS, type CanvasCommentDocument, type CommentCommand, type CommentPlace } from '../shared/canvas-comments';

const id = z.string().regex(/^[\w:-]{1,200}$/);
const text = z.string().trim().min(1).max(COMMENT_LIMITS.text);
const coordinate = z.number().finite().min(-1e7).max(1e7);

export const commentCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('add'), nodeId: id.optional(), x: coordinate, y: coordinate, spaceId: id.optional(), text }).strict(),
  z.object({ type: z.literal('reply'), id, text }).strict(),
  z.object({ type: z.literal('resolve'), id, resolved: z.boolean() }).strict(),
  z.object({ type: z.literal('remove'), id }).strict(),
  z.object({ type: z.literal('assign'), id, sessionId: id }).strict(),
]);

const messageSchema = z.object({ id: z.string().min(1), author: z.string(), text: z.string(), createdAt: z.string() }).passthrough();
const commentSchema = z
  .object({
    id: z.string().min(1),
    nodeId: z.string().nullable().optional(),
    x: z.number().finite(),
    y: z.number().finite(),
    spaceId: z.string().optional(),
    resolved: z.boolean(),
    messages: z.array(messageSchema).min(1),
    handoff: z.object({ status: z.enum(['sending', 'sent', 'queued', 'failed', 'uncertain']), error: z.string().optional() }).passthrough().optional(),
  })
  .passthrough();

/** Los hilos de un proyecto del host (`workspace.comments`), numerados como los nombra el host. Lo que no es un hilo se salta. */
export function readComments(value: unknown): CanvasCommentDocument[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw, index): CanvasCommentDocument[] => {
    const parsed = commentSchema.safeParse(raw);
    if (!parsed.success) return [];
    const { id: commentId, nodeId, x, y, spaceId, resolved, messages, handoff } = parsed.data;
    return [{
      id: commentId,
      number: index + 1,
      nodeId: nodeId ?? null,
      x,
      y,
      ...(spaceId ? { spaceId } : {}),
      resolved,
      messages: messages.map((message) => ({ id: message.id, author: message.author, text: message.text, createdAt: message.createdAt })),
      ...(handoff ? { handoff: { status: handoff.status, ...(handoff.error ? { error: handoff.error } : {}) } } : {}),
    }];
  });
}

/** Lo que este módulo necesita del proyecto abierto (`WorkspaceController.link()` más los hilos leídos). */
export interface CommentLink {
  request(method: string, payload: Record<string, unknown>): Promise<unknown>;
  project(): { id: string };
  node(id: string): { id: string; type: string; title: string } | undefined;
  session(id: string): { id: string; title: string } | undefined;
  comments(): readonly CanvasCommentDocument[];
}

const KIND_WORD: Record<string, string> = { note: 'la nota', reference: 'la imagen', browser: 'el navegador', zone: 'el grupo', terminal: 'la sesión' };

/** Ejecuta una orden ya validada contra el host. El estado nuevo llega por la foto del proyecto (`state.changed`). */
export async function runComment(link: CommentLink, command: CommentCommand): Promise<void> {
  const workspaceId = link.project().id;
  if (command.type === 'add') {
    if (command.nodeId && !link.node(command.nodeId)) throw new Error('Eso ya no está en el lienzo');
    await link.request('comment.add', { workspaceId, ...(command.nodeId ? { nodeId: command.nodeId } : {}), x: command.x, y: command.y, ...(command.spaceId && !command.nodeId ? { spaceId: command.spaceId } : {}), text: command.text });
    return;
  }
  const comment = link.comments().find((item) => item.id === command.id);
  if (!comment) throw new Error('Ese comentario ya no existe');
  if (command.type === 'reply') {
    if (comment.messages.length >= COMMENT_LIMITS.messages) throw new Error(`Un hilo admite hasta ${COMMENT_LIMITS.messages} mensajes`);
    await link.request('comment.reply', { workspaceId, id: comment.id, text: command.text });
  } else if (command.type === 'resolve') await link.request('comment.update', { workspaceId, id: comment.id, patch: { resolved: command.resolved } });
  else if (command.type === 'remove') await link.request('comment.remove', { workspaceId, id: comment.id });
  else {
    const session = link.session(command.sessionId);
    if (!session) throw new Error('La sesión no pertenece al proyecto abierto');
    const node = comment.nodeId ? link.node(comment.nodeId) : undefined;
    const place: CommentPlace = node ? { on: `${KIND_WORD[node.type] ?? 'el panel'} «${node.title}»` } : {};
    /* Primero la entrega: si falla, el hilo no dice que se encargó. */
    await link.request('chat.send', { workspaceId, nodeId: session.id, text: assignBrief(comment, place) });
    await link.request('comment.reply', { workspaceId, id: comment.id, text: assignNote(session.id, session.title), author: ASSIGN_AUTHOR });
  }
}
