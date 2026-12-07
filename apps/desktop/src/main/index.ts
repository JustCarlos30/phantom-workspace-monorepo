import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, ipcMain, nativeTheme, shell, type IpcMainInvokeEvent } from 'electron';
import { connectHarness, type HarnessStatus, type HarnessTaskDocument } from './harness';

// Fondo del lienzo por esquema (--ph-canvas): la ventana nace con él para que no haya destello.
const CANVAS = { dark: '#0b0c0e', light: '#eef0f2' } as const;
type Scheme = keyof typeof CANVAS;

const schemeNow = (): Scheme => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light');

const PREFERENCES = ['system', 'light', 'dark'] as const;
type Preference = (typeof PREFERENCES)[number];

const isPreference = (value: unknown): value is Preference => PREFERENCES.includes(value as Preference);
const isScheme = (value: unknown): value is Scheme => value === 'light' || value === 'dark';

// Ventanas propias: solo sus webContents pueden hablar por IPC.
const windows = new Set<BrowserWindow>();

// El renderer avisa cuando cambia el tema (useTheme): Electron sigue la preferencia para que
// scrollbars, menús y diálogos nativos coincidan, y la ventana toma el fondo del lienzo.
// Se descarta cualquier mensaje de un remitente ajeno o con un payload fuera de los valores permitidos.
ipcMain.on('theme:changed', (event, payload: unknown) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || !windows.has(win) || event.senderFrame !== event.sender.mainFrame) return;
  if (typeof payload !== 'object' || payload === null) return;
  const { preference, scheme } = payload as { preference?: unknown; scheme?: unknown };
  if (!isPreference(preference) || !isScheme(scheme)) return;
  nativeTheme.themeSource = preference;
  win.setBackgroundColor(CANVAS[scheme]);
});

/* ---------- Harness ---------- */
// Una conexión por app: el main guarda lo último que sabe y lo reparte a las ventanas propias. Una ventana
// nueva pide la foto (`harness:snapshot`) y desde ahí recibe los cambios (`harness:status`, `harness:task`).
let harnessStatus: HarnessStatus = { state: 'connecting' };
const harnessTasks = new Map<string, HarnessTaskDocument>();
const broadcast = (channel: string, payload: unknown) => {
  for (const win of windows) if (!win.isDestroyed()) win.webContents.send(channel, payload);
};
const ownSender = (event: IpcMainInvokeEvent) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  return Boolean(win && windows.has(win) && event.senderFrame === event.sender.mainFrame);
};
ipcMain.handle('harness:snapshot', (event) =>
  ownSender(event) ? { status: harnessStatus, tasks: [...harnessTasks.values()] } : null,
);

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 800,
    minHeight: 560,
    show: false,
    backgroundColor: CANVAS[schemeNow()],
    title: 'Phantom Workspace',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  windows.add(win);
  win.on('closed', () => windows.delete(win));
  win.once('ready-to-show', () => win.show());

  // Los enlaces externos se abren en el navegador del sistema, nunca dentro de la app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  // En dev, electron-vite expone la URL del dev server (HMR); en build, el HTML empaquetado.
  const devUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] : undefined;
  const rendererFile = join(__dirname, '../renderer/index.html');

  // La ventana nunca sale del origen de la app: el dev server de vite en dev, el HTML empaquetado
  // (file://) en build. Cualquier otra navegación se cancela; los enlaces externos van por setWindowOpenHandler.
  const appOrigin = devUrl ? new URL(devUrl).origin : null;
  const appFile = pathToFileURL(rendererFile).pathname;
  win.webContents.on('will-navigate', (event, url) => {
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      event.preventDefault();
      return;
    }
    const allowed = appOrigin ? target.origin === appOrigin : target.protocol === 'file:' && target.pathname === appFile;
    if (!allowed) event.preventDefault();
  });

  if (devUrl) void win.loadURL(devUrl);
  else void win.loadFile(rendererFile);
}

app.whenReady().then(() => {
  const disconnect = connectHarness({
    status(status) {
      harnessStatus = status;
      broadcast('harness:status', status);
    },
    task(document) {
      harnessTasks.set(document.id, document);
      broadcast('harness:task', document);
    },
  });
  app.on('before-quit', disconnect);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Todo muere con la app (ADR 0010 §2): nada queda vivo al cerrar la última ventana.
app.on('window-all-closed', () => app.quit());
