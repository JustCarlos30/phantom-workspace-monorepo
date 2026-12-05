import { contextBridge, ipcRenderer } from 'electron';

// Puente mínimo y tipado hacia el renderer. Aquí entrará el canal con el harness y el host.
const phantom = {
  platform: process.platform,
  versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
  theme: {
    /** Avisa al main del tema activo: sincroniza nativeTheme y el fondo de la ventana. */
    changed(preference: 'system' | 'light' | 'dark', scheme: 'light' | 'dark') {
      ipcRenderer.send('theme:changed', { preference, scheme });
    },
  },
};

export type PhantomBridge = typeof phantom;

contextBridge.exposeInMainWorld('phantom', phantom);
