import type { IconName } from '../../components/Icon/icons';
import type { MesaSpace, SidebarProject, SidebarSession } from './model';

/** Lo que vive en el lienzo además de las sesiones. */
export type MapKind = 'browser' | 'note' | 'editor' | 'terminal';

export const MAP_KIND: Record<MapKind, { icon: IconName; label: string }> = {
  browser: { icon: 'browser', label: 'Navegador' },
  note: { icon: 'note', label: 'Nota' },
  editor: { icon: 'code', label: 'Editor' },
  terminal: { icon: 'terminal', label: 'Terminal' },
};

export interface MapItem {
  id: string;
  kind: MapKind;
  title: string;
  projectId: string;
}

export interface Provider {
  id: string;
  label: string;
  /** Conectado y con sesión iniciada. */
  connected: boolean;
  /** Uso de la ventana más cargada, 0–100. Sin dato si no está conectado. */
  percent?: number;
  /** Nombre de esa ventana («5 h», «semana»). */
  window?: string;
}

export const mapItems: MapItem[] = [
  { id: 'm1', kind: 'browser', title: 'localhost:6006 · Storybook', projectId: 'design' },
  { id: 'm2', kind: 'note', title: 'Decisiones de la mesa', projectId: 'design' },
  { id: 'm3', kind: 'editor', title: 'Sidebar.tsx', projectId: 'design' },
  { id: 'm4', kind: 'terminal', title: 'npm run storybook', projectId: 'phantom' },
  { id: 'm5', kind: 'browser', title: 'docs.conductor.build', projectId: 'phantom' },
];

export const providers: Provider[] = [
  { id: 'claude', label: 'Claude', connected: true, percent: 62, window: '5 h' },
  { id: 'codex', label: 'Codex', connected: true, percent: 88, window: 'semana' },
  { id: 'opencode', label: 'OpenCode', connected: false },
];

export const projects: SidebarProject[] = [
  { id: 'phantom', name: 'phantom-workspace', branch: 'main', ambient: 'blue' },
  { id: 'design', name: 'phantom_workspace_refactor', branch: 'sidebar', ambient: 'purple' },
  { id: 'mobile', name: 'phantom-mobile', branch: 'main', ambient: 'green' },
  { id: 'empires', name: 'pixel empires', branch: 'combate', ambient: 'orange' },
];

/** Espacios de cada proyecto, en el orden del selector (Alt 1–9 sigue este orden). */
export const spaces: MesaSpace[] = [
  { id: 'design-mesa', projectId: 'design', name: 'Mesa', working: 1 },
  { id: 'design-sesiones', projectId: 'design', name: 'Sesiones en el lienzo', attention: 1, working: 2 },
  { id: 'design-revision', projectId: 'design', name: 'Revisión de cambios' },
  { id: 'design-tokens', projectId: 'design', name: 'Tokens y materiales' },
  { id: 'design-titi', projectId: 'design', name: 'Titi organiza', working: 1 },
  { id: 'phantom-host', projectId: 'phantom', name: 'Host y PTY', attention: 2 },
  { id: 'phantom-previews', projectId: 'phantom', name: 'Previews por sesión', working: 1 },
  { id: 'phantom-integracion', projectId: 'phantom', name: 'Integración' },
  { id: 'mobile-push', projectId: 'mobile', name: 'Notificaciones', working: 1 },
  { id: 'empires-combate', projectId: 'empires', name: 'Combate', attention: 1 },
  { id: 'empires-mapa', projectId: 'empires', name: 'Mapa del mundo' },
];

/** Los espacios de un proyecto. */
export const spacesOf = (projectId: string) => spaces.filter((space) => space.projectId === projectId);

export const sessions: SidebarSession[] = [
  { id: 's1', projectId: 'design', title: 'Barra lateral con primitivas', agent: 'claude', status: 'working', updated: 'ahora', duration: '1 h 12 min', plan: { done: 2, total: 5 } },
  { id: 's2', projectId: 'phantom', title: 'Migrar tokens de V3', agent: 'claude', status: 'attention', word: 'Permiso', updated: '2 min', duration: '25 min' },
  { id: 's3', projectId: 'design', title: 'Estado vacío del lienzo', agent: 'opencode', status: 'done', word: 'Terminó', updated: '8 min', duration: '40 min' },
  { id: 's4', projectId: 'phantom', title: 'PTY resize en Wayland', agent: 'codex', status: 'error', word: 'Falló un check', updated: '12 min', duration: '18 min', plan: { done: 3, total: 6 } },
  { id: 's5', projectId: 'mobile', title: 'Notificaciones push', agent: 'claude', status: 'working', updated: '1 min', duration: '6 min' },
  { id: 's6', projectId: 'phantom', title: 'Servidor de desarrollo', agent: 'terminal', status: 'paused', updated: '1 h', duration: '2 h 5 min' },
  { id: 's7', projectId: 'empires', title: 'Balance de unidades', agent: 'claude', status: 'attention', word: 'Pregunta', updated: '25 min', duration: '52 min' },
  { id: 's8', projectId: 'design', title: 'Tipografía Onest y Commit Mono', agent: 'claude', status: 'done', word: 'Terminó', updated: '3 h', duration: '3 h 20 min', plan: { done: 4, total: 4 } },
];

/** Más de veinte sesiones, para ver la barra y el riel bajo carga. */
export const busySessions: SidebarSession[] = Array.from({ length: 24 }, (_, index) => {
  const base = sessions[index % sessions.length]!;
  return { ...base, id: `b${index}`, title: `${base.title} ${Math.floor(index / sessions.length) + 1}` };
});
