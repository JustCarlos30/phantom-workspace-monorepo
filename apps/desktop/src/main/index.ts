import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, nativeTheme, shell } from 'electron';

// Fondo del lienzo por esquema (--ph-canvas): la ventana nace con él para que no haya destello.
const CANVAS = { dark: '#0b0c0e', light: '#eef0f2' } as const;
type Scheme = keyof typeof CANVAS;

const schemeNow = (): Scheme => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light');

// El renderer avisa cuando cambia el tema (useTheme): Electron sigue la preferencia para que
// scrollbars, menús y diálogos nativos coincidan, y la ventana toma el fondo del lienzo.
ipcMain.on('theme:changed', (event, { preference, scheme }: { preference: 'system' | 'light' | 'dark'; scheme: Scheme }) => {
  nativeTheme.themeSource = preference;
  BrowserWindow.fromWebContents(event.sender)?.setBackgroundColor(CANVAS[scheme]);
});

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

  win.once('ready-to-show', () => win.show());

  // Los enlaces externos se abren en el navegador del sistema, nunca dentro de la app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  // En dev, electron-vite expone la URL del dev server (HMR); en build, el HTML empaquetado.
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (!app.isPackaged && devUrl) void win.loadURL(devUrl);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Todo muere con la app (ADR 0010 §2): nada queda vivo al cerrar la última ventana.
app.on('window-all-closed', () => app.quit());
