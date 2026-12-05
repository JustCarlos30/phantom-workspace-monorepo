import { contextBridge } from 'electron';

// Puente mínimo y tipado hacia el renderer. Aquí entrará el canal con el harness y el host.
const phantom = {
  platform: process.platform,
  versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
};

export type PhantomBridge = typeof phantom;

contextBridge.exposeInMainWorld('phantom', phantom);
