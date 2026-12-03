import type { IconName } from '../../components/Icon/icons';
import type { SidebarProject, SidebarSession } from './model';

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

/** Avatar de ejemplo, local (sin red): lo que daría la organización del repositorio. */
const PHANTOM_AVATAR = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f7cff"/><stop offset="1" stop-color="#1a1f4d"/></linearGradient></defs><rect width="40" height="40" fill="url(#g)"/><path d="M12 30V16a8 8 0 0 1 16 0v14l-4-3-4 3-4-3z" fill="#fff"/><circle cx="17" cy="17" r="1.6" fill="#1a1f4d"/><circle cx="23" cy="17" r="1.6" fill="#1a1f4d"/></svg>',
)}`;

export const projects: SidebarProject[] = [
  { id: 'phantom', name: 'phantom-workspace', branch: 'main', ambient: 'blue', avatar: PHANTOM_AVATAR },
  { id: 'design', name: 'phantom_workspace_refactor', branch: 'sidebar', ambient: 'purple' },
  { id: 'mobile', name: 'phantom-mobile', branch: 'main', ambient: 'green' },
  { id: 'empires', name: 'pixel empires', branch: 'combate', ambient: 'orange' },
];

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
