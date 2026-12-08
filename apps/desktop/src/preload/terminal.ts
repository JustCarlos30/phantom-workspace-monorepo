import { ipcRenderer, type IpcRendererEvent } from 'electron';
import type { SessionPlace } from '../shared/layout';
import type { TerminalAttachment, TerminalChange, TerminalDecision, TerminalDocument, TerminalSnapshot, TerminalStreamEvent } from '../shared/terminal';

const on = <T>(channel: string, listener: (value: T) => void) => {
  const handler = (_event: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => { ipcRenderer.removeListener(channel, handler); };
};
type Size = { cols: number; rows: number };

/** Terminales del proyecto abierto. Se nombran por su nodo; el PTY y su historial son del host. */
export const terminalBridge = {
  snapshot: () => ipcRenderer.invoke('terminal:snapshot') as Promise<TerminalSnapshot | null>,
  onUpdate: (listener: (snapshot: TerminalSnapshot) => void) => on('terminal:update', listener),
  /** Salida, fin de proceso y cortes de las terminales con la vista montada. */
  onStream: (listener: (event: TerminalStreamEvent) => void) => on('terminal:stream', listener),
  /** `place`: dónde nace en el lienzo y en qué espacio. */
  create: (size?: Size, place?: SessionPlace) => ipcRenderer.invoke('terminal:create', size, place) as Promise<TerminalDocument>,
  restart: (id: string, size?: Size) => ipcRenderer.invoke('terminal:restart', id, size) as Promise<TerminalDocument>,
  attach: (id: string) => ipcRenderer.invoke('terminal:attach', id) as Promise<TerminalAttachment>,
  detach: (id: string) => ipcRenderer.invoke('terminal:detach', id) as Promise<void>,
  tail: (id: string, lines: number) => ipcRenderer.invoke('terminal:tail', id, lines) as Promise<string[]>,
  write: (id: string, data: string) => ipcRenderer.invoke('terminal:write', id, data) as Promise<void>,
  resize: (id: string, size: Size) => ipcRenderer.invoke('terminal:resize', id, size) as Promise<void>,
  stop: (id: string) => ipcRenderer.invoke('terminal:stop', id) as Promise<void>,
  remove: (id: string) => ipcRenderer.invoke('terminal:remove', id) as Promise<void>,
  trust: (id: string) => ipcRenderer.invoke('terminal:trust', id) as Promise<void>,
  permission: (id: string, requestId: string, decision: TerminalDecision) => ipcRenderer.invoke('terminal:permission', id, requestId, decision) as Promise<void>,
  answerScreen: (id: string, accept: boolean) => ipcRenderer.invoke('terminal:answer-screen', id, accept) as Promise<void>,
  configure: (id: string, change: TerminalChange) => ipcRenderer.invoke('terminal:configure', id, change) as Promise<void>,
};
export type TerminalBridge = typeof terminalBridge;
