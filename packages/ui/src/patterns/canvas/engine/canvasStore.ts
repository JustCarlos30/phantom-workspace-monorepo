import type { Camera } from './camera';

export interface CanvasState {
  camera: Camera;
  /** Id de la tarea seleccionada o enfocada. */
  selection: string | null;
}

export interface CanvasStore {
  get(workspaceId: string): CanvasState | undefined;
  set(workspaceId: string, state: Partial<CanvasState>): void;
}

/** Mapa `workspaceId → { camera, selection }`, uno por repo. Vive fuera de React; el estado es JSON plano. */
export function createCanvasStore(): CanvasStore {
  const states = new Map<string, CanvasState>();
  return {
    get: (workspaceId) => states.get(workspaceId),
    set(workspaceId, state) {
      const current = states.get(workspaceId) ?? { camera: { x: 0, y: 0, z: 1 }, selection: null };
      states.set(workspaceId, { ...current, ...state });
    },
  };
}
