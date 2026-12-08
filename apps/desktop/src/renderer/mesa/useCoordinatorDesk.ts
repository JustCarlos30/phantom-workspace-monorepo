/**
 * El cableado del coordinador con la mesa, fuera de `Mesa.tsx`: entrega el puerto de órdenes a la fuente,
 * trae los avisos de todos los proyectos y resuelve lo que se pulsa en ellos. Sin coordinador (la demo), no
 * hace nada y devuelve listas vacías.
 */
import type { PhantomAlert } from '@ds/patterns/mesa';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { alertItemId, attentionAlerts, COORDINATOR_ALERT } from '../coordinator/alerts';
import { coordinatorPending, type CoordinatorDesk, type DeskFeed } from '../coordinator/conversation';
import type { MesaOrderPort } from '../coordinator/desk';
import { historyTurns, type HistoryTurn } from '../coordinator/history';

export interface CoordinatorDeskView {
  /** Avisos que la mesa no ve por sí misma: otros proyectos, terminales y el propio Phantom. */
  alerts: PhantomAlert[];
  /** Resuelve la acción de un aviso suyo. `false`: el aviso no es del coordinador. */
  onAlert(alertId: string): boolean;
  onAlertChoice(alertId: string, choice: string): boolean;
  /** Cómo va el hilo de Phantom, para el pie de la conversación: uso de contexto que reporta el motor o por qué no está. */
  status?: string;
  /**
   * Los turnos que el host guarda del hilo del proyecto abierto, leídos una vez por proyecto (al abrir la app o
   * al cambiar de proyecto): la isla empieza con ellos en vez de vacía.
   */
  history?: { projectId: string; turns: HistoryTurn[] };
  /** Detiene la respuesta en curso de Phantom. Sin coordinador, no existe. */
  stop?: () => void;
}

/** Una línea sobre el hilo: no conectado, compactando o cuánto contexto lleva. Sin dato del motor, nada. */
export function coordinatorLine(coordinator: DeskFeed['coordinator']): string | undefined {
  if (!coordinator) return undefined;
  if (coordinator.phase === 'off') return 'Phantom sin conexión';
  if (coordinator.phase === 'compacting') return 'Phantom guarda en memoria y resume el hilo…';
  return coordinator.context ? `Contexto de Phantom: ${Math.round(coordinator.context.ratio * 100)} %` : undefined;
}

export function useCoordinatorDesk(desk: CoordinatorDesk | undefined, port: MesaOrderPort, scope: { activeProjectId: string; liveIds: readonly string[] }, act: (work: Promise<unknown>) => void): CoordinatorDeskView {
  const [feed, setFeed] = useState<DeskFeed>({ attention: null, coordinator: null });
  const portRef = useRef(port);
  portRef.current = port;
  /* Sesión a la que ir cuando llegue el proyecto que se acaba de pedir. */
  const arriving = useRef<{ projectId: string; nodeId: string } | null>(null);
  const [history, setHistory] = useState<CoordinatorDeskView['history']>();
  const hydrated = useRef<string | null>(null);

  useEffect(() => {
    if (!desk) return;
    /* El puerto es estable y lee siempre la mesa de ahora. */
    const stable = new Proxy({} as MesaOrderPort, { get: (_target, key) => (...args: unknown[]) => (portRef.current[key as keyof MesaOrderPort] as (...values: unknown[]) => unknown)(...args) });
    const detach = desk.attach(stable), unwatch = desk.watch((next) => {
      setFeed(next);
      /* La primera foto con conversación de cada proyecto trae su historial; las siguientes ya las sigue la isla. */
      const { coordinator } = next;
      if (coordinator?.chat && coordinator.projectId && hydrated.current !== coordinator.projectId) {
        hydrated.current = coordinator.projectId;
        setHistory({ projectId: coordinator.projectId, turns: historyTurns(coordinator.chat) });
      }
    });
    return () => { detach(); unwatch(); };
  }, [desk]);

  const live = scope.liveIds.join('\n');
  useEffect(() => {
    const target = arriving.current;
    if (!target || target.projectId !== scope.activeProjectId || !scope.liveIds.includes(target.nodeId)) return;
    arriving.current = null;
    portRef.current.openSession(target.nodeId);
  }, [scope.activeProjectId, live]);

  const alerts = useMemo(
    () => attentionAlerts(feed.attention, feed.coordinator, { activeProjectId: scope.activeProjectId, liveIds: new Set(scope.liveIds) }),
    [feed, scope.activeProjectId, live],
  );

  const onAlert = useCallback((alertId: string) => {
    if (!desk) return false;
    if (alertId === COORDINATOR_ALERT) {
      const pending = coordinatorPending(feed.coordinator);
      // Phantom no tiene nodo donde contestar: el aviso es su única superficie, también para lo delicado («Siempre» no se ofrece).
      if (pending?.type === 'permission') act(desk.answerPermission(pending.id, 'allow'));
      return true;
    }
    const item = feed.attention?.items.find((entry) => entry.id === alertItemId(alertId));
    if (!item) return false;
    if (item.projectId !== scope.activeProjectId) {
      arriving.current = item.nodeId ? { projectId: item.projectId, nodeId: item.nodeId } : null;
      act(desk.openProject(item.projectId));
    } else if (item.nodeId && scope.liveIds.includes(item.nodeId)) portRef.current.openSession(item.nodeId);
    return true;
  }, [desk, feed, scope.activeProjectId, live, act]);

  const onAlertChoice = useCallback((alertId: string, choice: string) => {
    if (!desk || alertId !== COORDINATOR_ALERT) return alertItemId(alertId) != null;
    const pending = coordinatorPending(feed.coordinator);
    if (pending?.type === 'permission' && (choice === 'deny' || (choice === 'always' && !pending.danger))) act(desk.answerPermission(pending.id, choice));
    return true;
  }, [desk, feed, act]);

  const stop = useCallback(() => { if (desk) act(desk.stop()); }, [desk, act]);

  return { alerts, onAlert, onAlertChoice, status: desk ? coordinatorLine(feed.coordinator) : undefined, history, ...(desk ? { stop } : {}) };
}
