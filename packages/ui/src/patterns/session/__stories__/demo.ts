/**
 * Lo que una maqueta hace con una sesión cuando actúas sobre ella: las mismas llamadas que el host
 * (`chat.permission.answer`, `chat.question.answer`, `chat.send`, `chat.stop`, `chat.configure`), aplicadas
 * al fixture. Para las stories; en la app esto lo hace el host.
 */
import type { PermissionDecision } from '../SessionParts';
import type { SessionConfig } from '../SessionNode';
import type { PermissionPart, Session, SessionMessage, SessionPart } from '../model';

let seq = 0;
const uid = (prefix: string) => `${prefix}-${++seq}`;

const mapParts = (session: Session, change: (part: SessionPart) => SessionPart): Session => ({
  ...session,
  messages: session.messages.map((message) => ({ ...message, parts: message.parts.map(change) })),
});

const stillAsking = (session: Session) => session.messages.some((message) => message.parts.some((part) => (part.type === 'permission' || part.type === 'question') && part.status === 'pending'));

/** Sin nada pendiente, la conversación sigue. */
const resume = (session: Session): Session => (stillAsking(session) ? session : { ...session, running: true, updated: 'ahora' });

const PERMISSION_RESULT: Record<PermissionDecision, PermissionPart['status']> = { allow: 'allowed', always: 'always', deny: 'denied' };

export const answerPermission = (session: Session, requestId: string, decision: PermissionDecision): Session =>
  resume(mapParts(session, (part) => (part.type === 'permission' && part.id === requestId ? { ...part, status: PERMISSION_RESULT[decision] } : part)));

export const answerQuestion = (session: Session, requestId: string, answers: Record<string, string> | null): Session =>
  resume(mapParts(session, (part) => (part.type === 'question' && part.id === requestId ? { ...part, status: answers ? 'answered' : 'skipped', answers: answers ?? undefined } : part)));

/** Con el turno en marcha, el mensaje queda en espera; si no, abre un turno. */
export function send(session: Session, text: string): Session {
  if (session.running) return { ...session, queue: [...(session.queue ?? []), { id: uid('q'), text }] };
  const mine: SessionMessage = { id: uid('m'), role: 'user', status: 'done', parts: [{ type: 'text', text }] };
  const reply: SessionMessage = { id: uid('m'), role: 'assistant', status: 'streaming', parts: [{ type: 'tool', id: uid('t'), name: 'Read', detail: 'DESIGN.md', status: 'running' }] };
  return { ...session, running: true, unseen: false, updated: 'ahora', messages: [...session.messages, mine, reply] };
}

/** Detener: lo que corría queda detenido, lo pendiente sin respuesta y la cola en pausa. */
export function stop(session: Session): Session {
  const messages = session.messages.map((message, index): SessionMessage => {
    if (index !== session.messages.length - 1 || message.role !== 'assistant') return message;
    return {
      ...message,
      status: 'stopped',
      parts: message.parts.map((part): SessionPart => {
        if ((part.type === 'tool' || part.type === 'agent') && part.status === 'running') return { ...part, status: 'stopped' };
        if ((part.type === 'permission' || part.type === 'question') && part.status === 'pending') return { ...part, status: 'cancelled' };
        return part;
      }),
    };
  });
  return { ...session, running: false, compacting: false, queuePaused: (session.queue?.length ?? 0) > 0, messages };
}

/** El turno termina: lo que corría queda hecho y la respuesta acaba con lo que dice el agente. */
export function finish(session: Session, said: string, extra: SessionPart[] = []): Session {
  const messages = session.messages.map((message, index): SessionMessage => {
    if (index !== session.messages.length - 1 || message.role !== 'assistant') return message;
    const parts = message.parts.map((part): SessionPart => ((part.type === 'tool' || part.type === 'agent') && part.status === 'running' ? { ...part, status: 'done' } : part));
    return { ...message, status: 'done', parts: [...parts, ...extra, { type: 'text', text: said }] };
  });
  return { ...session, running: false, unseen: true, updated: 'ahora', messages };
}

export const configure = (session: Session, patch: SessionConfig): Session => ({
  ...session,
  provider: patch.provider ?? session.provider,
  view: patch.view ?? session.view,
  permissionMode: patch.permissionMode ?? session.permissionMode,
  /* `null` vuelve al predeterminado: se quita lo pedido (o el esfuerzo) y queda lo que el proveedor diga usar. */
  model: patch.model !== undefined || patch.effort !== undefined
    ? {
        ...(patch.model === undefined ? { requested: session.model?.requested, observed: session.model?.observed } : patch.model === null ? {} : { requested: patch.model }),
        ...(patch.effort === undefined ? { effort: session.model?.effort } : patch.effort === null ? {} : { effort: patch.effort }),
      }
    : session.model,
});

export const removeQueued = (session: Session, id: string): Session => ({ ...session, queue: session.queue?.filter((item) => item.id !== id) });
