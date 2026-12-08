import { ipcRenderer, type IpcRendererEvent } from 'electron';
import type { AgentBrowserSnapshot } from '../shared/agent-browser';

/** Vistas de agente: el main decide cuáles están despiertas; el renderer las monta y avisa cuando existen. */
export const agentBrowserBridge = {
  snapshot: () => ipcRenderer.invoke('agent-browser:snapshot') as Promise<AgentBrowserSnapshot>,
  onUpdate: (listener: (snapshot: AgentBrowserSnapshot) => void) => {
    const handler = (_event: IpcRendererEvent, value: AgentBrowserSnapshot) => listener(value);
    ipcRenderer.on('agent-browser:update', handler);
    return () => { ipcRenderer.removeListener('agent-browser:update', handler); };
  },
  /** La página de la vista `id` ya existe: `contentsId` es el de su `<webview>` (`getWebContentsId`). */
  attached: (id: string, contentsId: number) => ipcRenderer.invoke('agent-browser:attached', id, contentsId) as Promise<void>,
  wake: (id: string) => ipcRenderer.invoke('agent-browser:wake', id) as Promise<void>,
  sleep: (id: string) => ipcRenderer.invoke('agent-browser:sleep', id) as Promise<void>,
};
export type AgentBrowserBridge = typeof agentBrowserBridge;
