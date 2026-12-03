/**
 * Modelo de datos de la mesa: proyectos y sesiones de agentes. Estado: alpha.
 * Agrupa por estado con el orden «lo que te necesita primero», heredado de V3.
 */
import type { IconName } from '../../components/Icon/icons';
import { STATUS_LABEL, type StatusKey } from '../../components/Status/Status';

export type SidebarAmbient = 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'yellow' | 'green' | 'cyan';

export interface SidebarProject {
  id: string;
  name: string;
  branch: string;
  /** Color del proyecto: tiñe su lienzo y colorea su marca. */
  ambient: SidebarAmbient;
  /** Iniciales de su marca; por defecto salen del nombre. */
  initials?: string;
  /** Imagen del repositorio (avatar de la organización) para la marca `avatar`. */
  avatar?: string;
}

export type SidebarAgent = 'claude' | 'codex' | 'opencode' | 'terminal';

export const SIDEBAR_AGENT_LABEL: Record<SidebarAgent, string> = {
  claude: 'Claude',
  codex: 'Codex',
  opencode: 'OpenCode',
  terminal: 'Terminal',
};

/** La marca de cada agente; una terminal lleva el icono de terminal. */
export const SIDEBAR_AGENT_ICON: Record<SidebarAgent, IconName> = {
  claude: 'claude',
  codex: 'codex',
  opencode: 'opencode',
  terminal: 'terminal',
};

export interface SidebarSession {
  id: string;
  projectId: string;
  title: string;
  agent: SidebarAgent;
  status: StatusKey;
  /** Palabra concreta del estado («Permiso», «Pregunta»); por defecto la del estado. */
  word?: string;
  /** Hace cuánto cambió, ya formateado («3 min»). */
  updated?: string;
  /** Cuánto lleva abierta, ya formateado («1 h 12 min»); si terminó, cuánto duró. */
  duration?: string;
  /** Progreso del plan de la card, si tiene. */
  plan?: { done: number; total: number };
}

export type SidebarStateGroup = 'attention' | 'working' | 'rest';

export const SIDEBAR_STATE_GROUP_LABEL: Record<SidebarStateGroup, string> = {
  attention: 'Te necesitan',
  working: 'Trabajando',
  rest: 'En reposo',
};

export const stateGroupOf = (status: StatusKey): SidebarStateGroup =>
  status === 'attention' || status === 'error' ? 'attention' : status === 'working' ? 'working' : 'rest';

export const needsYou = (session: SidebarSession) => stateGroupOf(session.status) === 'attention';

export const sessionWord = (session: SidebarSession) => session.word ?? STATUS_LABEL[session.status];

const GROUP_ORDER: readonly SidebarStateGroup[] = ['attention', 'working', 'rest'];

export interface SidebarGroup {
  id: SidebarStateGroup;
  label: string;
  sessions: SidebarSession[];
}

/** Por estado: te necesitan, trabajando, en reposo. Los grupos vacíos no se muestran. */
export function groupByState(sessions: readonly SidebarSession[]): SidebarGroup[] {
  return GROUP_ORDER.map((key) => ({
    id: key,
    label: SIDEBAR_STATE_GROUP_LABEL[key],
    sessions: sessions.filter((session) => stateGroupOf(session.status) === key),
  })).filter((group) => group.sessions.length > 0);
}
