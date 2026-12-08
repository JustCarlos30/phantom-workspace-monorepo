/**
 * De lo que el main leyó del host a los avisos de la isla: lo que espera a Carlos en otros proyectos, en
 * terminales y en la propia conversación de Phantom. Cada aviso dice de qué proyecto es.
 * Las sesiones del proyecto abierto que la mesa ya pinta no se repiten: su aviso (con sus botones) es el de la mesa.
 */
import type { PhantomAlert } from '@ds/patterns/mesa';
import { SESSION_PROVIDER_ICON, SESSION_PROVIDER_LABEL } from '@ds/patterns/session/model';
import type { AttentionItem, AttentionSnapshot, CoordinatorSnapshot } from '../../shared/coordinator';
import { coordinatorPending } from './conversation';

const WORD: Record<AttentionItem['kind'], string> = { permission: 'Permiso', question: 'Pregunta', review: 'Para revisar', blocked: 'Bloqueada' };
export const COORDINATOR_ALERT = 'x-coordinator';
const PREFIX = 'x-';

/** «5 min», «3 h», «2 d»: hace cuánto, sin segundos. */
export function ago(at: string | undefined, now = Date.now()): string | undefined {
  const then = at ? Date.parse(at) : NaN;
  if (Number.isNaN(then)) return undefined;
  const minutes = Math.max(0, Math.round((now - then) / 60_000));
  return minutes < 1 ? 'ahora' : minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.round(minutes / 60)} h` : `${Math.round(minutes / 1440)} d`;
}

export const alertItemId = (alertId: string) => alertId.startsWith(PREFIX) ? alertId.slice(PREFIX.length) : undefined;
/** El id de aviso de la isla para un aviso del main (el camino inverso de `alertItemId`). */
export const attentionAlertId = (itemId: string) => `${PREFIX}${itemId}`;

export interface AlertScope {
  activeProjectId: string;
  /** Sesiones que la mesa ya pinta (y ya avisa). */
  liveIds: ReadonlySet<string>;
  now?: number;
}

export function attentionAlerts(attention: AttentionSnapshot | null, coordinator: CoordinatorSnapshot | null, scope: AlertScope): PhantomAlert[] {
  const alerts: PhantomAlert[] = [];
  const own = coordinatorPending(coordinator);
  if (own) alerts.push({
    id: COORDINATOR_ALERT, notice: 'interrupt', sessionId: COORDINATOR_ALERT, title: 'Phantom', status: 'attention',
    word: own.type === 'permission' ? 'Permiso' : 'Pregunta', ask: own.ask, action: own.type === 'permission' ? 'Permitir' : 'Responder',
    ...(own.type === 'permission' ? { choices: [...(own.danger ? [] : [{ id: 'always', label: 'Siempre', aria: 'Permitir siempre en esta conversación' }]), { id: 'deny', label: 'No', aria: 'No permitir' }] } : {}),
  });
  for (const item of attention?.items ?? []) {
    const here = item.projectId === scope.activeProjectId;
    if (here && item.nodeId && scope.liveIds.has(item.nodeId)) continue;
    alerts.push({
      id: `${PREFIX}${item.id}`, notice: item.notice, sessionId: item.nodeId ?? item.id, project: item.projectName,
      title: item.title, status: 'attention', word: WORD[item.kind], ask: item.ask, action: here ? 'Ver' : 'Ir al proyecto',
      icon: item.provider ? SESSION_PROVIDER_ICON[item.provider] : item.source === 'terminal' ? 'terminal' : 'inbox',
      agent: item.provider ? SESSION_PROVIDER_LABEL[item.provider] : item.source === 'terminal' ? 'Terminal' : 'Tareas',
      at: ago(item.at, scope.now),
    });
  }
  return alerts;
}
