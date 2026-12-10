import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { HarnessProviders, HarnessUpdate } from '../shared/harness';
import type { ChatProvider, SessionCommand, SessionDocument, WorkspaceSnapshot } from '../shared/workspace';
import type { WorkspaceDelta } from '../shared/workspace-delta';
import type { PermissionModeId, SessionAction, SessionActionResult } from '../shared/session';
import type { VoiceStatus } from '../shared/voice';
import type { DesktopPreferences, ExportResult, ImportResult, NoticePreferences, ProvidersSnapshot, SettingsChange, SettingsFolder, SettingsSaveResult, SettingsSnapshot } from '../shared/settings';
import type { AttentionSnapshot, CoordinatorSnapshot } from '../shared/coordinator';
import type { ModelsSaveInput, ModelsSaveResult, ModelsSnapshot } from '../shared/models';
import type { HostServiceStatus, ShellInfo } from '../shared/shell';
import type { CanvasObjectDocument, CanvasObjectPatch, NewCanvasImage, NewCanvasObject } from '../shared/canvas-objects';
import type { CommentCommand } from '../shared/canvas-comments';
import type { DiscardTarget, IntegrateResult, SessionLeftover, SessionReviewDocument } from '../shared/session-review';
import type { Box, LayoutChange, SessionPlace, SpaceDocument } from '../shared/layout';
import type { EnvActionName, EnvDocument } from '../shared/environment';
import type { HistoryCommitDetail, HistoryDiff, HistoryGraph } from '../shared/history';
import type { Review } from '@ds/patterns/review';
import type { TaskRecord } from '@ds/patterns/task';
import type { TaskAction, TaskActionOffer } from '../shared/task-actions';
import type { ContextDocument, MemoryEditRequest, MemoryHistoryDocument, MemoryRetireRequest, MemoryWriteResult } from '../shared/context';
import { terminalBridge } from './terminal';
import { setupBridge } from './worktree-setup';
import { agentBrowserBridge } from './agent-browser';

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
    /** La foto del proyecto llega en incrementos sobre la última enviada (`shared/workspace-delta.ts`); `snapshot` da la entera. */
    onDelta: (listener: (delta: WorkspaceDelta) => void) => on('workspace:delta', listener),
    openFolder: () => ipcRenderer.invoke('workspace:open') as Promise<void>,
    createSession: (title: string, place?: SessionPlace, provider?: ChatProvider) => ipcRenderer.invoke('workspace:create-session', title, place, provider) as Promise<SessionDocument>,
    /** Layout del proyecto abierto: la caja de una sesión, y cámara, espacios y nombre (los guarda el host). */
    layout: {
      moveSession: (id: string, box: Partial<Box>) => ipcRenderer.invoke('workspace:session-box', id, box) as Promise<void>,
      change: (projectId: string, change: LayoutChange) => ipcRenderer.invoke('workspace:layout', projectId, change) as Promise<SpaceDocument | undefined>,
    },
    /** Órdenes de sesión fuera del turno: renombrar, archivar, cola, conversación nueva, compactar (`shared/session.ts`). */
    sessionAction: (id: string, action: SessionAction) => ipcRenderer.invoke('workspace:session-action', id, action) as Promise<SessionActionResult>,
    /** Permisos con los que nacen las sesiones del proyecto; `null` quita el predeterminado. */
    setSessionDefaults: (mode: PermissionModeId | null) => ipcRenderer.invoke('workspace:session-defaults', mode) as Promise<void>,
    command: (id: string, command: SessionCommand) => ipcRenderer.invoke('workspace:session-command', id, command) as Promise<void>,
    task: (id: string) => ipcRenderer.invoke('workspace:task', id) as Promise<TaskRecord>,
    runTask: (id: string) => ipcRenderer.invoke('workspace:run-task', id) as Promise<void>,
    /** Lo que la tarea admite ahora y por qué; la orden va a `phantom.control` del host y el resultado llega por el feed. */
    taskActions: (id: string) => ipcRenderer.invoke('workspace:task-actions', id) as Promise<TaskActionOffer>,
    taskAction: (id: string, action: TaskAction, reason?: string) => ipcRenderer.invoke('workspace:task-action', id, reason === undefined ? { action } : { action, reason }) as Promise<void>,
    review: (id: string) => ipcRenderer.invoke('workspace:review', id) as Promise<Review>,
    /** Cambia la mesa a otro proyecto que el host ya conoce, por su id. */
    openProject: (id: string) => ipcRenderer.invoke('workspace:open-project', id) as Promise<void>,
    /** Objetos del lienzo (nota, imagen, navegador, grupo): los guarda el host; llegan en la foto del proyecto. */
    objects: {
      create: (input: NewCanvasObject) => ipcRenderer.invoke('workspace:object-create', input) as Promise<CanvasObjectDocument>,
      addImage: (input: NewCanvasImage) => ipcRenderer.invoke('workspace:object-image', input) as Promise<CanvasObjectDocument>,
      update: (id: string, patch: CanvasObjectPatch) => ipcRenderer.invoke('workspace:object-update', id, patch) as Promise<CanvasObjectDocument>,
      remove: (id: string) => ipcRenderer.invoke('workspace:object-remove', id) as Promise<void>,
      readImage: (id: string) => ipcRenderer.invoke('workspace:object-read-image', id) as Promise<{ bytes: Uint8Array; mime: string }>,
    },
    /** Comentarios del lienzo (`comment.*` del host): el estado nuevo llega en la foto del proyecto. */
    comment: (command: CommentCommand) => ipcRenderer.invoke('workspace:comment', command) as Promise<void>,
    /** Pega el portapapeles en la ventana (el «Pegar» del menú del lienzo). */
    paste: () => ipcRenderer.invoke('workspace:paste') as Promise<void>,
    /** Abre una dirección http(s) en el navegador del sistema. */
    openExternal: (url: string) => ipcRenderer.invoke('workspace:open-external', url) as Promise<void>,
  },
  /** Memoria, documentos y skills del proyecto abierto, leídos del harness por MCP. Solo lectura. */
  context: {
    read: () => ipcRenderer.invoke('context:read') as Promise<ContextDocument>,
    history: (id: string) => ipcRenderer.invoke('context:history', id) as Promise<MemoryHistoryDocument>,
    /** Corregir o retirar una memoria con la revisión que se leyó. Un choque de revisión vuelve como `conflict`. */
    editMemory: (request: MemoryEditRequest) => ipcRenderer.invoke('context:memory-edit', request) as Promise<MemoryWriteResult>,
    retireMemory: (request: MemoryRetireRequest) => ipcRenderer.invoke('context:memory-retire', request) as Promise<MemoryWriteResult>,
  },
  /** Revisión de los cambios de una sesión (archivos y diff del host) y lo que se decide sobre ellos. */
  review: {
    read: (sessionId: string) => ipcRenderer.invoke('review:read', sessionId) as Promise<SessionReviewDocument>,
    /** Lo que se quedaría en disco al cerrar esa sesión o terminal; `null` si nada. */
    leftover: (sessionId: string) => ipcRenderer.invoke('review:leftover', sessionId) as Promise<SessionLeftover | null>,
    discard: (sessionId: string, target: DiscardTarget) => ipcRenderer.invoke('review:discard', sessionId, target) as Promise<SessionReviewDocument>,
    commit: (sessionId: string) => ipcRenderer.invoke('review:commit', sessionId) as Promise<SessionReviewDocument>,
    integrate: (sessionId: string) => ipcRenderer.invoke('review:integrate', sessionId) as Promise<IntegrateResult>,
    requestChanges: (sessionId: string, message: string) => ipcRenderer.invoke('review:request-changes', sessionId, message) as Promise<void>,
    resolve: (sessionId: string) => ipcRenderer.invoke('review:resolve', sessionId) as Promise<void>,
  },
  /** Entorno: servicios Docker Compose de los proyectos del host. Leer no cambia nada; `action` sí. */
  env: {
    list: () => ipcRenderer.invoke('env:list') as Promise<EnvDocument>,
    logs: (project: string, service: string) => ipcRenderer.invoke('env:logs', project, service) as Promise<string>,
    /** `confirmed`: ya dijiste que sí a actuar sobre un proyecto que no es el abierto. */
    action: (project: string, service: string, action: EnvActionName, confirmed: boolean) => ipcRenderer.invoke('env:action', project, service, action, confirmed) as Promise<void>,
  },
  /** Historial Git del proyecto abierto, de solo lectura. */
  repo: {
    graph: (limit?: number) => ipcRenderer.invoke('repo:graph', limit) as Promise<HistoryGraph>,
    commit: (oid: string) => ipcRenderer.invoke('repo:commit', oid) as Promise<HistoryCommitDetail>,
    diff: (oid: string, path: string, from?: string) => ipcRenderer.invoke('repo:diff', oid, path, from) as Promise<HistoryDiff>,
    /** Abre un archivo del proyecto con la aplicación del sistema. */
    openFile: (path: string) => ipcRenderer.invoke('repo:open-file', path) as Promise<void>,
  },
  /** Ajustes: lo del host y las preferencias del perfil de Electron. Cada guardado dice lo que no se pudo guardar. */
  /** Configurador de modelos: phantom.models.json del proyecto abierto, catálogo y modelos de la app. */
  models: {
    read: () => ipcRenderer.invoke('models:read') as Promise<ModelsSnapshot>,
    save: (input: ModelsSaveInput) => ipcRenderer.invoke('models:save', input) as Promise<ModelsSaveResult>,
  },
  settings: {
    read: () => ipcRenderer.invoke('settings:read') as Promise<SettingsSnapshot>,
    /** Detección de proveedores y catálogos: lanza las CLI en el host, puede tardar. */
    providers: (force: boolean) => ipcRenderer.invoke('settings:providers', force) as Promise<ProvidersSnapshot>,
    save: (change: SettingsChange) => ipcRenderer.invoke('settings:save', change) as Promise<SettingsSaveResult>,
    preferences: () => ipcRenderer.invoke('settings:preferences') as Promise<DesktopPreferences>,
    /** La preferencia de avisos ya resuelta (un «no molestar» caducado cuenta como apagado). */
    notices: () => ipcRenderer.invoke('settings:notices') as Promise<NoticePreferences>,
    /** Vigilar o dejar de vigilar una sesión: una sesión sin vigilar no avisa. */
    watchSession: (id: string, title: string, watch: boolean) => ipcRenderer.invoke('settings:watch-session', id, title, watch) as Promise<NoticePreferences>,
    exportData: (includeHistory: boolean) => ipcRenderer.invoke('settings:export', includeHistory) as Promise<ExportResult>,
    importData: () => ipcRenderer.invoke('settings:import') as Promise<ImportResult>,
    openFolder: (folder: SettingsFolder) => ipcRenderer.invoke('settings:open-folder', folder) as Promise<void>,
    /** Detiene el host (todas las sesiones y tareas) y cierra la app. Solo tras confirmarlo en la ventana. */
    shutdown: () => ipcRenderer.invoke('settings:shutdown') as Promise<void>,
  },
  /** Terminales (PTY) del proyecto abierto: `./terminal`. */
  terminal: terminalBridge,
  /** Preparación de la copia de trabajo de cada nodo (worktree e instalación de dependencias). */
  setup: setupBridge,
  /** Vistas que abren los agentes (`./agent-browser`). */
  agentBrowser: agentBrowserBridge,
  /** Lo que espera a Carlos en todos los proyectos del host. */
  attention: {
    snapshot: () => ipcRenderer.invoke('attention:snapshot') as Promise<AttentionSnapshot | null>,
    onUpdate: (listener: (snapshot: AttentionSnapshot) => void) => on('attention:update', listener),
  },
  /** La conversación principal del proyecto (el coordinador). Las órdenes se confirman por promesa; el estado llega por fotos. */
  coordinator: {
    snapshot: () => ipcRenderer.invoke('coordinator:snapshot') as Promise<CoordinatorSnapshot | null>,
    onUpdate: (listener: (snapshot: CoordinatorSnapshot) => void) => on('coordinator:update', listener),
    send: (text: string) => ipcRenderer.invoke('coordinator:send', text) as Promise<void>,
    stop: () => ipcRenderer.invoke('coordinator:stop') as Promise<void>,
    reset: () => ipcRenderer.invoke('coordinator:reset') as Promise<void>,
    permission: (requestId: string, decision: 'allow' | 'always' | 'deny') => ipcRenderer.invoke('coordinator:permission', requestId, decision) as Promise<void>,
    question: (requestId: string, answers: Record<string, string> | null) => ipcRenderer.invoke('coordinator:question', requestId, answers) as Promise<void>,
  },
  /** Shell de escritorio: versión, destino de una notificación y arranque del host por su servicio de systemd. */
  shell: {
    info: () => ipcRenderer.invoke('shell:info') as Promise<ShellInfo>,
    /** El main pide ir a un aviso (clic en una notificación o en la bandeja). */
    onOpenAttention: (listener: (itemId: string) => void) => on('shell:open-attention', listener),
    /** Destino que llegó antes de que la ventana cargara; se entrega una vez. */
    takeOpenAttention: () => ipcRenderer.invoke('shell:take-open') as Promise<string | null>,
    hostService: () => ipcRenderer.invoke('shell:host-service') as Promise<HostServiceStatus>,
    /** Pide a systemd que arranque el host. Rechaza con el motivo; la conexión se ve por la foto del proyecto (`workspace.onDelta`). */
    startHost: () => ipcRenderer.invoke('shell:host-start') as Promise<void>,
  },
};

export type PhantomBridge = typeof phantom;

contextBridge.exposeInMainWorld('phantom', phantom);
