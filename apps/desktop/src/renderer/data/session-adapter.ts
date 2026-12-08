/**
 * Adaptador de una conversación del host (`chat.get`) a la `Session` del sistema de diseño. Puro: no llama
 * al host ni guarda estado. Lo que el host no publica no se inventa.
 */
import type { Session, SessionPart, SessionQuestion } from '@ds/patterns/session';
import type { SessionDocument, WorkspaceSnapshot } from '../../shared/workspace';

const string = (value: unknown) => typeof value === 'string' ? value : '';
const requiredString = (value: unknown): string => { if (typeof value !== 'string') throw new Error('El host envió una parte de mensaje no soportada'); return value; };
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};
const status = <T extends string>(value: unknown, allowed: readonly T[]): T => {
  if (typeof value !== 'string' || !allowed.includes(value as T)) throw new Error('El host envió un estado de mensaje no soportado');
  return value as T;
};
function part(value: Record<string, unknown>): SessionPart {
  const type = value['type'];
  if (type === 'text' || type === 'thinking' || type === 'notice') return { type, text: requiredString(value['text']) };
  if (type === 'tool') return {
    type, id: requiredString(value['id']), name: requiredString(value['name']), detail: requiredString(value['detail']),
    status: status(value['status'], ['done', 'error', 'stopped', 'running'] as const),
    ...(typeof value['output'] === 'string' ? { output: value['output'] } : {}),
  };
  if (type === 'permission') {
    if (value['danger'] !== undefined && typeof value['danger'] !== 'boolean') throw new Error('El host envió una clasificación de permiso no soportada');
    return {
    type, id: requiredString(value['id']), tool: requiredString(value['tool']), detail: requiredString(value['detail']), reason: string(value['reason']), danger: value['danger'] === true,
    status: status(value['status'], ['allowed', 'always', 'denied', 'cancelled', 'pending'] as const),
  }; }
  if (type === 'question') return {
    type, id: string(value['id']), status: status(value['status'], ['answered', 'skipped', 'cancelled', 'pending'] as const),
    questions: (Array.isArray(value['questions']) ? value['questions'] : []).map((raw): SessionQuestion => {
      const question = object(raw);
      return { question: requiredString(question['question']), header: string(question['header']), multiSelect: question['multiSelect'] === true, options: (Array.isArray(question['options']) ? question['options'] : []).map(raw => ({ label: requiredString(object(raw)['label']), description: string(object(raw)['description']) })) };
    }),
  };
  return { type: 'notice', text: `Parte del host aún no representada: ${string(type)}` };
}
export function toSession(document: SessionDocument, project?: WorkspaceSnapshot['project']): Session {
  const chat = document.chat;
  return {
    id: document.id, title: document.title, provider: chat.provider, view: 'chat', running: chat.running,
    permissionMode: chat.mode,
    ...(project ? { project: { name: project.name, branch: project.branch } } : {}),
    model: { ...(chat.model ? { requested: chat.model } : {}), ...(chat.meta?.model ? { observed: chat.meta.model } : {}), ...(chat.reasoning?.[chat.provider] ? { effort: chat.reasoning[chat.provider] } : {}) },
    messages: chat.messages.map(message => ({ id: message.id, role: message.role, status: message.status ?? 'done', parts: message.parts.map(part) })),
    queue: chat.queue,
  };
}
