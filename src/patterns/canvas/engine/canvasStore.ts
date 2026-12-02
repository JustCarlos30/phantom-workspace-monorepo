import type { Camera } from './camera';

export interface CanvasState {
  camera: Camera;
  /** Id de la tarea seleccionada o enfocada. */
  selection: string | null;
}

export interface CanvasStore {
  get(workspaceId: string): CanvasState | undefined;
  set(workspaceId: string, state: Partial<CanvasState>): void;
  /** Estado serializable (JSON). */
  serialize(): string;
  hydrate(json: string): void;
}

/** Mapa `workspaceId → { camera, selection }`, uno por repo. Vive fuera de React. */
export function createCanvasStore(): CanvasStore {
  const states = new Map<string, CanvasState>();
  return {
    get: (workspaceId) => states.get(workspaceId),
    set(workspaceId, state) {
      const current = states.get(workspaceId) ?? { camera: { x: 0, y: 0, z: 1 }, selection: null };
      states.set(workspaceId, { ...current, ...state });
    },
    serialize: () => JSON.stringify(Object.fromEntries(states)),
    hydrate(json) {
      states.clear();
      const parsed = JSON.parse(json) as Record<string, CanvasState>;
      for (const [id, state] of Object.entries(parsed)) states.set(id, state);
    },
  };
}
