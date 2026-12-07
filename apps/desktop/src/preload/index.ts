import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { HarnessUpdate } from '../shared/harness';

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
};

export type PhantomBridge = typeof phantom;

contextBridge.exposeInMainWorld('phantom', phantom);
