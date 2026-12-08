/**
 * Lo que hace de la ventana una app de escritorio: instancia única, menú nativo, bandeja con «N te necesitan»,
 * notificaciones e insignia, permisos de Chromium y el arranque del host por systemd. `main/index.ts` solo
 * engancha: crea el shell, le pasa cada ventana y cada foto de avisos, y le deja decidir qué pasa al cerrar.
 * Diseño: docs/arquitectura/escritorio.md.
 */
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, session, Tray, type IpcMainInvokeEvent } from 'electron';
import type { AttentionSnapshot } from '../../shared/coordinator';
import type { ShellInfo } from '../../shared/shell';
import { hostService, startHostService } from './host-service';
import { folderFromArgv } from './instance';
import { appMenu, trayMenu } from './menu';
import { arrivals, DEFAULT_PREFERENCES, needCount, planNotice, trayTooltip, type Seen, type ShellPreferences, type SystemNotice } from './notice';
import { guardPermissions } from './permissions';

export type { ShellPreferences } from './notice';

export interface ShellDeps {
  /** Ventanas propias, las mismas que valida el IPC. */
  windows: ReadonlySet<BrowserWindow>;
  createWindow(): void;
  /** Abre una carpeta como proyecto. */
  openFolder(path: string): Promise<void>;
  isOwnSender(event: IpcMainInvokeEvent): boolean;
  /** Preferencias de avisos. Las inyecta quien conecte Ajustes; sin ella, no hay «no molestar» y el aviso suena. */
  preferences?: () => ShellPreferences;
}

/**
 * `on` (por defecto): bandeja y notificaciones reales. `off`: ninguna de las dos, y cerrar la última ventana
 * sale; lo pone el entorno de la E2E para no tocar el escritorio de quien la corre. `test`: como `on`, pero la
 * bandeja y las notificaciones se anotan en `globalThis.__phantomShell` en vez de mostrarse.
 */
type Mode = 'on' | 'off' | 'test';
const modeNow = (): Mode => {
  const asked = process.env['PHANTOM_DESKTOP_SHELL'];
  return asked === 'off' || asked === 'test' ? asked : 'on';
};

/** Icono de la app: junto a los recursos del paquete, o el del repo sin empaquetar. */
const iconPath = () => (app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(__dirname, '../../build/icon.png'));

export interface Shell {
  /** `false`: ya hay otra instancia, que recibió esta invocación; esta debe salir sin arrancar nada. */
  readonly primary: boolean;
  /** Carpeta que trajo la invocación de esta instancia, si trajo alguna. */
  initialFolder(): string | undefined;
  /** Con la app lista: permisos, menú y bandeja. */
  ready(): void;
  /** Cada ventana nueva: cerrar la oculta mientras la app siga viva sin ella. */
  attach(win: BrowserWindow): void;
  /** Cada foto de avisos que publica el main. */
  attention(snapshot: AttentionSnapshot): void;
  /** `window-all-closed`. */
  allWindowsClosed(): void;
}

export function startShell(deps: ShellDeps): Shell {
  const mode = modeNow();
  const primary = app.requestSingleInstanceLock();
  if (!primary) {
    app.quit();
    return { primary, initialFolder: () => undefined, ready() {}, attach() {}, attention() {}, allWindowsClosed() {} };
  }

  let quitting = false;
  let tray: Tray | undefined;
  /** La app sigue viva sin ventana: hay bandeja (o su doble de pruebas) o es macOS. */
  let background = process.platform === 'darwin';
  let latest: AttentionSnapshot | null = null;
  let seen: Seen | null = null;
  let trayKey = '';
  /** Aviso al que ir cuando la ventana termine de cargar. */
  let pendingOpen: string | null = null;
  const shown = new Map<string, Notification>();
  const recorded: SystemNotice[] = [];

  const ownWindow = () => [...deps.windows].find(win => !win.isDestroyed());
  const showWindow = (): BrowserWindow | undefined => {
    let win = ownWindow();
    if (!win) { deps.createWindow(); win = ownWindow(); }
    if (!win) return undefined;
    if (win.isMinimized()) win.restore();
    win.show(); win.focus();
    return win;
  };
  const focused = () => { const win = ownWindow(); return Boolean(win && win.isVisible() && !win.isMinimized() && win.isFocused()); };
  const report = (error: unknown) => {
    const win = showWindow(), options = { type: 'error' as const, message: 'No se pudo completar la acción', detail: error instanceof Error ? error.message : String(error) };
    void (win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options));
  };
  const openFolder = (path: string) => { showWindow(); deps.openFolder(path).catch(report); };
  const openItem = (itemId: string) => {
    const win = showWindow();
    if (!win) return;
    // Una ventana que aún carga no oye el canal: el renderer recoge el destino al montar (`shell:take-open`).
    if (win.webContents.isLoading()) pendingOpen = itemId;
    else win.webContents.send('shell:open-attention', itemId);
  };
  const quit = () => { quitting = true; app.quit(); };
  const chooseFolder = async () => {
    const win = showWindow(), options = { title: 'Abrir proyecto', properties: ['openDirectory' as const] };
    const chosen = await (win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options));
    if (!chosen.canceled && chosen.filePaths[0]) await deps.openFolder(chosen.filePaths[0]);
  };

  app.on('second-instance', (_event, argv, cwd) => {
    if (!app.isReady()) return;
    const folder = folderFromArgv({ argv, cwd, packaged: app.isPackaged });
    if (folder) openFolder(folder); else showWindow();
  });
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => { tray?.destroy(); tray = undefined; for (const notification of shown.values()) notification.close(); shown.clear(); });

  const refreshTray = () => {
    const count = needCount(latest);
    const key = JSON.stringify([count, count ? latest!.items.map(item => [item.id, item.projectName, item.title]) : []]);
    if (key === trayKey) return;
    trayKey = key;
    try { app.setBadgeCount(count); } catch { /* escritorio sin insignia */ }
    if (!tray) return;
    tray.setToolTip(trayTooltip(count));
    // En Linux el menú de la bandeja no se actualiza solo: hay que volver a ponerlo.
    tray.setContextMenu(Menu.buildFromTemplate(trayMenu(latest, { showWindow: () => { showWindow(); }, openItem, quit })));
  };

  const present = (notice: SystemNotice) => {
    if (mode === 'test') { recorded.push(notice); return; }
    if (mode !== 'on' || !Notification.isSupported()) return;
    const icon = nativeImage.createFromPath(iconPath());
    const notification = new Notification({ title: notice.title, body: notice.body, silent: notice.silent, ...(icon.isEmpty() ? {} : { icon }) });
    // Se guarda la referencia: sin ella el recolector se lleva la notificación y su clic.
    shown.get(notice.itemId)?.close();
    shown.set(notice.itemId, notification);
    notification.on('click', () => { shown.delete(notice.itemId); openItem(notice.itemId); });
    notification.on('close', () => { if (shown.get(notice.itemId) === notification) shown.delete(notice.itemId); });
    notification.show();
  };

  const attention = (snapshot: AttentionSnapshot) => {
    latest = snapshot;
    const result = arrivals(seen, snapshot);
    seen = result.seen;
    // Lo que ya se resolvió no deja su notificación colgada.
    if (snapshot.status.state === 'connected') for (const [id, notification] of shown) if (!result.seen.has(id)) { notification.close(); shown.delete(id); }
    const notice = planNotice(result.fresh, { focused: focused(), preferences: deps.preferences?.() ?? DEFAULT_PREFERENCES });
    if (notice) present(notice);
    refreshTray();
  };

  const guard = <T>(handler: (event: IpcMainInvokeEvent) => T) => (event: IpcMainInvokeEvent) => {
    if (!deps.isOwnSender(event)) throw new Error('Remitente IPC ajeno');
    return handler(event);
  };
  ipcMain.handle('shell:info', guard((): ShellInfo => ({ version: app.getVersion(), packaged: app.isPackaged })));
  ipcMain.handle('shell:take-open', guard(() => { const itemId = pendingOpen; pendingOpen = null; return itemId; }));
  ipcMain.handle('shell:host-service', guard(() => hostService()));
  ipcMain.handle('shell:host-start', guard(() => startHostService()));

  return {
    primary,
    initialFolder: () => folderFromArgv({ argv: process.argv, cwd: process.cwd(), packaged: app.isPackaged }),
    ready() {
      guardPermissions(session.defaultSession, contents => { const win = BrowserWindow.fromWebContents(contents); return Boolean(win && deps.windows.has(win)); });
      if (mode === 'on') {
        try {
          const image = nativeImage.createFromPath(iconPath());
          if (!image.isEmpty()) {
            tray = new Tray(image.resize({ width: 22, height: 22 }));
            tray.on('click', () => { showWindow(); });
            background = true;
          }
        } catch { tray = undefined; /* escritorio sin bandeja: la app arranca igual y cerrar la ventana sale */ }
      } else if (mode === 'test') {
        background = true;
        (globalThis as Record<string, unknown>)['__phantomShell'] = {
          notices: recorded,
          tray: () => ({ tooltip: trayTooltip(needCount(latest)), labels: trayMenu(latest, { showWindow() {}, openItem() {}, quit() {} }).map(item => item.label ?? '') }),
          attention, openItem,
        };
      }
      Menu.setApplicationMenu(Menu.buildFromTemplate(appMenu(
        { showWindow: () => { showWindow(); }, openFolder: () => { chooseFolder().catch(report); }, closeWindow: () => BrowserWindow.getFocusedWindow()?.close(), quit },
        { platform: process.platform, packaged: app.isPackaged, background },
      )));
      trayKey = ''; refreshTray();
    },
    attach(win) {
      if (process.platform !== 'darwin') { const image = nativeImage.createFromPath(iconPath()); if (!image.isEmpty()) win.setIcon(image); }
      win.on('close', event => {
        if (quitting || !background) return;
        event.preventDefault(); win.hide();
      });
    },
    attention,
    allWindowsClosed() { if (!background) app.quit(); },
  };
}
