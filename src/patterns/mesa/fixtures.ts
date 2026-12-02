import type { IconName } from '../../components/Icon/icons';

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
