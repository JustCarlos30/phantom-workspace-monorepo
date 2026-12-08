/**
 * Encargos a Phantom dentro del hilo de la sesión que los originó. El host los guarda como controladores de
 * `phantom.control` con `origin.nodeId`; aquí se cruzan con la tarea del harness (objetivo, carril y estado) y se
 * colocan en el turno en que se pidieron. Puro: no llama a nadie. Lo que no se sabe no se inventa: sin la tarea
 * en el feed, el hilo deja una nota con el id en vez de una tarjeta con datos supuestos.
 */
import type { DelegationPart, SessionMessage, SessionPart } from '@ds/patterns/session';
import type { DelegationDocument } from '../../shared/session';
import type { SessionDocument } from '../../shared/workspace';

/** Lo que la tarjeta necesita de la tarea: lo da el feed del harness. */
export interface DelegatedTask { goal: string; lane: DelegationPart['lane']; status: string; model?: string }
export type TaskLookup = (taskId: string) => DelegatedTask | undefined;

const DISCARDED = new Set(['cancelled', 'expired', 'superseded']);
const time = (iso: string | undefined) => { const at = iso ? Date.parse(iso) : NaN; return Number.isNaN(at) ? undefined : at; };

/** Cómo acabó el encargo. Solo el último de cada tarea habla por el estado de la tarea; los anteriores, por su lanzamiento. */
function outcomeOf(delegation: DelegationDocument, task: DelegatedTask, latest: boolean): DelegationPart['outcome'] | undefined {
  if (latest) {
    if (task.status === 'completed') return 'completed';
    if (task.status === 'blocked') return 'blocked';
    if (DISCARDED.has(task.status)) return 'cancelled';
  }
  // El lanzamiento falló (o el host perdió su proceso) sin que la tarea llegara a cerrarse.
  return delegation.status === 'failed' || delegation.status === 'lost' ? 'blocked' : undefined;
}

export function delegationPart(delegation: DelegationDocument, task: DelegatedTask | undefined, latest = true): SessionPart {
  if (!task) return { type: 'notice', text: `Delegó en Phantom la tarea ${delegation.taskId}; el harness no la lista ahora.` };
  const outcome = outcomeOf(delegation, task, latest), model = delegation.model ?? task.model;
  return { type: 'delegation', id: delegation.id, taskId: delegation.taskId, goal: task.goal, lane: task.lane, ...(model ? { model } : {}), ...(outcome ? { outcome } : {}) };
}

/**
 * Reparte los encargos entre los mensajes ya convertidos: cada uno va al final de la última respuesta que empezó
 * antes que él; sin fechas que comparar, a la última respuesta; sin respuestas, a un mensaje propio al final.
 */
export function placeDelegations(messages: SessionMessage[], document: SessionDocument, taskOf: TaskLookup): SessionMessage[] {
  const delegations = [...(document.side?.delegations ?? [])].sort((a, b) => (time(a.createdAt) ?? 0) - (time(b.createdAt) ?? 0));
  if (delegations.length === 0) return messages;
  const last = new Map(delegations.map(item => [item.taskId, item.id]));
  const replies = document.chat.messages.flatMap((message, index) => message.role === 'assistant' ? [{ index, at: time(message.createdAt) }] : []);
  const extra = new Map<number, SessionPart[]>(), loose: SessionPart[] = [];
  for (const delegation of delegations) {
    const part = delegationPart(delegation, taskOf(delegation.taskId), last.get(delegation.taskId) === delegation.id);
    const at = time(delegation.createdAt);
    const home = (at === undefined ? undefined : replies.filter(reply => reply.at !== undefined && reply.at <= at).at(-1)) ?? replies.at(-1);
    if (home) extra.set(home.index, [...(extra.get(home.index) ?? []), part]); else loose.push(part);
  }
  const placed = messages.map((message, index) => extra.has(index) ? { ...message, parts: [...message.parts, ...extra.get(index)!] } : message);
  return loose.length ? [...placed, { id: `delegations:${document.id}`, role: 'assistant' as const, status: 'done' as const, parts: loose }] : placed;
}
