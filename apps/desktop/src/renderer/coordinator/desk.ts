/**
 * El puente de órdenes de mesa: lo que el coordinador puede pedirle a la mesa y cómo se ejecuta. La mesa
 * implementa `MesaOrderPort`; aquí cada orden validada se convierte en un paso de Phantom con su acción real.
 * Un id que no está en la mesa falla en el paso (y se ve), no se sustituye por otro.
 * Módulo puro: sin React ni DOM. Otros objetos del lienzo (notas, navegador) entran añadiendo órdenes al
 * catálogo (`shared/mesa-orders.ts`) y un método al puerto.
 */
import type { CommandId } from '@ds/patterns/mesa';
import { DESK_CLOSE, DESK_OPEN, type AttentionSnapshot } from '../../shared/coordinator';
import { orderNeedsApproval, type MesaOrder } from '../../shared/mesa-orders';
import type { PhantomPlanStep } from '../data/source';
import type { OutcomeRow } from './outcomes';

/** La mesa, como se le cuenta al coordinador en cada mensaje. Solo datos que ya están en pantalla. */
export interface DeskState {
  project: { id: string; name: string; branch: string } | null;
  sessions: { id: string; title: string; agent: string; state: string }[];
  tasks: { id: string; goal: string; status: string }[];
  spaces: { index: number; name: string }[];
}

/** Lo que la mesa sabe hacer cuando se lo pide el coordinador. Cada método falla con un Error legible. */
export interface MesaOrderPort {
  state(): DeskState;
  fit(): void;
  flyTo(id: string): void;
  openSession(id: string): void;
  newSession(title: string): Promise<unknown>;
  openTask(id: string): void;
  openReview(id: string): void | Promise<void>;
  goToSpace(index: number): void;
  switchProject(id: string): Promise<void>;
  sendTo(id: string, text: string): Promise<void>;
  stopSession(id: string): Promise<void>;
  closeSession(id: string): Promise<void>;
}

const COMMAND: Partial<Record<MesaOrder['do'], CommandId>> = {
  'session.new': 'session.new', 'session.open': 'session.open', 'session.stop': 'session.stop', 'session.close': 'session.close',
};
const short = (text: string, max = 60) => text.length > max ? `${text.slice(0, max - 1)}…` : text;

/** Convierte una orden en un paso con su acción. `projects`: los que el host conoce, para nombrarlos y validar. */
export function planOrder(order: MesaOrder, port: MesaOrderPort, projects: AttentionSnapshot['projects'] = []): PhantomPlanStep {
  const session = (id: string) => {
    const found = port.state().sessions.find((item) => item.id === id);
    if (!found) throw new Error('Esa sesión no está en la mesa');
    return found;
  };
  const known = (id: string) => {
    const state = port.state();
    if (!state.sessions.some((item) => item.id === id) && !state.tasks.some((item) => item.id === id)) throw new Error('Ese id no está en la mesa');
  };
  const title = (id: string) => {
    const state = port.state();
    return state.sessions.find((item) => item.id === id)?.title ?? state.tasks.find((item) => item.id === id)?.goal ?? id;
  };
  const step = (label: string, run: () => void | Promise<unknown>, extra: Partial<PhantomPlanStep> = {}): PhantomPlanStep => ({
    label: short(label), ...(COMMAND[order.do] ? { command: COMMAND[order.do] } : {}), confirm: orderNeedsApproval(order),
    run: async () => { await run(); }, ...extra,
  });
  switch (order.do) {
    case 'view.fit': return step('Ajustar la vista', () => port.fit());
    case 'view.flyTo': return step(`Ir a ${title(order.id)}`, () => { known(order.id); port.flyTo(order.id); });
    case 'session.open': return step(title(order.id), () => { session(order.id); port.openSession(order.id); });
    case 'session.new': return step(order.title, () => port.newSession(order.title));
    case 'task.open': return step(`Abrir la ficha de ${title(order.id)}`, () => {
      if (!port.state().tasks.some((item) => item.id === order.id)) throw new Error('Esa tarea no está en la mesa');
      port.openTask(order.id);
    });
    case 'review.open': return step(`Revisar ${title(order.id)}`, () => { known(order.id); return port.openReview(order.id); });
    case 'space.go': return step(`Ir al espacio ${port.state().spaces.find((space) => space.index === order.index)?.name ?? order.index}`, () => {
      if (!port.state().spaces.some((space) => space.index === order.index)) throw new Error('Ese espacio no existe en este proyecto');
      port.goToSpace(order.index);
    });
    case 'project.switch': return step(`Cambiar al proyecto ${projects.find((project) => project.id === order.id)?.name ?? order.id}`, () => {
      if (!projects.some((project) => project.id === order.id)) throw new Error('El host no conoce ese proyecto');
      return port.switchProject(order.id);
    });
    case 'session.send': return step(`${title(order.id)} · «${short(order.text, 40)}»`, () => { session(order.id); return port.sendTo(order.id, order.text); });
    case 'session.stop': return step(title(order.id), () => { session(order.id); return port.stopSession(order.id); });
    case 'session.close': return step(title(order.id), () => { session(order.id); return port.closeSession(order.id); });
  }
}

const MAX_ROWS = 40;

/**
 * El estado de la mesa que acompaña a cada mensaje. `turn` identifica el mensaje para encontrar su respuesta.
 * `outcomes`: qué pasó con las órdenes de turnos anteriores que el agente aún no sabe (`./outcomes`).
 */
export function deskBlock(turn: string, state: DeskState, attention: AttentionSnapshot | null, outcomes: readonly OutcomeRow[] = []): string {
  const body = {
    proyecto: state.project,
    sesiones: state.sessions.slice(0, MAX_ROWS),
    tareas: state.tasks.slice(0, MAX_ROWS),
    espacios: state.spaces,
    proyectos: attention?.projects.slice(0, MAX_ROWS) ?? [],
    teEsperan: attention?.items.slice(0, MAX_ROWS).map(({ projectId, projectName, nodeId, kind, title, ask, source }) => ({ projectId, projectName, ...(nodeId ? { id: nodeId } : {}), kind, source, title, ask })) ?? [],
    ...(outcomes.length ? { resultadosDeOrdenes: outcomes.slice(0, MAX_ROWS) } : {}),
    ...(attention && attention.status.state !== 'connected' ? { avisos: 'sin conexión con el host: la lista de otros proyectos puede faltar' } : {}),
  };
  // «<» escapado: un título no puede cerrar el bloque ni abrir otro.
  return `${DESK_OPEN} turno="${turn}">\n${JSON.stringify(body).replace(/</g, '\\u003c')}\n${DESK_CLOSE}`;
}
