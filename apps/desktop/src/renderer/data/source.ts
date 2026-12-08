/**
 * El contrato entre la mesa y de donde salen sus datos. La mesa (`../mesa/Mesa.tsx`) solo habla con un
 * `MesaSource`: la demo y la fuente real sobre el preload implementan el mismo contrato.
 *
 * Qué viene del harness y qué no: las tareas del lienzo (`workspace.tasks`) y el uso de los proveedores
 * (`providers`) copian sus tipos (`@ds/patterns/task`, `phantom show`, `phantom board`). Proyectos, espacios,
 * sesiones, revisión, objetos del mapa y ajustes son estado del host y de la UI: el harness no los conoce.
 */
import type { CanvasWorkspace } from '@ds/patterns/canvas';
import type { ContextData } from '@ds/patterns/context';
import type { CommandId, MapItem, MesaSpace, Provider, SidebarProject } from '@ds/patterns/mesa';
import type { Review, ReviewComment } from '@ds/patterns/review';
import type { PermissionDecision, Session, SessionConfig, SessionProvider } from '@ds/patterns/session';
import type { SettingsFacts, SettingsValues } from '@ds/patterns/settings';
import type { EnvAction, EnvProject, EnvService, EnvSnapshot } from '@ds/patterns/environment';
import type { HistoryCommitDetail, HistoryDiff, HistoryFile, HistoryGraph } from '@ds/patterns/history';
import type { CanvasTask } from '@ds/patterns/canvas';
import type { HarnessStatus } from '../../preload/index';
import type { HostStatus, ProjectDocument } from '../../shared/workspace';
import type { CanvasObjectDocument, CanvasObjectPatch, NewCanvasImage, NewCanvasObject } from '../../shared/canvas-objects';
import type { CanvasCommentDocument, CommentCommand } from '../../shared/canvas-comments';
import type { TaskRecord } from '@ds/patterns/task';
import type { CoordinatorDesk } from '../coordinator/conversation';
import type { TaskAction, TaskActionOffer } from '../../shared/task-actions';
import type { SessionLeftover } from '../../shared/session-review';
import type { ContextSource } from './context';
import type { ProjectLayout, RecentProject, SessionPlace } from '../../shared/layout';
import type { LayoutSource } from './layout';
import type { SessionOps, SessionsView, SessionWatching } from './session-ops';
import type { TerminalSource } from './terminal';
import type { SetupSource } from './worktree-setup';

export type { HarnessStatus };

/** Lo que llevas decidido en la revisión de una sesión: archivos vistos y lo descartado. Estado local de la UI. */
export interface ReviewPass {
  viewed: readonly string[];
  discardedFiles: readonly string[];
  discardedHunks: readonly string[];
}

/** Un paso que Phantom propone al responder: un comando del registro o llevar la vista a un nodo. */
export interface PhantomPlanStep {
  command?: CommandId;
  label: string;
  /** Llevar la vista a un nodo del lienzo (sesión o tarea). */
  flyTo?: string;
  /** Espera tu sí: el nivel del comando en el registro no es `auto` (ADR 0008). */
  confirm?: boolean;
  /**
   * La acción real del paso, cuando la trae la fuente (una orden de mesa del coordinador). La mesa la ejecuta
   * al hacerse o al aprobarse, en vez de deducirla del comando; si falla, el paso queda en error.
   */
  run?: () => Promise<void>;
  /** Dijiste que no a un paso que esperaba tu sí: la fuente lo anota para contárselo al agente. */
  reject?: () => void;
}

/** Catálogo de modelos por proveedor: lo que publica el host (`chat.models`). */
export type SessionModels = Partial<Record<SessionProvider, readonly string[]>>;
/**
 * Notas, imágenes, navegadores y grupos del lienzo. Las órdenes se confirman por promesa con el documento que
 * quedó guardado; la lista completa llega por `MesaSink.objects`. En Electron los guarda el host; la demo, en
 * memoria.
 */
export interface CanvasObjectsSource {
  /** Dónde se guardan: `host` sobrevive a recargar la app; `memory` vive lo que la ventana. */
  storage: 'host' | 'memory';
  /** La app puede montar la página viva de un navegador (`<webview>` de Electron). */
  liveBrowser: boolean;
  create(input: NewCanvasObject): Promise<CanvasObjectDocument>;
  addImage(input: NewCanvasImage): Promise<CanvasObjectDocument>;
  update(id: string, patch: CanvasObjectPatch): Promise<CanvasObjectDocument>;
  remove(id: string): Promise<void>;
  readImage(id: string): Promise<{ bytes: Uint8Array; mime: string }>;
  /** Abre una dirección http(s) en el navegador del sistema. */
  openExternal(url: string): Promise<void>;
  /** Pega el portapapeles en la ventana: el evento `paste` llega al lienzo. Sin ella, el menú no ofrece «Pegar». */
  paste?(): Promise<void>;
}

/**
 * Hilos de comentarios del lienzo. Las órdenes se confirman por promesa; la lista completa llega por
 * `MesaSink.comments`. Solo con el host: la demo no tiene dónde guardarlos y no los ofrece.
 */
export interface CommentsSource {
  run(command: CommentCommand): Promise<void>;
}

/** Hoja «Entorno»: servicios Docker Compose de los proyectos del host. Se lee a demanda; no hay eventos. */
export interface EnvironmentSource {
  read(): Promise<EnvSnapshot>;
  logs(project: EnvProject, service: EnvService): Promise<string>;
  /** Pide la acción una vez; termina cuando el host contesta. No relee: eso lo decide quien llama. */
  act(project: EnvProject, service: EnvService, action: EnvAction): Promise<void>;
}

/** Hoja «Historial»: commits del repositorio del proyecto abierto, de solo lectura. */
export interface HistorySource {
  graph(limit?: number): Promise<HistoryGraph>;
  commit(oid: string): Promise<HistoryCommitDetail>;
  diff(oid: string, file: HistoryFile): Promise<HistoryDiff>;
  /** Abre un archivo del proyecto con la aplicación del sistema. */
  openFile?(path: string): Promise<void>;
}

/** Lo que la fuente le cuenta a la mesa mientras está conectada. Lo implementa la mesa. */
export interface MesaSink {
  /** Cambia una sesión (llega un evento del host). */
  patchSession(id: string, change: (session: Session) => Session): void;
  /** Llega otra vuelta de la revisión de una sesión. */
  deliverReview(id: string, review: Review): void;
  /** La sesión ya no tiene cambios que revisar (se integraron, se descartaron o cambió el proyecto). */
  dropReview?(id: string): void;
  /** La revisión vigente de una sesión y lo que llevas decidido en ella. */
  reviewOf(id: string): { review: Review; pass: ReviewPass } | undefined;
  /** Las tareas del lienzo cambiaron (llega la foto o una tarea del harness): la lista completa. */
  tasks(tasks: CanvasTask[]): void;
  /** Cambió la conexión con el harness. */
  harness(status: HarnessStatus): void;
  /** Cambió el uso de proveedores (`null`: sin dato). Solo en modo host. */
  providers?(providers: Provider[] | null): void;
  workspace?(project: ProjectDocument | null, sessions: Session[], status: HostStatus, models: SessionModels): void;
  /** Los objetos del lienzo del proyecto abierto: la lista completa. */
  objects?(objects: CanvasObjectDocument[]): void;
  /** Los hilos de comentarios del proyecto abierto: la lista completa. */
  comments?(comments: CanvasCommentDocument[]): void;
  /** Cámara, espacios y cajas de las sesiones del proyecto abierto, y los proyectos recientes del host. */
  layout?(layout: ProjectLayout, projects: RecentProject[]): void;
  /** Proveedores, catálogos, árboles y archivadas de las sesiones (`session-ops.ts`). Solo en modo host. */
  sessionsView?(view: SessionsView): void;
}

/** Cómo llega la respuesta de Phantom a un pedido, paso a paso. Lo implementa la mesa. */
export interface PhantomReplySink {
  /** Phantom empieza a responder: aparece su turno. */
  open(): void;
  /** Aparece el paso `index`, en curso. */
  step(index: number, step: PhantomPlanStep): void;
  /** El paso `index` se hizo (`done`: la mesa lo ejecuta), espera tu sí (`approval`) o falló (`error`). */
  settle(index: number, outcome: 'done' | 'approval' | 'error'): void;
  /** Texto final del turno. */
  close(text: string): void;
}

export interface MesaSource {
  mode?: 'demo' | 'host';
  /* ---------- Lectura ---------- */

  projects: SidebarProject[];
  spacesOf(projectId: string): MesaSpace[];
  /** Tareas del harness en el plano (sin proyecto ni rama: los pone la mesa). */
  workspace: CanvasWorkspace;
  sessions: Session[];
  mapItems: MapItem[];
  providers: Provider[];
  /** Revisiones por id de sesión: solo las sesiones con cambios que revisar. */
  reviews: Record<string, Review>;
  context: ContextData;
  settings: { facts: SettingsFacts; saved: SettingsValues };
  /** Conexión con el harness; sin ella (la demo), las tareas son de mentira. */
  harness?: HarnessStatus;
  /** Modelos que se ofrecen a una sesión, por proveedor. Sin entrada, el nodo no ofrece elegir modelo. */
  models: SessionModels;
  /** Objetos del lienzo. Sin ella, la mesa no ofrece crearlos. */
  objects?: CanvasObjectsSource;
  /** Comentarios del lienzo. Sin ella, la herramienta Comentario no se ofrece. */
  comments?: CommentsSource;
  /** Posiciones, cámara, espacios y proyectos guardados en el host. Sin ella (la demo), la mesa usa su rejilla. */
  layout?: LayoutSource;
  /** Terminales (PTY del host). Sin ella, la mesa no ofrece la terminal. */
  terminals?: TerminalSource;
  /** Preparación de la copia de trabajo de cada nodo (worktree e instalación). Sin ella, no hay banda. */
  setups?: SetupSource;

  /** Hoja «Entorno». Sin ella (la demo), la barra superior no la ofrece. */
  environment?: EnvironmentSource;
  /** Hoja «Historial». Sin ella (la demo), la barra superior no la ofrece. */
  history?: HistorySource;

  /** Conecta la mesa a los eventos vivos. Devuelve la desconexión. */
  connect(sink: MesaSink): () => void;

  /* ---------- Órdenes a una sesión ---------- */
  /* La creación devuelve identidad canónica; las órdenes se confirman por promesa y el estado llega por el sink. */

  /** `place`: dónde nace en el lienzo y en qué espacio (solo con `layout`). */
  createSession(title: string, place?: SessionPlace, provider?: SessionProvider): Promise<Session>;
  /** Órdenes de sesión fuera del turno: renombrar, archivar, cola, contexto. Sin ellas, la mesa no las ofrece. */
  sessionOps?: SessionOps;
  /** Sesiones sin vigilar (perfil de la app). Sin ella, el menú no ofrece pausar los avisos de una sesión. */
  watching?: SessionWatching;
  send(id: string, text: string): Promise<void>;
  stop(id: string): Promise<void>;
  closeSession?(id: string): Promise<void>;
  /**
   * Antes de cerrar: lo que se quedaría en disco (copia y rama con cambios sin incorporar), o `null` si cerrar
   * no deja nada. Sin ella (la demo) se cierra sin preguntar.
   */
  closeCheck?(id: string): Promise<SessionLeftover | null>;
  configure(id: string, change: SessionConfig): Promise<void>;
  removeQueued(id: string, queuedId: string): Promise<void>;
  answerPermission(id: string, requestId: string, decision: PermissionDecision): Promise<void>;
  answerQuestion(id: string, requestId: string, answers: Record<string, string> | null): Promise<void>;
  openFolder?(): Promise<void>;
  task?(id: string): Promise<TaskRecord>;
  runTask?(id: string): Promise<void>;
  /** Acciones que la tarea admite ahora (ejecutar, cancelar, recuperar, verificar, detener, ampliar) y su motivo. */
  taskActions?(id: string): Promise<TaskActionOffer>;
  /** Pide una de ellas al controlador. El estado nuevo llega por el feed de tareas, no por esta promesa. */
  taskAction?(id: string, action: TaskAction, reason?: string): Promise<void>;
  /** Contexto real del proyecto abierto (memoria, documentos, skills). Sin él, la hoja enseña `context`. */
  liveContext?: ContextSource;
  reviewTask?(id: string): Promise<Review>;

  /* ---------- Revisión ---------- */

  /* Con el host, cada orden es una promesa: si falla, la mesa lo dice. La demo responde en el acto. */

  /** Pide cambios con tus comentarios: la sesión trabaja y devuelve otra vuelta. */
  requestChanges(sessionId: string, comments: readonly ReviewComment[], message: string): void | Promise<void>;
  /** Pide resolver el conflicto con la rama base. */
  askToResolve(sessionId: string): void | Promise<void>;
  /** Incorpora la rama: entra en cola y, si sale bien, queda integrada. */
  integrate(sessionId: string): void | Promise<void>;
  /** Descarta archivos o trozos: lo que quede se cuenta en la sesión. `target`: lo último descartado. */
  discard(sessionId: string, review: Review, pass: ReviewPass, target: { fileId: string; hunkId?: string }): void | Promise<void>;
  /** ¿La sesión tiene rama propia que incorporar? Sin esta función (la demo), sí. */
  integrable?(sessionId: string): boolean;
  /** «Pendiente de cerrar»: registra lo que la sesión dejó sin registrar. Sin ella (la demo), el deber solo se quita. */
  closeChores?(sessionId: string): Promise<void>;
  /** Lee ya los cambios de una sesión; `true` si hay algo que revisar. */
  loadReview?(sessionId: string): Promise<boolean>;
  /** Cambió lo que llevas visto en la revisión de una sesión. */
  markViewed?(sessionId: string, viewed: readonly string[]): void;

  /* ---------- Phantom ---------- */

  /** Un pedido a Phantom. `working`: la sesión que trabaja ahora, por si el pedido la nombra. */
  ask(text: string, working: { id: string; title: string } | undefined, reply: PhantomReplySink): void;
  /** Diste el sí a un paso que lo esperaba: Phantom lo ejecuta y avisa con `done`. */
  approveStep(done: () => void): void;

  /**
   * El coordinador real (solo con el host): avisos de todos los proyectos, puerto de órdenes de mesa y
   * conversación. Sin él (la demo), Phantom responde con su guion.
   */
  desk?: CoordinatorDesk;

  /** Guarda los ajustes (la apariencia la aplica la mesa con el tema). */
  saveSettings(values: SettingsValues): void;
}
