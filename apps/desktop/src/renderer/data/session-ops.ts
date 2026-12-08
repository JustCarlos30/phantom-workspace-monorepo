/**
 * Lo que la mesa necesita de la sesión completa además de la conversación: la vista (proveedores, catálogos,
 * árboles y archivadas) y las órdenes fuera del turno. La fuente del host lo implementa sobre el preload.
 */
import type { SessionProvider, SessionTreeData } from '@ds/patterns/session';
import type { WorkspaceSnapshot } from '../../shared/workspace';
import { EMPTY_SESSION_EXTRAS, type PermissionModeId, type SessionAction, type SessionActionResult, type SessionExtras } from '../../shared/session';
import { isArchived, toSessionTree } from './session-adapter';

export interface SessionsView {
  extras: SessionExtras;
  /** Árbol por id de sesión: solo las que tienen plan o subagentes. */
  trees: Record<string, SessionTreeData>;
  /** Sesiones archivadas en el host: no están en el lienzo y se pueden restaurar. */
  archived: { id: string; title: string; provider: SessionProvider }[];
}

export const EMPTY_SESSIONS_VIEW: SessionsView = { extras: EMPTY_SESSION_EXTRAS, trees: {}, archived: [] };

/** El árbol de cada documento ya visto: el mismo documento da el mismo árbol (el mismo objeto). */
const trees = new WeakMap<WorkspaceSnapshot['sessions'][number], SessionTreeData | null>();

/**
 * La vista de sesiones de una foto del proyecto. Con `before` (la vista anterior), devuelve esa misma si nada
 * cambió: quien la guarda en estado no vuelve a pintar por una foto que solo trae texto de una conversación.
 */
export function sessionsView(state: Pick<WorkspaceSnapshot, 'sessions' | 'extras'>, before?: SessionsView): SessionsView {
  const next: Record<string, SessionTreeData> = {};
  for (const document of state.sessions) {
    let tree = trees.get(document);
    if (tree === undefined) { tree = (isArchived(document) ? undefined : toSessionTree(document)) ?? null; trees.set(document, tree); }
    if (tree) next[document.id] = tree;
  }
  const view: SessionsView = {
    extras: state.extras ?? EMPTY_SESSION_EXTRAS, trees: next,
    archived: state.sessions.filter(isArchived).map(document => ({ id: document.id, title: document.title, provider: document.chat.provider })),
  };
  if (!before || before.extras !== view.extras || JSON.stringify(before.archived) !== JSON.stringify(view.archived)) return view;
  const ids = Object.keys(next), old = Object.keys(before.trees);
  // Dos árboles distintos con el mismo contenido (cambió otra cosa de la sesión) cuentan como el mismo.
  if (ids.length !== old.length || ids.some(id => before.trees[id] !== next[id] && JSON.stringify(before.trees[id]) !== JSON.stringify(next[id]))) return view;
  return before;
}

/** Vigilar o dejar de vigilar una sesión (preferencia del perfil): una sesión sin vigilar no avisa. */
export interface SessionWatching {
  /** Ids de las sesiones que no se vigilan. */
  muted(): Promise<string[]>;
  /** Devuelve la lista que quedó guardada. */
  watch(id: string, title: string, watch: boolean): Promise<string[]>;
}

export interface SessionOps {
  /** Una orden fuera del turno. Se confirma por promesa; el estado llega por la foto. */
  act(id: string, action: SessionAction): Promise<SessionActionResult>;
  /** Permisos con los que nacen las sesiones del proyecto. */
  setDefaultPermissionMode(mode: PermissionModeId | null): Promise<void>;
}
