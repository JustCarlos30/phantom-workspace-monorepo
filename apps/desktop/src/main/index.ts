import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, session, shell, type IpcMainInvokeEvent } from 'electron';
import { newImageSchema, newObjectSchema, objectPatchSchema } from './canvas-objects';
import { commentCommandSchema, runComment } from './canvas-comments';
import { BROWSER_PARTITION, isWebUrl } from '../shared/canvas-browser';
import { connectHarness } from './harness';
import { watchLimits } from './limits';
import type { HarnessProviders } from '../shared/harness';
import { createHarnessState, type HarnessUpdate } from '../shared/harness';
import { WorkspaceController, hostSocketPath, parseChat, sessionCommandSchema } from './workspace';
import { layoutChangeSchema, sessionBoxSchema, sessionPlaceSchema } from './layout';
import { permissionDefaultSchema, sessionActionSchema, sessionProviderSchema } from './session-host';
import { HostRpc } from './host-rpc';
import { AttentionController } from './attention';
import { CoordinatorController } from './coordinator';
import { PendingSummaryFile } from './coordinator-pending';
import type { AttentionSnapshot, CoordinatorSnapshot } from '../shared/coordinator';
import { taskReview } from './task-review';
import { registerSessionReview } from './session-review';
import { toTaskRecord } from './task-record';
import { taskControlPayload } from './task-actions';
import { offerTaskActions } from '../shared/task-actions';
import { ContextReader, memoryEditSchema, memoryRetireSchema } from './context';
import type { WorkspaceSnapshot } from '../shared/workspace';
import { snapshotDelta } from '../shared/workspace-delta';
import { VoiceBridge } from './voice';
import { startShell } from './shell';
import { shellPreferences } from './shell/notice';
import { EnvBridge } from './env';
import { RepoBridge } from './repo';
import { registerSettings } from './settings-ipc';
import { TerminalController } from './terminals';
import { registerTerminalIpc } from './terminal-ipc';
import { registerWorktreeSetupIpc, WorktreeSetupController } from './worktree-setup';
import type { WorktreeSetupSnapshot } from '../shared/worktree-setup';
import type { TerminalSnapshot, TerminalStreamEvent } from '../shared/terminal';
import { registerAgentBrowser } from './agent-browser-pages';

if (process.env['PHANTOM_DESKTOP_DATA']) app.setPath('userData', process.env['PHANTOM_DESKTOP_DATA']);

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
// nueva pide la foto (`harness:snapshot`) y desde ahí recibe lotes revisados (`harness:update`).
const harnessState = createHarnessState();
const broadcast = (payload: HarnessUpdate) => {
  for (const win of windows) if (!win.isDestroyed()) win.webContents.send('harness:update', payload);
};
const ownSender = (event: IpcMainInvokeEvent) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  return Boolean(win && windows.has(win) && event.senderFrame === event.sender.mainFrame);
};
// Shell de escritorio (instancia única, menú, bandeja, notificaciones, permisos): la lógica vive en ./shell.
const desktop = startShell({
  windows, createWindow: () => createWindow(), openFolder: path => workspace.open(path), isOwnSender: ownSender,
  // Avisos de Ajustes (perfil): «aviso del sistema», «no molestar» y las sesiones sin vigilar (`shell/notice.ts`).
  preferences: () => shellPreferences(settings.preferences.notices()),
});
ipcMain.handle('harness:snapshot', (event) =>
  ownSender(event) ? harnessState.snapshot() : null,
);
// Uso de proveedores: lo último que leyó el main; `null` mientras no hay dato.
let providersNow: HarnessProviders | null = null;
ipcMain.handle('limits:snapshot', (event) => (ownSender(event) ? providersNow : null));
let limitsWatch: ReturnType<typeof watchLimits> | undefined;
let workspace: WorkspaceController;
let connection: ReturnType<typeof connectHarness> | undefined;
let connectionEpoch = 0;
const requireSender = (event: IpcMainInvokeEvent) => { if (!ownSender(event)) throw new Error('Remitente IPC ajeno'); };
const identifier = (id: unknown): string => { if (typeof id !== 'string' || !/^[\w:-]{1,200}$/.test(id)) throw new Error('Identificador inválido'); return id; };
const currentTask = (id: unknown) => {
  const snapshot = harnessState.snapshot();
  if (snapshot.status.state !== 'connected' || snapshot.status.workspace !== workspace.snapshot().project?.path) throw new Error('Las tareas del proyecto aún se están sincronizando');
  const task = snapshot.tasks.find(task => task.id === identifier(id));
  if (!task) throw new Error('La tarea no pertenece al proyecto abierto');
  return task;
};
ipcMain.handle('workspace:snapshot', event => { requireSender(event); return workspace.snapshot(); });
ipcMain.handle('workspace:open', async event => {
  requireSender(event);
  const win = BrowserWindow.fromWebContents(event.sender)!;
  const chosen = await dialog.showOpenDialog(win, { title: 'Abrir proyecto', properties: ['openDirectory'] });
  if (!chosen.canceled && chosen.filePaths[0]) await workspace.open(chosen.filePaths[0]);
});
ipcMain.handle('workspace:create-session', async (event, title: unknown, place: unknown, provider: unknown) => {
  requireSender(event);
  if (typeof title !== 'string' || !title.trim() || title.length > 120) throw new Error('Título de sesión inválido');
  return workspace.createSession(title.trim(), place === undefined ? undefined : sessionPlaceSchema.parse(place), provider === undefined ? undefined : sessionProviderSchema.parse(provider));
});
/* Layout: cajas de las sesiones, cámara, espacios y nombre del proyecto. La lógica vive en `layout.ts`. */
ipcMain.handle('workspace:session-box', (event, id: unknown, box: unknown) => { requireSender(event); return workspace.moveSession(identifier(id), sessionBoxSchema.parse(box)); });
ipcMain.handle('workspace:layout', (event, projectId: unknown, change: unknown) => { requireSender(event); return workspace.changeLayout(identifier(projectId), layoutChangeSchema.parse(change)); });
/* Sesión completa: órdenes fuera del turno y permisos predeterminados del proyecto (`session-host.ts`). */
ipcMain.handle('workspace:session-action', (event, id: unknown, action: unknown) => { requireSender(event); return workspace.sessionAction(identifier(id), sessionActionSchema.parse(action)); });
ipcMain.handle('workspace:session-defaults', async (event, mode: unknown) => { requireSender(event); await workspace.setDefaultPermissionMode(permissionDefaultSchema.parse(mode)); });
ipcMain.handle('workspace:session-command', async (event, id: unknown, command: unknown) => {
  requireSender(event); await workspace.command(identifier(id), sessionCommandSchema.parse(command));
});
/* Objetos del lienzo: lo que llega del renderer se valida entero antes de pedirle nada al host. */
ipcMain.handle('workspace:object-create', (event, input: unknown) => { requireSender(event); return workspace.createObject(newObjectSchema.parse(input)); });
ipcMain.handle('workspace:object-image', (event, input: unknown) => { requireSender(event); return workspace.addImage(newImageSchema.parse(input)); });
ipcMain.handle('workspace:object-update', (event, id: unknown, patch: unknown) => { requireSender(event); return workspace.updateObject(identifier(id), objectPatchSchema.parse(patch)); });
ipcMain.handle('workspace:object-remove', (event, id: unknown) => { requireSender(event); return workspace.removeObject(identifier(id)); });
ipcMain.handle('workspace:object-read-image', (event, id: unknown) => { requireSender(event); return workspace.readImage(identifier(id)); });
/* Comentarios del lienzo (`comment.*` del host) y «Pegar» del menú del fondo: la lógica vive en `canvas-comments.ts`. */
ipcMain.handle('workspace:comment', async (event, command: unknown) => { requireSender(event); await runComment(workspace.link(), commentCommandSchema.parse(command)); await workspace.refresh(); });
ipcMain.handle('workspace:paste', event => { requireSender(event); event.sender.paste(); });
ipcMain.handle('workspace:open-external', async (event, url: unknown) => {
  requireSender(event);
  if (!isWebUrl(url)) throw new Error('Solo se abren fuera direcciones http o https');
  await shell.openExternal(url);
});
ipcMain.handle('workspace:task', (event, id: unknown) => { requireSender(event); return toTaskRecord(currentTask(id), harnessState.snapshot().tasks); });
// Acciones de la ficha: solo viaja al host una acción que la tarea ofrece ahora (`shared/task-actions.ts`).
ipcMain.handle('workspace:task-actions', (event, id: unknown) => { requireSender(event); return offerTaskActions(currentTask(id)); });
ipcMain.handle('workspace:task-action', async (event, id: unknown, request: unknown) => {
  requireSender(event); await workspace.controlTask(taskControlPayload(currentTask(id), request));
});
/* ---------- Contexto: memoria, documentos y skills del proyecto abierto, leídos del harness ---------- */
const context = new ContextReader();
const contextProject = () => { const project = workspace.snapshot().project; if (!project) throw new Error('No hay proyecto abierto'); return project; };
ipcMain.handle('context:read', (event) => { requireSender(event); return context.read(contextProject()); });
ipcMain.handle('context:history', (event, id: unknown) => { requireSender(event); return context.history(contextProject(), identifier(id)); });
ipcMain.handle('context:memory-edit', (event, request: unknown) => { requireSender(event); return context.edit(contextProject(), memoryEditSchema.parse(request)); });
ipcMain.handle('context:memory-retire', (event, request: unknown) => { requireSender(event); return context.retire(contextProject(), memoryRetireSchema.parse(request)); });
ipcMain.handle('workspace:run-task', async (event, id: unknown) => {
  requireSender(event);
  const task = currentTask(id);
  if (!['ready', 'blocked'].includes(task.status) || task.contract.lane === 'live') throw new Error('La tarea no admite una ejecución nueva');
  await workspace.runTask(task.id);
});
ipcMain.handle('workspace:review', async (event, id: unknown) => {
  requireSender(event);
  const project = workspace.snapshot().project;
  if (!project) throw new Error('No hay proyecto abierto');
  const review = await taskReview(currentTask(id), project);
  if (workspace.snapshot().project?.id !== project.id) throw new Error('El proyecto cambió mientras se leía la evidencia');
  return review;
});
// Revisión e integración de los cambios de una sesión: la lógica y la validación viven en `session-review.ts`.
registerSessionReview((channel, run) => ipcMain.handle(channel, (event, ...args: unknown[]) => { requireSender(event); return run(...args); }), () => workspace.link());

/* ---------- Voz ---------- */
// El dictado se transcribe con un motor local lanzado desde aquí como proceso aparte; el audio no sale del equipo.
const voice = new VoiceBridge({ settings: () => settings.preferences.voice() });
ipcMain.handle('voice:status', event => { requireSender(event); return voice.status(); });
ipcMain.handle('voice:transcribe', (event, pcm: unknown, final: unknown) => {
  requireSender(event);
  if (!(pcm instanceof ArrayBuffer) || typeof final !== 'boolean') throw new Error('Audio de dictado inválido');
  return voice.transcribe(new Uint8Array(pcm), final);
});

/* ---------- Coordinador: la conversación principal y lo que espera a Carlos en todos los proyectos ---------- */
// Un segundo enlace con el host, de solo este uso: sus lecturas no compiten con las fotos del proyecto abierto.
let attention: AttentionController | undefined;
let coordinator: CoordinatorController | undefined;
let coordinatorLink: HostRpc | undefined;
const send = (channel: string, payload: unknown) => { for (const win of windows) if (!win.isDestroyed()) win.webContents.send(channel, payload); };
const coordinatorNow = () => { if (!coordinator) throw new Error('El coordinador aún no arrancó'); return coordinator; };
const messageText = (value: unknown): string => { if (typeof value !== 'string' || !value.trim() || value.length > 64 * 1024) throw new Error('Mensaje inválido'); return value; };
ipcMain.handle('attention:snapshot', event => { requireSender(event); return attention?.snapshot() ?? null; });
ipcMain.handle('coordinator:snapshot', event => { requireSender(event); return coordinator?.snapshot() ?? null; });
ipcMain.handle('coordinator:send', async (event, text: unknown) => { requireSender(event); await coordinatorNow().send(messageText(text)); });
ipcMain.handle('coordinator:stop', async event => { requireSender(event); await coordinatorNow().stop(); });
ipcMain.handle('coordinator:reset', async event => { requireSender(event); await coordinatorNow().reset(); });
ipcMain.handle('coordinator:permission', async (event, requestId: unknown, decision: unknown) => {
  requireSender(event);
  if (decision !== 'allow' && decision !== 'always' && decision !== 'deny') throw new Error('Decisión inválida');
  await coordinatorNow().permission(identifier(requestId), decision);
});
ipcMain.handle('coordinator:question', async (event, requestId: unknown, answers: unknown) => {
  requireSender(event);
  const valid = answers === null || (typeof answers === 'object' && !Array.isArray(answers) && Object.values(answers as object).every(value => typeof value === 'string'));
  if (!valid) throw new Error('Respuesta inválida');
  await coordinatorNow().question(identifier(requestId), answers as Record<string, string> | null);
});
/* ---------- Hojas: Entorno (Docker del host) e Historial (Git del proyecto abierto) ---------- */
// Van por el segundo enlace con el host: una lectura lenta de Docker no retrasa las fotos del proyecto abierto.
const hostLink = { request: (method: string, payload?: Record<string, unknown>, timeoutMs?: number) => { if (!coordinatorLink) throw new Error('El host aún no arrancó'); return coordinatorLink.request(method, payload, timeoutMs); } };
const env = new EnvBridge(hostLink, () => workspace?.snapshot().project ?? null);
const repo = new RepoBridge(hostLink, () => workspace?.snapshot().project ?? null);
ipcMain.handle('env:list', event => { requireSender(event); return env.list(); });
ipcMain.handle('env:logs', (event, project: unknown, service: unknown) => { requireSender(event); return env.logs(project, service); });
ipcMain.handle('env:action', (event, project: unknown, service: unknown, action: unknown, confirmed: unknown) => { requireSender(event); return env.action(project, service, action, confirmed); });
ipcMain.handle('repo:graph', (event, limit: unknown) => { requireSender(event); return repo.graph(limit ?? undefined); });
ipcMain.handle('repo:commit', (event, oid: unknown) => { requireSender(event); return repo.commit(oid); });
ipcMain.handle('repo:diff', (event, oid: unknown, file: unknown, from: unknown) => { requireSender(event); return repo.diff(oid, file, from); });
ipcMain.handle('repo:open-file', async (event, file: unknown) => {
  requireSender(event);
  const failure = await shell.openPath(await repo.file(file));
  if (failure) throw new Error(failure);
});
/* Terminales (PTY) del proyecto abierto: van por el mismo enlace; su lógica vive en `terminals.ts`. */
let terminals: TerminalController | undefined;
registerTerminalIpc({ ipc: ipcMain, requireSender, identifier, controller: () => terminals });
/* Copia de trabajo e instalación de dependencias de cada nodo: `worktree-setup.ts`, por el mismo enlace. */
let setups: WorktreeSetupController | undefined;
registerWorktreeSetupIpc({ ipc: ipcMain, requireSender, identifier, controller: () => setups });
/* Navegador de agentes: las páginas que abre una sesión con `$PHANTOM_BROWSER_CLI`. Apagado salvo `PHANTOM_DESKTOP_AGENT_BROWSER=on` (`agent-browser-pages.ts`). */
const agentBrowser = registerAgentBrowser({ ipc: ipcMain, requireSender, identifier, send, link: () => workspace.link(), dataDir: dirname(hostSocketPath()), enabled: process.env['PHANTOM_DESKTOP_AGENT_BROWSER'] === 'on' });
// El renderer nombra un proyecto por su id; la ruta sale de lo que el host listó, nunca del renderer.
ipcMain.handle('workspace:open-project', async (event, id: unknown) => {
  requireSender(event);
  const path = workspace.projectPath(identifier(id)) ?? attention?.pathOf(identifier(id));
  if (!path) throw new Error('El host no conoce ese proyecto');
  await workspace.open(path);
});

/* ---------- Ajustes: host (agentes, integración, datos) y perfil de Electron (escala, atajos, avisos, voz) ---------- */
// La lógica vive en `settings.ts`, `preferences.ts` y `settings-ipc.ts`; va por el enlace del coordinador.
const settings = registerSettings({
  requireSender, windows,
  request: (method, payload) => { if (!coordinatorLink) throw new Error('El host aún no está conectado'); return coordinatorLink.request(method, payload); },
  project: () => workspace?.snapshot().project ?? null,
  voice: () => voice.status(),
  harness: () => harnessState.snapshot().status,
  reload: async () => { const path = workspace.snapshot().project?.path; if (path) await workspace.open(path); },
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
      // El nodo navegador del lienzo monta la página en un <webview>; lo que puede hacer se acota abajo.
      webviewTag: true,
    },
  });

  // Un <webview> solo nace con una dirección web, sin preload ni Node, aislado, en la partición del navegador.
  win.webContents.on('will-attach-webview', (event, preferences, params) => {
    if (!isWebUrl(params.src) || (params.partition !== BROWSER_PARTITION && !agentBrowser.allows(params.partition))) return event.preventDefault();
    delete preferences.preload;
    preferences.nodeIntegration = false;
    preferences.nodeIntegrationInSubFrames = false;
    preferences.contextIsolation = true;
    preferences.sandbox = true;
    preferences.webSecurity = true;
    preferences.allowRunningInsecureContent = false;
  });

  windows.add(win);
  desktop.attach(win);
  settings.attach(win);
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

// Las páginas del navegador del lienzo: no abren ventanas, no salen de http(s) y no llevan <webview> dentro.
app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() !== 'webview') return;
  // Las vistas de agente no salen al navegador del sistema: `agent-browser-pages.ts` les pone su propia regla.
  if (!agentBrowser.adopt(contents)) contents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  const guard = (event: Electron.Event, url: string) => { if (!isWebUrl(url)) event.preventDefault(); };
  contents.on('will-navigate', guard);
  contents.on('will-redirect', guard);
  contents.on('will-attach-webview', event => event.preventDefault());
});

app.whenReady().then(() => {
  if (!desktop.primary) return;
  desktop.ready();
  // La partición del navegador no concede permisos (cámara, micrófono, ubicación, avisos…) ni descarga archivos.
  const browsing = session.fromPartition(BROWSER_PARTITION);
  browsing.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  browsing.setPermissionCheckHandler(() => false);
  browsing.on('will-download', event => event.preventDefault());
  const harnessListener = {
    status(status) {
      broadcast(harnessState.update({ status }));
    },
    replace(tasks, status) {
      broadcast(harnessState.update({ tasks, status, replace: true }));
    },
    tasks(tasks) {
      broadcast(harnessState.update({ tasks }));
    },
  } satisfies Parameters<typeof connectHarness>[0];
  // A las ventanas va solo lo que cambió desde la última foto enviada; una ventana nueva pide la entera (`workspace:snapshot`).
  let sent: WorkspaceSnapshot | undefined;
  workspace = new WorkspaceController((state: WorkspaceSnapshot) => {
    const delta = snapshotDelta(sent, state); sent = state;
    for (const win of windows) if (!win.isDestroyed()) win.webContents.send('workspace:delta', delta);
    coordinator?.setProject(state.project); terminals?.setProject(state.project); setups?.setProject(state.project); agentBrowser.setProject(state.project);
  }, async project => {
    const epoch = ++connectionEpoch, previous = connection; connection = undefined;
    await previous?.stop();
    if (epoch !== connectionEpoch) return;
    broadcast(harnessState.update({ tasks: [], replace: true, status: { state: 'connecting' } }));
    await limitsWatch?.stop(); providersNow = null;
    if (epoch !== connectionEpoch) return;
    limitsWatch = watchLimits({
      providers: providers => {
        if (epoch !== connectionEpoch) return;
        providersNow = providers;
        for (const win of windows) if (!win.isDestroyed()) win.webContents.send('limits:update', providers);
      },
    }, { workspace: project.path });
    connection = connectHarness({
      status: status => { if (epoch === connectionEpoch) harnessListener.status(status); },
      replace: (tasks, status) => { if (epoch === connectionEpoch) harnessListener.replace(tasks, status); },
      tasks: tasks => { if (epoch === connectionEpoch) harnessListener.tasks(tasks); },
    }, { workspace: project.path });
  }, async () => ({ opencodeModel: await settings.models.titleModel() }));
  void workspace.open(desktop.initialFolder() || process.env['PHANTOM_WORKSPACE'] || process.cwd()).catch(error => {
    broadcast(harnessState.update({ status: { state: 'off', message: error instanceof Error ? error.message : String(error) } }));
  });
  coordinatorLink = new HostRpc(hostSocketPath(), (connected, message) => { attention?.connection(connected, message); coordinator?.connection(connected, message); terminals?.connection(connected, message); setups?.connection(connected); },
    event => { attention?.event(event); coordinator?.event(event); terminals?.event(event); setups?.event(event); });
  attention = new AttentionController(coordinatorLink, (snapshot: AttentionSnapshot) => { send('attention:update', snapshot); desktop.attention(snapshot); });
  // El resumen de una compactación a medias se apunta en el perfil: el siguiente arranque lo entrega (`coordinator-pending.ts`).
  coordinator = new CoordinatorController(coordinatorLink, (snapshot: CoordinatorSnapshot) => send('coordinator:update', snapshot), { parseChat, pending: new PendingSummaryFile(join(app.getPath('userData'), 'coordinator-pending.json')), engine: () => settings.models.coordinator() });
  coordinator.setProject(workspace.snapshot().project);
  terminals = new TerminalController(coordinatorLink, (snapshot: TerminalSnapshot) => send('terminal:update', snapshot), (event: TerminalStreamEvent) => send('terminal:stream', event));
  terminals.setProject(workspace.snapshot().project);
  setups = new WorktreeSetupController(coordinatorLink, (snapshot: WorktreeSetupSnapshot) => send('setup:update', snapshot));
  setups.setProject(workspace.snapshot().project);
  app.on('before-quit', () => { workspace.close(); attention?.close(); coordinator?.close(); terminals?.close(); setups?.close(); coordinatorLink?.close(); agentBrowser.close(); void connection?.stop(); void limitsWatch?.stop(); context.close(); void voice.close(); });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Todo muere con la app (ADR 0010 §2). Con bandeja, cerrar la ventana la oculta y «Salir» sale; sin ella, cerrar la última ventana sale.
app.on('window-all-closed', () => desktop.allWindowsClosed());
