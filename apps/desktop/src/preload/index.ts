import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { HarnessProviders, HarnessUpdate } from '../shared/harness';
import type { SessionCommand, SessionDocument, WorkspaceSnapshot } from '../shared/workspace';
import type { VoiceStatus } from '../shared/voice';
import type { Review } from '@ds/patterns/review';
import type { TaskRecord } from '@ds/patterns/task';

export type { HarnessStatus, HarnessTaskDocument, HarnessUpdate } from '../shared/harness';

/** Suscribe a un canal del main y devuelve la baja. */
const on = <T>(channel: string, listener: (value: T) => void) => {
  const handler = (_event: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
};

// Puente mínimo y tipado hacia el renderer. El harness: solo lectura de tareas (el token se queda en el main).
const phantom = {
  platform: process.platform,
  versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
  theme: {
    /** Avisa al main del tema activo: sincroniza nativeTheme y el fondo de la ventana. */
    changed(preference: 'system' | 'light' | 'dark', scheme: 'light' | 'dark') {
      ipcRenderer.send('theme:changed', { preference, scheme });
    },
  },
  harness: {
    /** Lo que el main sabe ahora: estado de la conexión y tareas leídas. */
    snapshot: () => ipcRenderer.invoke('harness:snapshot') as Promise<HarnessUpdate | null>,
    /** Lote atómico con revisión; replace retira lo que ya no está en la foto. */
    onUpdate: (listener: (update: HarnessUpdate) => void) => on('harness:update', listener),
  },
  limits: {
    /** Uso de proveedores que el main leyó del harness; null si no hay dato. */
    snapshot: () => ipcRenderer.invoke('limits:snapshot') as Promise<HarnessProviders | null>,
    onUpdate: (listener: (providers: HarnessProviders | null) => void) => on('limits:update', listener),
  },
  voice: {
    /** ¿Hay motor de voz local? Sin él, el mensaje dice qué falta. */
    status: () => ipcRenderer.invoke('voice:status') as Promise<VoiceStatus>,
    /** Texto de un dictado (PCM16 mono a 16 kHz). El audio va al main y de ahí al motor local; no sale del equipo. */
    transcribe: (pcm: ArrayBuffer, final: boolean) => ipcRenderer.invoke('voice:transcribe', pcm, final) as Promise<string>,
  },
  workspace: {
    snapshot: () => ipcRenderer.invoke('workspace:snapshot') as Promise<WorkspaceSnapshot>,
    onUpdate: (listener: (snapshot: WorkspaceSnapshot) => void) => on('workspace:update', listener),
    openFolder: () => ipcRenderer.invoke('workspace:open') as Promise<void>,
    createSession: (title: string) => ipcRenderer.invoke('workspace:create-session', title) as Promise<SessionDocument>,
    command: (id: string, command: SessionCommand) => ipcRenderer.invoke('workspace:session-command', id, command) as Promise<void>,
    task: (id: string) => ipcRenderer.invoke('workspace:task', id) as Promise<TaskRecord>,
    runTask: (id: string) => ipcRenderer.invoke('workspace:run-task', id) as Promise<void>,
    review: (id: string) => ipcRenderer.invoke('workspace:review', id) as Promise<Review>,
  },
};

export type PhantomBridge = typeof phantom;

contextBridge.exposeInMainWorld('phantom', phantom);
