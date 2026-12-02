import type { SidebarProject, SidebarSession, SidebarUsage } from './model';

export const projects: SidebarProject[] = [
  { id: 'phantom', name: 'phantom-workspace', branch: 'main', ambient: 'blue' },
  { id: 'design', name: 'phantom_workspace_refactor', branch: 'sidebar', ambient: 'purple' },
  { id: 'mobile', name: 'phantom-mobile', branch: 'main', ambient: 'green' },
  { id: 'empires', name: 'pixel empires', branch: 'combate', ambient: 'orange' },
];

export const sessions: SidebarSession[] = [
  { id: 's1', projectId: 'design', title: 'Barra lateral con primitivas', agent: 'claude', status: 'working', updated: 'ahora', plan: { done: 2, total: 5 } },
  { id: 's2', projectId: 'phantom', title: 'Migrar tokens de V3', agent: 'claude', status: 'attention', word: 'Permiso', updated: '2 min' },
  { id: 's3', projectId: 'design', title: 'Estado vacío del lienzo', agent: 'opencode', status: 'done', word: 'Terminó', updated: '8 min' },
  { id: 's4', projectId: 'phantom', title: 'PTY resize en Wayland', agent: 'codex', status: 'error', word: 'Falló un check', updated: '12 min' },
  { id: 's5', projectId: 'mobile', title: 'Notificaciones push', agent: 'claude', status: 'working', updated: '1 min' },
  { id: 's6', projectId: 'phantom', title: 'Servidor de desarrollo', agent: 'terminal', status: 'paused', updated: '1 h' },
  { id: 's7', projectId: 'empires', title: 'Balance de unidades', agent: 'claude', status: 'attention', word: 'Pregunta', updated: '25 min' },
  { id: 's8', projectId: 'design', title: 'Tipografía Onest y Commit Mono', agent: 'claude', status: 'done', word: 'Terminó', updated: '3 h', plan: { done: 4, total: 4 } },
];

export const usage: SidebarUsage[] = [
  { id: 'claude', label: 'Claude · 5 h', percent: 62 },
  { id: 'codex', label: 'Codex · semana', percent: 88 },
];

/** Más de veinte sesiones, para ver el riel y la lista bajo carga. */
export const busySessions: SidebarSession[] = Array.from({ length: 24 }, (_, index) => {
  const base = sessions[index % sessions.length]!;
  return { ...base, id: `b${index}`, title: `${base.title} ${Math.floor(index / sessions.length) + 1}` };
});
