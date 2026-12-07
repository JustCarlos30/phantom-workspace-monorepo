/**
 * La sesión vista desde la mesa. La línea de Phantom, la fila de la conversación y el nodo del lienzo leen
 * el mismo `sessionState`: aquí solo se le da la forma que pide cada instrumento.
 */
import type { CanvasFreeNode } from '../canvas/Canvas';
import type { SidebarSession } from '../mesa/model';
import type { PhantomAlert } from '../mesa/Phantom';
import { edgeAttention, pendingDecisions, SESSION_PROVIDER_ICON, SESSION_PROVIDER_LABEL, sessionState, type Session } from './model';
import { SESSION_NODE_SIZE } from './SessionNode';

/** La fila de la sesión en la barra o en la conversación de Phantom. */
export function railSession(session: Session, projectId: string): SidebarSession {
  const state = sessionState(session);
  const plan = session.plan ? { done: session.plan.filter((phase) => phase.status === 'done').length, total: session.plan.length } : undefined;
  return { id: session.id, projectId, title: session.title, agent: session.provider, status: state.tone, word: state.word, updated: session.updated, duration: session.duration, plan };
}

/**
 * El aviso de Phantom: la cosa (qué pide) y el verbo que la resuelve. Sale de `notice` y de nada más (ADR 0008):
 * `interrupt` va a la línea y a «Te esperan»; `waits`, solo a «Te esperan». Lo que va al resumen o no sube, no
 * da aviso.
 */
export function sessionAlert(session: Session): PhantomAlert | undefined {
  const state = sessionState(session);
  if (state.notice !== 'interrupt' && state.notice !== 'waits') return undefined;
  /* Un permiso se contesta desde el aviso: «Siempre» solo si no puede romper algo; «No» siempre. */
  const [decision] = pendingDecisions(session);
  const choices = decision?.type === 'permission'
    ? [...(decision.danger ? [] : [{ id: 'always', label: 'Siempre', aria: 'Permitir siempre en esta conversación' }]), { id: 'deny', label: 'No', aria: 'No permitir' }]
    : undefined;
  return {
    id: `a-${session.id}`,
    notice: state.notice,
    sessionId: session.id,
    title: session.title,
    status: state.tone === 'error' ? 'error' : 'attention',
    word: state.word,
    ask: state.reason,
    action: state.action?.label ?? 'Ver',
    ...(choices ? { choices } : {}),
    icon: SESSION_PROVIDER_ICON[session.provider],
    agent: SESSION_PROVIDER_LABEL[session.provider],
    at: session.updated,
  };
}

/** Separación entre nodos de sesión en el plano. */
const GAP = 48;

/** Sitio de la sesión número `index` en una rejilla de `columns` columnas. */
export const sessionSlot = (index: number, columns = 3): Pick<CanvasFreeNode, 'x' | 'y' | 'width' | 'height'> => ({
  x: (index % columns) * (SESSION_NODE_SIZE.width + GAP),
  y: Math.floor(index / columns) * (SESSION_NODE_SIZE.height + GAP),
  ...SESSION_NODE_SIZE,
});

/** Lo que el borde del lienzo enseña cuando la sesión queda fuera de vista. */
export const sessionAttention = (session: Session) => edgeAttention(sessionState(session));
