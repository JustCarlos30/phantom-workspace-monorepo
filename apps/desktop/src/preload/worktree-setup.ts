import { ipcRenderer, type IpcRendererEvent } from 'electron';
import type { WorktreeSetupSnapshot } from '../shared/worktree-setup';

/** Preparación de la copia de trabajo de los nodos del proyecto abierto: lo que enseña la banda de cada nodo. */
export const setupBridge = {
  snapshot: () => ipcRenderer.invoke('setup:snapshot') as Promise<WorktreeSetupSnapshot | null>,
  onUpdate: (listener: (snapshot: WorktreeSetupSnapshot) => void) => {
    const handler = (_event: IpcRendererEvent, value: WorktreeSetupSnapshot) => listener(value);
    ipcRenderer.on('setup:update', handler);
    return () => { ipcRenderer.removeListener('setup:update', handler); };
  },
  /** Reintenta lo que falló en ese nodo (reservar la copia o instalar dependencias). */
  retry: (id: string) => ipcRenderer.invoke('setup:retry', id) as Promise<void>,
};
export type SetupBridge = typeof setupBridge;
