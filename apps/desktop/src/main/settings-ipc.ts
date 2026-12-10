/**
 * Ajustes: lo que necesita Electron. Registra los canales IPC `settings:*` y `models:*` (configurador de modelos), aplica la escala de la interfaz a
 * las ventanas y resuelve los diálogos del sistema (guardar/abrir un respaldo, abrir una carpeta). La lógica
 * está en `settings.ts` y `preferences.ts`, que no importan Electron.
 */
import { constants } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron';
import type { HarnessStatus } from '../shared/harness';
import type { ExportResult, ImportResult } from '../shared/settings';
import type { VoiceStatus } from '../shared/voice';
import type { ProjectDocument } from '../shared/workspace';
import { ModelsConfig, onPath } from './models-config';
import { Preferences } from './preferences';
import { SettingsController, TRANSFER_MAX_BYTES } from './settings';

export interface SettingsWiring {
  /** Rechaza a un remitente que no sea una ventana propia. */
  requireSender(event: IpcMainInvokeEvent): void;
  windows: ReadonlySet<BrowserWindow>;
  /** Petición al host actual. */
  request(method: string, payload?: Record<string, unknown>): Promise<unknown>;
  project(): ProjectDocument | null;
  voice(): Promise<VoiceStatus>;
  harness(): HarnessStatus;
  /** Vuelve a leer el proyecto abierto (tras importar un respaldo, el estado del host es otro). */
  reload(): Promise<void>;
}

export function registerSettings(wiring: SettingsWiring) {
  const preferences = new Preferences(join(app.getPath('userData'), 'preferences.json'));
  const controller = new SettingsController({
    request: wiring.request, preferences, project: wiring.project, voice: wiring.voice, harness: wiring.harness,
    versions: { app: app.getVersion(), electron: process.versions.electron ?? '', chrome: process.versions.chrome ?? '', node: process.versions.node },
    envVoiceLanguage: process.env['PHANTOM_VOICE_LANG'],
  });

  // Configurador de modelos: phantom.models.json del proyecto abierto, catálogo de OpenCode y modelos de la app.
  const models = new ModelsConfig({ project: wiring.project, stored: () => preferences.get().models, claudeAvailable: () => onPath('claude') });

  const zoom = (win: BrowserWindow) => { if (!win.isDestroyed()) win.webContents.setZoomFactor(preferences.get().interfaceScale / 100); };
  preferences.subscribe(() => { for (const win of wiring.windows) zoom(win); });

  const handle = (channel: string, work: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown) =>
    ipcMain.handle(channel, (event, ...args: unknown[]) => { wiring.requireSender(event); return work(event, ...args); });
  const windowOf = (event: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(event.sender)!;

  handle('settings:read', () => controller.read());
  handle('settings:providers', (_event, force) => controller.providers(force === true));
  handle('settings:save', (_event, change) => controller.save(change));
  handle('models:read', () => models.read());
  handle('models:save', (_event, input) => models.save(input));
  /* Para quien no abre la ventana de ajustes: los atajos al arrancar y la preferencia de avisos ya resuelta. */
  handle('settings:preferences', () => preferences.get());
  handle('settings:notices', () => preferences.notices());
  handle('settings:watch-session', async (_event, id, title, watch) => {
    if (typeof id !== 'string' || typeof title !== 'string' || typeof watch !== 'boolean') throw new Error('Sesión inválida');
    await preferences.watchSession(id, title, watch);
    return preferences.notices();
  });

  handle('settings:export', async (event, includeHistory): Promise<ExportResult> => {
    const text = await controller.exportDocument(includeHistory === true);
    const chosen = await dialog.showSaveDialog(windowOf(event), { title: 'Exportar Phantom Workspace', defaultPath: 'phantom-workspace.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (chosen.canceled || !chosen.filePath) return { saved: false };
    // Puede llevar rutas y conversaciones: solo lo lee quien lo exporta, y no se escribe a través de un enlace.
    await writeFile(chosen.filePath, text, { mode: 0o600, flag: constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW });
    await preferences.exported(new Date());
    return { saved: true, path: chosen.filePath };
  });
  handle('settings:import', async (event): Promise<ImportResult> => {
    const chosen = await dialog.showOpenDialog(windowOf(event), { title: 'Importar un respaldo de Phantom Workspace', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
    const file = chosen.filePaths[0];
    if (chosen.canceled || !file) return { imported: false };
    if ((await stat(file)).size > TRANSFER_MAX_BYTES) throw new Error('El archivo supera 16 MB.');
    await controller.importDocument(await readFile(file, 'utf8'));
    await wiring.reload();
    return { imported: true, path: file };
  });

  // El renderer nombra la carpeta; la ruta sale del host o del perfil, nunca del renderer.
  handle('settings:open-folder', async (_event, kind) => {
    let path: string;
    if (kind === 'profile') path = app.getPath('userData');
    else if (kind === 'data') {
      const snapshot = await controller.read();
      if (!snapshot.host.ok) throw new Error(`No se conoce la carpeta de datos: ${snapshot.host.reason}`);
      path = snapshot.host.value.dataDir;
    } else throw new Error('Carpeta desconocida');
    const problem = await shell.openPath(path);
    if (problem) throw new Error(`No se pudo abrir ${path}: ${problem}`);
  });

  handle('settings:shutdown', async () => {
    await controller.shutdownHost();
    setImmediate(() => app.quit());
  });

  return {
    preferences,
    controller,
    models,
    /** Una ventana nueva nace con la escala guardada. */
    attach(win: BrowserWindow) { win.webContents.on('did-finish-load', () => zoom(win)); },
  };
}
