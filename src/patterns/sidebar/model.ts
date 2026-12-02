/**
 * Modelo de la barra lateral de Phantom Workspace. Estado: alpha.
 * Hereda de V3 la agrupación por estado o por proyecto y el orden «lo que te necesita primero».
 */
import { STATUS_LABEL, type StatusKey } from '../../components/Status/Status';

export type SidebarAmbient = 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'yellow' | 'green' | 'cyan';

export interface SidebarProject {
  id: string;
  name: string;
  branch: string;
  /** Color del proyecto: tiñe su lienzo y marca su ficha. */
  ambient: SidebarAmbient;
}

export type SidebarAgent = 'claude' | 'codex' | 'opencode' | 'terminal';

export const SIDEBAR_AGENT_LABEL: Record<SidebarAgent, string> = {
  claude: 'Claude',
  codex: 'Codex',
  opencode: 'OpenCode',
  terminal: 'Terminal',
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
  /** Progreso del plan de la card, si tiene. */
  plan?: { done: number; total: number };
}

export interface SidebarUsage {
  id: string;
  label: string;
  /** 0–100. */
  percent: number;
}

export type SidebarGrouping = 'state' | 'project';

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
const priority = (session: SidebarSession) => GROUP_ORDER.indexOf(stateGroupOf(session.status));

export interface SidebarGroup {
  id: string;
  label: string;
  project?: SidebarProject;
  /** Cuántas de este grupo te necesitan (solo en la agrupación por proyecto). */
  needs: number;
  sessions: SidebarSession[];
}

/** Por estado: te necesitan, trabajando, en reposo. Los grupos vacíos no se muestran. */
export function groupByState(sessions: readonly SidebarSession[]): SidebarGroup[] {
  return GROUP_ORDER.map((key) => ({
    id: key,
    label: SIDEBAR_STATE_GROUP_LABEL[key],
    needs: 0,
    sessions: sessions.filter((session) => stateGroupOf(session.status) === key),
  })).filter((group) => group.sessions.length > 0);
}

/** Por proyecto: el activo primero y, dentro de cada uno, lo que te necesita arriba. */
export function groupByProject(
  sessions: readonly SidebarSession[],
  projects: readonly SidebarProject[],
  activeProjectId?: string,
): SidebarGroup[] {
  const ordered = [...projects].sort((a, b) => Number(b.id === activeProjectId) - Number(a.id === activeProjectId));
  return ordered.map((project) => {
    const own = sessions.filter((session) => session.projectId === project.id).sort((a, b) => priority(a) - priority(b));
    return { id: project.id, label: project.name, project, needs: own.filter(needsYou).length, sessions: own };
  });
}

export function groupSessions(
  grouping: SidebarGrouping,
  sessions: readonly SidebarSession[],
  projects: readonly SidebarProject[],
  activeProjectId?: string,
): SidebarGroup[] {
  return grouping === 'state' ? groupByState(sessions) : groupByProject(sessions, projects, activeProjectId);
}

/** Iniciales de un proyecto para su ficha: dos letras de las dos primeras palabras. */
export function projectInitials(name: string): string {
  const words = name.split(/[\s_-]+/).filter(Boolean);
  const [first = '', second = ''] = words;
  const letters = second ? `${first.charAt(0)}${second.charAt(0)}` : name.slice(0, 2);
  return letters.toLocaleUpperCase('es');
}
