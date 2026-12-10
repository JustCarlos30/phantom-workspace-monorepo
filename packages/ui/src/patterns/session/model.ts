/**
 * Modelo de una sesión: lo que el host y el harness exponen de verdad, sin inventar campos. Estado: alpha.
 *
 * Fuentes (ver `SessionNode.mdx`, «De dónde sale cada dato»):
 * - conversación: `chat.update` (mensajes con partes, cola, compactación, contexto);
 * - trazas de agente: actividad actual, modelo pedido y observado, subagentes;
 * - eventos del workspace: `terminal` / `card` / `integration` y las alertas `stalled` / `unattended`;
 * - ejecución del harness: fase, ronda, hijos, checks y bloqueo;
 * - terminal: estado leído de la pantalla del PTY.
 *
 * Solo `SessionRun` (y lo que cuelga de él) sale del harness, con su vocabulario (`../task/model`). La sesión,
 * el chat, la terminal, la integración y la revisión son estado local de la UI y del host: el harness no los
 * conoce, y sus estados (`review`, `failed`…) no son estados de tarea.
 *
 * Regla del patrón: el estado visible se deriva en UN solo sitio, `sessionState`. El nodo, la línea de
 * Phantom, el indicador del borde y los avisos leen de ahí; nadie vuelve a deducirlo.
 */
import type { IconName } from '../../components/Icon/icons';
import type { StatusKey } from '../../components/Status/Status';
import { CAUSE_LABEL, type BlockCause, type TaskAcceptance, type TaskLane, type TaskStatus } from '../task/model';

/* ---------- Quién y cómo ---------- */

export type SessionProvider = 'claude' | 'codex' | 'opencode' | 'terminal';

export const SESSION_PROVIDER_LABEL: Record<SessionProvider, string> = {
  claude: 'Claude',
  codex: 'Codex',
  opencode: 'OpenCode',
  terminal: 'Terminal',
};

export const SESSION_PROVIDER_ICON: Record<SessionProvider, IconName> = {
  claude: 'claude',
  codex: 'codex',
  opencode: 'opencode',
  terminal: 'terminal',
};

/** Las dos vistas del mismo nodo: una sola cabecera y un solo estado. */
export type SessionView = 'chat' | 'terminal';

/** `chat.configure.permissionMode`. */
export type PermissionMode = 'ask' | 'auto' | 'full';

/** La palabra del modo cambia con el proveedor: Codex y OpenCode no «preguntan todo». */
export function permissionModeLabel(mode: PermissionMode, provider: SessionProvider): string {
  if (mode === 'full') return 'Total';
  if (provider === 'claude') return mode === 'ask' ? 'Pregunta todo' : 'Autónomo';
  if (mode === 'auto') return 'Puede editar';
  return provider === 'opencode' ? 'Con aprobación' : 'Solo lectura';
}

/** Esfuerzo o variante admitidos por proveedor (`shared/chat-options`). OpenCode: los que traiga el modelo. */
export const SESSION_EFFORTS: Record<SessionProvider, readonly string[]> = {
  claude: ['low', 'medium', 'high', 'xhigh', 'max'],
  codex: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'],
  opencode: [],
  terminal: [],
};

export const EFFORT_LABEL: Record<string, string> = {
  none: 'sin razonar',
  minimal: 'mínimo',
  low: 'bajo',
  medium: 'medio',
  high: 'alto',
  xhigh: 'muy alto',
  max: 'máximo',
};

/** Lo que cada proveedor NO da: el nodo calla esas piezas en lugar de pintarlas vacías. */
export const PROVIDER_CAPS: Record<SessionProvider, { asks: boolean; thinking: boolean; diffs: boolean; compaction: boolean; streaming: boolean }> = {
  claude: { asks: true, thinking: true, diffs: true, compaction: true, streaming: true },
  codex: { asks: false, thinking: true, diffs: false, compaction: false, streaming: true },
  opencode: { asks: true, thinking: false, diffs: true, compaction: true, streaming: false },
  terminal: { asks: false, thinking: false, diffs: false, compaction: false, streaming: false },
};

export interface SessionModel {
  /** Lo pedido (`requestedModel`). */
  requested?: string;
  /** Lo que el proveedor dijo usar (`observedModel`). Codex no lo informa. */
  observed?: string;
  effort?: string;
}

/* ---------- La conversación: partes de un mensaje ---------- */

export type StepStatus = 'running' | 'done' | 'error' | 'stopped';

export interface TextPart {
  type: 'text';
  text: string;
}

/** Razonamiento. OpenCode no lo expone. */
export interface ThinkingPart {
  type: 'thinking';
  text: string;
}

export interface ToolPart {
  type: 'tool';
  id: string;
  /** Nombre de la herramienta (`Bash`, `Edit`, `Read`, `shell`…). */
  name: string;
  /** Sobre qué actúa, en una línea (≤ 240). */
  detail: string;
  status: StepStatus;
  /** Salida recortada (≤ 6000). */
  output?: string;
  /** Solo en ediciones de Claude y OpenCode. */
  diff?: { added: number; removed: number };
}

/** Subagente: una llamada `Agent`/`Task` con sus pasos. */
export interface AgentPart {
  type: 'agent';
  id: string;
  /** Tipo de subagente («Explore», «revisor»). */
  kind: string;
  prompt: string;
  /** Lo último que dijo. */
  text?: string;
  model?: string;
  status: StepStatus;
  steps: { id: string; name: string; detail: string; status: StepStatus }[];
  /** Pasos en total (la lista llega recortada a 40). */
  total: number;
}

export type PermissionStatus = 'pending' | 'allowed' | 'always' | 'denied' | 'cancelled';

/** Permiso de herramienta. Solo en conversación: Codex nunca pregunta y el harness tampoco. */
export interface PermissionPart {
  type: 'permission';
  id: string;
  tool: string;
  /** El objeto exacto: comando, ruta. */
  detail: string;
  /** Por qué lo pide. */
  reason?: string;
  status: PermissionStatus;
  /** Puede romper algo: no se ofrece «siempre». */
  danger?: boolean;
}

export interface SessionQuestion {
  question: string;
  header?: string;
  multiSelect?: boolean;
  options: { label: string; description?: string }[];
}

export type QuestionStatus = 'pending' | 'answered' | 'skipped' | 'cancelled';

export interface QuestionPart {
  type: 'question';
  id: string;
  questions: SessionQuestion[];
  status: QuestionStatus;
  /** Respuesta por texto de la pregunta. */
  answers?: Record<string, string>;
}

/** Aviso del host dentro del hilo («Cambió de motor», «Reanudó»). */
export interface NoticePart {
  type: 'notice';
  text: string;
}

/**
 * Delegó en Phantom: el agente registró una tarea o una card en el harness y espera su resultado. El detalle
 * vivo (fase, checks, bloqueo) está en `session.run`; aquí queda en el hilo cuándo y qué delegó.
 */
export interface DelegationPart {
  type: 'delegation';
  id: string;
  taskId: string;
  goal: string;
  lane: TaskLane;
  /** Modelo del ejecutor (`claude-code/sonnet`). */
  model?: string;
  /** Cómo acabó, si acabó. Completada no es integrada. */
  outcome?: 'completed' | 'blocked' | 'cancelled';
}

export type SessionPart = TextPart | ThinkingPart | ToolPart | AgentPart | PermissionPart | QuestionPart | NoticePart | DelegationPart;

export type MessageStatus = 'streaming' | 'done' | 'error' | 'stopped';

export interface SessionMessage {
  id: string;
  role: 'user' | 'assistant';
  parts: SessionPart[];
  status: MessageStatus;
  /** Texto del error del proveedor. */
  error?: string;
  /** Hora ya formateada («19:04»). */
  at?: string;
  /** Uso del turno. */
  usage?: { duration?: string; cost?: string };
}

/* ---------- Plan, ejecución y bloqueo ---------- */

export interface SessionPhase {
  id: string;
  title: string;
  status: 'pending' | 'running' | 'done' | 'blocked';
}

/**
 * Fase de una ejecución del harness, derivada para la vista: `task.status` (`ready` → `waiting`, `running`,
 * `verifying` → `checks`, `blocked`, `completed`, `cancelled`) y la fase en curso de `run.timings`
 * (`agent_round_0` → `agent`, `agent_round_N` → `repair`, `children`, `judge`). El harness no la guarda.
 */
export type RunPhase = 'waiting' | 'agent' | 'checks' | 'repair' | 'judge' | 'children' | 'completed' | 'blocked' | 'cancelled';

/** `task.cause` (`classifyBlock` del harness). */
export type BlockerCategory = BlockCause;

/**
 * Quién puede resolver el bloqueo. Es lo que separa «te necesita» de «falló» y de «se arregla solo»: el
 * estado `blocked` de una terminal los mezcla. Estado local de la UI: el harness no lo publica; se deduce de
 * la causa (`provider` con `task.waiting` se reintenta sola) y de quién lanzó la tarea.
 */
export type BlockerAutonomy = 'auto' | 'orchestrator' | 'ask_user' | 'human';

export interface SessionBlocker {
  /** `task.cause`. */
  category: BlockerCategory;
  autonomy: BlockerAutonomy;
  /** Qué pasó, en una frase. */
  summary: string;
  /** Cómo se sale. */
  remedy?: string;
  /** Comandos que lo resuelven (≤ 4). */
  commands?: string[];
  /** Cuándo se reintenta solo («14:30»). */
  retryAt?: string;
  /**
   * Minutos que lleva sin resolverse. Lo que se resuelve abajo (`auto`, `orchestrator`) no sube; si pasa de
   * `ESCALATE_MINUTES`, caduca y sube como «Sin avances» (ADR 0008).
   */
  minutes?: number;
}

export const BLOCKER_CATEGORY_LABEL: Record<BlockerCategory, string> = CAUSE_LABEL;

/**
 * Un check del contrato con su resultado en la última verificación (`run.evidence.at(-1).checks[].passed`).
 * Sin resultado, `passed` falta.
 */
export interface RunCheck {
  name: string;
  passed?: boolean;
  /** Pruebas pasadas y totales, si el check las informa (`tests.counts`). */
  tests?: { passed: number; total: number };
}

/** Lo que pinta un check. No hay evento de inicio de check: «en curso» se deduce de la fase `checks`. */
export type RunCheckState = 'pending' | 'running' | 'passed' | 'failed';

export const runCheckState = (check: RunCheck, phase?: RunPhase): RunCheckState =>
  check.passed === true ? 'passed' : check.passed === false ? 'failed' : phase === 'checks' ? 'running' : 'pending';

export interface RunChild {
  key: string;
  /** Estado de la tarea hija: `run.children[].status` de `phantom show`, o `child.settled.status` al cerrarse. */
  status: TaskStatus;
  activity?: string;
}

/** Una ejecución del harness ligada a la sesión. */
export interface SessionRun {
  taskId: string;
  /** Qué se pidió. */
  goal: string;
  lane: TaskLane;
  phase: RunPhase;
  /** Ronda del agente (1 = primera; las siguientes son reparaciones). */
  round: number;
  /** Qué hace ahora. */
  activity?: string;
  checks: RunCheck[];
  children?: RunChild[];
  /** `run.tokensSpent` frente a `contract.budget.maxTokens`. El gasto no llega como evento: se consulta. */
  budget?: { tokensSpent: number; maxTokens: number };
  blocker?: SessionBlocker;
  /** Lleva demasiado sin avanzar. */
  stalled?: boolean;
  /** `closure.acceptance` del cierre. Aceptada no es integrada: la integración el harness no la registra. */
  acceptance?: TaskAcceptance;
  /** El harness sospecha un bucle (`run.loop_suspected`): repite la misma llamada. */
  loop?: { call: string; repeats: number };
}

/* ---------- Lo demás que puede pasarle ---------- */

export interface SessionTerminal {
  process: 'running' | 'connecting' | 'exited' | 'lost';
  exitCode?: number;
  /** Leído de la pantalla del PTY (`session.changed.screenState`). */
  screen?: 'working' | 'awaiting_approval' | 'awaiting_input';
  /** `trust`: pide confiar en la carpeta. */
  screenReason?: 'trust';
  /** Últimas líneas. En el mapa no hay xterm: es esta foto. */
  tail: string[];
  cwd?: string;
  size?: string;
}

export interface SessionQuota {
  state: 'waiting' | 'rerouted' | 'resumed';
  from?: string;
  to?: string;
  /** Cuándo se reanuda («14:30»). */
  resumesAt?: string;
}

/** Un proceso o servicio que la sesión lanzó (`agent launch`, `env up`). Es suyo: cuelga de ella. */
export interface SessionProcess {
  id: string;
  /** Nombre legible («Storybook · 6006»). */
  title: string;
  running: boolean;
  url?: string;
}

/**
 * Un deber que la sesión dejó sin cerrar: una tarea suya para revisar o bloqueada, o cambios sin registrar.
 * Va al resumen de Titi, no interrumpe (ADR 0008).
 */
export interface SessionChore {
  kind: 'task-review' | 'task-blocked' | 'task-unrun' | 'uncommitted';
  /** Qué es («task-c41d · Retirar Patterns/Sidebar», «4 archivos»). */
  title: string;
  /** Hace cuánto, ya formateado («3 días»). */
  age?: string;
}

export const CHORE_LABEL: Record<SessionChore['kind'], string> = {
  'task-review': 'Tarea para revisar',
  'task-blocked': 'Tarea bloqueada',
  'task-unrun': 'Tarea sin correr',
  uncommitted: 'Cambios sin registrar',
};

export type IntegrationStatus = 'queued' | 'ready' | 'conflict' | 'rejected' | 'integrated' | 'failed';

export interface Session {
  id: string;
  title: string;
  provider: SessionProvider;
  view: SessionView;
  project?: { name: string; branch: string; ownWorktree?: boolean };
  model?: SessionModel;
  permissionMode?: PermissionMode;
  /** El host no llega al proveedor. */
  offline?: boolean;
  /** `chat.update.running`. */
  running?: boolean;
  /** Compactando el contexto (`operation: 'compact'`). */
  compacting?: boolean;
  /** La última compactación falló y nada ha pasado después en el hilo: el motivo, tal como lo dio el host. */
  compactionFailed?: { reason: string; at?: string };
  messages: SessionMessage[];
  /** Mensajes en espera: se envían al terminar el turno. */
  queue?: { id: string; text: string }[];
  /** Tras detener, la cola espera a que la reanudes. */
  queuePaused?: boolean;
  /** Tokens de contexto medidos y, si se conoce, la ventana. Nunca un porcentaje inventado. */
  context?: { tokens: number; window?: number };
  /**
   * Curva del contexto por turno (lo que el modelo lee, sin la salida) y su tope. Al pasarlo, la sesión se compacta
   * sola al acabar el turno. `compactions`: índices de `samples` donde empezó una compactación.
   */
  contextCurve?: ContextCurveData;
  /** Coste acumulado, ya formateado. */
  cost?: string;
  /** Plan por fases que el agente declara. */
  plan?: SessionPhase[];
  run?: SessionRun;
  terminal?: SessionTerminal;
  quota?: SessionQuota;
  integration?: IntegrationStatus;
  /**
   * Debería estar trabajando y lleva estos minutos sin eventos: la alerta `stalled` del workspace, `run.idle`
   * del harness o la terminal sin salida. Hasta `ESCALATE_MINUTES` es «Sin actividad»; después, «Sin avances».
   */
  stalledMinutes?: number;
  /** Procesos y servicios que lanzó. Si su turno terminó y uno sigue vivo, la sesión espera por él. */
  processes?: SessionProcess[];
  /** Deberes que dejó sin cerrar. */
  chores?: SessionChore[];
  /** Estado que el propio agente declaró (`terminal.agent.report`). */
  declared?: { status: 'review' | 'blocked'; reason?: string };
  /** Cambios que dejó el trabajo. */
  changes?: SessionChanges;
  /** La última respuesta terminó y aún no la has visto. */
  unseen?: boolean;
  /** Hace cuánto cambió («2 min») y cuánto lleva («1 h 12 min»). */
  updated?: string;
  duration?: string;
  /** Notas e imágenes colgadas: lo que entra en su contexto (sección «Contexto»). */
  attachments?: SessionAttachment[];
}

/* ---------- Contexto: lo colgado de la sesión ---------- */

/**
 * Cómo se colgó: soltando el objeto encima (`drop`), pegándolo en su campo (`paste`) o nombrándolo con
 * `@nota` (`mention`). Las tres dan lo mismo; se guarda para decir de dónde vino.
 */
export type AttachmentVia = 'drop' | 'paste' | 'mention';

export const ATTACHMENT_VIA_WORD: Record<AttachmentVia, string> = {
  drop: 'soltada encima',
  paste: 'pegada en el campo',
  mention: 'con @nota',
};

/**
 * Una nota o imagen colgada. `version` sube cada vez que el objeto cambia (el host la lleva). La entrega es
 * un mensaje que el host escribe en la sesión, con el texto y el Enter por separado; solo cuenta como
 * recibida cuando el hook `UserPromptSubmit` de esa sesión devuelve su marca (ADR 0009, incidente punto 2).
 */
export interface SessionAttachment {
  /** Id del objeto del lienzo. */
  id: string;
  kind: 'note' | 'image';
  title: string;
  via: AttachmentVia;
  version: number;
  /** Lo último que el hook confirmó: qué versión y en qué turno (número de prompt de la sesión). */
  received?: { version: number; turn: number; age?: string };
  /** Escrito en la sesión y sin confirmar todavía. */
  sending?: { version: number };
  /** El hook no lo confirmó a tiempo, o no se pudo copiar la imagen: el motivo literal. */
  failed?: { version: number; reason: string };
  /** Imagen: nombre del archivo que lee el agente, en la carpeta de adjuntos del host (fuera del worktree). */
  file?: string;
  /** Imagen: tamaño natural, para el mensaje. */
  size?: { width: number; height: number };
}

/**
 * En qué va lo colgado. `pending`: aún no se escribió (la sesión está en un turno o sin conexión; sale al
 * terminar). `sending`: escrito, esperando al hook. `received`: el agente lo tiene en su versión actual.
 * `changed`: lo leyó, pero cambió después y la versión nueva aún no llegó. `failed`: no llegó.
 */
export type AttachmentStage = 'pending' | 'sending' | 'received' | 'changed' | 'failed';

export const ATTACHMENT_STAGE_WORD: Record<AttachmentStage, string> = {
  pending: 'Pendiente',
  sending: 'Entregando',
  received: 'Recibida',
  changed: 'Cambió',
  failed: 'No llegó',
};

export const ATTACHMENT_STAGE_TONE: Record<AttachmentStage, StatusKey> = {
  pending: 'paused',
  sending: 'working',
  received: 'done',
  changed: 'attention',
  failed: 'error',
};

export function attachmentStage(attachment: SessionAttachment): AttachmentStage {
  const { version, received, sending, failed } = attachment;
  if (failed && failed.version === version) return 'failed';
  if (sending && sending.version === version) return 'sending';
  if (received?.version === version) return 'received';
  return received ? 'changed' : 'pending';
}

/** Lo que cuenta la línea de una pieza: «Turno 4 · v2 desde entonces», «Sale al terminar el turno». */
export function attachmentDetail(attachment: SessionAttachment, session?: Pick<Session, 'running' | 'offline'>): string {
  const stage = attachmentStage(attachment);
  const when = session?.offline ? 'sale al volver la conexión' : session?.running ? 'sale al terminar el turno' : 'sale ahora';
  const turn = attachment.received?.turn;
  switch (stage) {
    case 'received':
      return [`Leída en el turno ${turn}`, attachment.received?.age].filter(Boolean).join(' · ');
    case 'changed':
      return `Leyó la anterior en el turno ${turn}; la nueva ${when}`;
    case 'sending':
      return 'Escrita; falta que el agente la confirme';
    case 'failed':
      return attachment.failed?.reason ?? 'No llegó';
    default:
      return `${when.charAt(0).toUpperCase()}${when.slice(1)}`;
  }
}

/** El resumen de la sección: «3 colgadas · 1 cambió», y si algo pide que lo mires (cambió o no llegó). */
export function contextSummary(attachments: readonly SessionAttachment[]): { line: string; unsent: number; failed: number } {
  const count: Record<AttachmentStage, number> = { pending: 0, sending: 0, received: 0, changed: 0, failed: 0 };
  for (const attachment of attachments) count[attachmentStage(attachment)] += 1;
  const total = attachments.length;
  const parts = [
    `${total} ${total === 1 ? 'colgada' : 'colgadas'}`,
    count.failed ? `${count.failed} no ${count.failed === 1 ? 'llegó' : 'llegaron'}` : null,
    count.changed ? `${count.changed} ${count.changed === 1 ? 'cambió' : 'cambiaron'}` : null,
    count.pending ? `${count.pending} ${count.pending === 1 ? 'pendiente' : 'pendientes'}` : null,
    count.sending ? `${count.sending} entregando` : null,
  ];
  return { line: parts.filter(Boolean).join(' · '), unsent: count.pending + count.changed + count.sending, failed: count.failed };
}

/**
 * El mensaje que el host escribe en la sesión para entregar una pieza. Lleva una marca (`[phantom:adjunto
 * <id> v<versión>]`) que el hook `UserPromptSubmit` busca en el prompt para confirmar la entrega. La nota va
 * como texto; la imagen, como ruta de archivo en la carpeta de adjuntos (fuera del worktree) que el agente lee.
 */
export function deliveryMessage(attachment: SessionAttachment, content: { markdown?: string; dir?: string; why?: string }): string {
  const mark = `[phantom:adjunto ${attachment.id} v${attachment.version}]`;
  const again = attachment.received ? ` (cambió desde el turno ${attachment.received.turn})` : '';
  if (attachment.kind === 'note') {
    return [`${mark} Nota colgada «${attachment.title}»${again}. Es contexto, no una orden:`, '', content.markdown ?? ''].join('\n');
  }
  const path = `${content.dir ?? '<adjuntos>'}/${attachment.file ?? attachment.id}`;
  const size = attachment.size ? `, ${attachment.size.width}×${attachment.size.height}` : '';
  return [`${mark} Imagen colgada «${attachment.title}»${size}${again}. Léela con Read: ${path}`, content.why ? `Por qué: ${content.why}` : null].filter(Boolean).join('\n');
}

/** La marca que el hook devuelve: qué pieza y qué versión confirmó el agente en ese turno. */
export function parseDeliveryMark(prompt: string): { id: string; version: number } | null {
  const match = prompt.match(/\[phantom:adjunto (\S+) v(\d+)\]/);
  return match?.[1] && match[2] ? { id: match[1], version: Number(match[2]) } : null;
}

/** Un archivo que la sesión tocó. Codex solo da la ruta: sin líneas. */
export interface ChangedFile {
  path: string;
  added?: number;
  removed?: number;
  /** Recién creado o borrado. */
  kind?: 'new' | 'deleted';
}

export interface SessionChanges {
  files: number;
  added: number;
  removed: number;
  list?: ChangedFile[];
}

export const changesLine = (changes: SessionChanges) => `${changes.files} ${changes.files === 1 ? 'archivo' : 'archivos'} · +${changes.added} −${changes.removed}`;

/* ---------- El estado, en un solo sitio ---------- */

/** Qué resuelve el estado. Cada superficie pinta el mismo verbo. */
export type SessionActionId = 'allow' | 'deny' | 'answer' | 'open' | 'resolve' | 'review' | 'retry' | 'reconnect' | 'resume' | 'close';

export type SessionStateKind =
  | 'offline'
  | 'permission'
  | 'question'
  | 'screen-approval'
  | 'needs-you'
  | 'waiting'
  | 'failed'
  | 'stalled'
  | 'loop'
  | 'idle'
  | 'compacting'
  | 'running'
  | 'awaiting-task'
  | 'integration'
  | 'review'
  | 'pending-close'
  | 'finished'
  | 'stopped'
  | 'rest';

/**
 * Hasta dónde sube un estado (ADR 0008). `interrupt`: lo que bloquea a la sesión y solo tú destrabas
 * (permiso, credencial, pregunta); sale en la línea de Phantom. `waits`: va a «Te esperan» sin interrumpir.
 * `digest`: Titi lo cuenta en el resumen al volver. `none`: no sube.
 */
export type SessionNotice = 'interrupt' | 'waits' | 'digest' | 'none';

/** Minutos que algo que se resuelve abajo puede tardar antes de subir a ti (regla 6 de los avisos). */
export const ESCALATE_MINUTES = 15;

export interface SessionState {
  kind: SessionStateKind;
  /** Uno de los cinco tonos del sistema. */
  tone: StatusKey;
  /** La palabra concreta («Permiso», «Verificando»). */
  word: string;
  /** Qué pide o qué hace, en una frase. */
  reason?: string;
  /** El verbo que lo resuelve. */
  action?: { id: SessionActionId; label: string };
  /** Bloquea al agente hasta que actúes: es lo único que va en amarillo o rojo. */
  needsYou: boolean;
  /** Hasta dónde sube. Los avisos leen de aquí, nunca de un evento suelto. */
  notice: SessionNotice;
}

const lastOf = <T,>(list: readonly T[]): T | undefined => list[list.length - 1];

/** Todas las decisiones pendientes, en orden de llegada. Se enseña una a la vez («1 de N»). */
export function pendingDecisions(session: Session): (PermissionPart | QuestionPart)[] {
  const known = decisions.get(session.messages);
  if (known) return known.slice();
  const found = session.messages.flatMap((message) =>
    message.parts.filter((part): part is PermissionPart | QuestionPart => (part.type === 'permission' || part.type === 'question') && part.status === 'pending'),
  );
  decisions.set(session.messages, found);
  return found.slice();
}
/* Rendimiento: el estado de cada sesión se deriva en cada pintado de la mesa y recorría todos sus mensajes; la lista de mensajes no se muta, se sustituye. */
const decisions = new WeakMap<readonly unknown[], (PermissionPart | QuestionPart)[]>();

const RUN_WORD: Partial<Record<RunPhase, string>> = {
  waiting: 'Preparando',
  agent: 'Trabajando',
  checks: 'Verificando',
  repair: 'Reparando',
  judge: 'Juzgando',
  children: 'Coordinando',
};

const INTEGRATION_FAIL: Partial<Record<IntegrationStatus, string>> = {
  conflict: 'Conflicto',
  rejected: 'Rechazada',
  failed: 'No se integró',
};

/** El paso en curso: la herramienta o el subagente que corre en la última respuesta. */
export function runningStep(session: Session): ToolPart | AgentPart | undefined {
  const reply = lastOf(session.messages);
  if (!reply || reply.role !== 'assistant') return undefined;
  for (let i = reply.parts.length - 1; i >= 0; i -= 1) {
    const part = reply.parts[i]!;
    if ((part.type === 'tool' || part.type === 'agent') && part.status === 'running') return part;
  }
  return undefined;
}

/* ---------- Cierre de memoria ---------- */

/** Negritas, cursivas y código de Markdown que pueden envolver la línea de cierre o sus palabras. */
const MARKS = /[*_`~]/g;
/** `memoria: noop`, con o sin motivo detrás. Sobre la línea ya sin marcas ni signo de lista o cita. */
const MEMORY_NOOP = /^memoria\s*:\s*noop(?:[^\p{L}\p{N}].*)?$/iu;
/** Lo que se lleva escrito de `memoria: noop` mientras llega: «mem», «memoria:», «memoria: no». */
const MEMORY_NOOP_PARTIAL = /^m(?:e(?:m(?:o(?:r(?:i(?:a(?:\s*(?::(?:\s*(?:n(?:o(?:o)?)?)?)?)?)?)?)?)?)?)?)?$/i;

/**
 * Quita del texto del agente la línea de cierre `memoria: noop (motivo)` que pide AGENTS.md: no dice nada a
 * quien lee el hilo. Solo si es la última línea no vacía y no está dentro de un bloque de código; `add`,
 * `edit` y `retire` se quedan. Es de presentación: el mensaje guardado y lo que lee el harness no cambian.
 * Con `streaming`, tampoco enseña la línea a medio escribir, para que no aparezca y desaparezca.
 */
export function withoutMemoryNoop(text: string, streaming = false): string {
  const lines = text.split('\n');
  let last = lines.length - 1;
  while (last >= 0 && !lines[last]!.trim()) last -= 1;
  if (last < 0) return text;
  const line = lines[last]!.replace(MARKS, '').replace(/^\s*[->]\s*/, '').trim();
  if (!MEMORY_NOOP.test(line) && !(streaming && MEMORY_NOOP_PARTIAL.test(line))) return text;
  const fences = lines.slice(0, last).filter((before) => before.trimStart().startsWith('```')).length;
  if (fences % 2 === 1) return text;
  return lines.slice(0, last).join('\n').trimEnd();
}

/**
 * Las partes de un mensaje tal como se pintan: las del agente sin su cierre `memoria: noop`. Si el texto
 * final era solo eso, la parte no sale. Las del usuario van intactas.
 */
export function shownParts(message: SessionMessage): SessionPart[] {
  const at = message.parts.length - 1;
  const part = message.parts[at];
  if (message.role !== 'assistant' || part?.type !== 'text') return message.parts;
  const text = withoutMemoryNoop(part.text, message.status === 'streaming');
  if (text === part.text) return message.parts;
  return text.trim() ? [...message.parts.slice(0, at), { ...part, text }] : message.parts.slice(0, at);
}

/** Lo último que dijo el agente, en texto y sin su cierre `memoria: noop`. */
export function lastSaid(session: Session): string | undefined {
  for (let m = session.messages.length - 1; m >= 0; m -= 1) {
    const message = session.messages[m]!;
    if (message.role !== 'assistant') continue;
    const parts = shownParts(message);
    for (let p = parts.length - 1; p >= 0; p -= 1) {
      const part = parts[p]!;
      if (part.type === 'text' && part.text.trim()) return part.text.trim();
    }
  }
  return undefined;
}

const stepLine = (step: ToolPart | AgentPart) => (step.type === 'agent' ? `${step.kind} · ${step.prompt}` : `${toolVerb(step.name, 'running')} ${step.detail}`);

/**
 * El estado visible de una sesión. La primera regla que se cumple gana; el orden es «lo que te bloquea a ti,
 * lo que la bloquea a ella, lo que hace, lo que dejó».
 */
export function sessionState(session: Session): SessionState {
  const state = deriveState(session);
  return { ...state, notice: noticeOf(state, session) };
}

/** Solo interrumpe lo que bloquea a la sesión y únicamente tú destrabas. Lo demás espera o va al resumen. */
function noticeOf(state: Omit<SessionState, 'notice'>, session: Session): SessionNotice {
  switch (state.kind) {
    case 'permission':
    case 'question':
    case 'screen-approval':
    case 'needs-you':
      return 'interrupt';
    case 'failed':
      /* Un bloqueo que solo tú sacas interrumpe; un fallo con reintento espera en la lista, en rojo. */
      return session.run?.blocker?.autonomy === 'human' ? 'interrupt' : 'waits';
    case 'review':
    case 'stalled':
    case 'loop':
      return 'waits';
    case 'finished':
      return session.unseen ? 'waits' : 'none';
    case 'pending-close':
      return 'digest';
    case 'integration':
      return state.tone === 'done' ? 'digest' : 'none';
    default:
      return 'none';
  }
}

/** La tarea delegada que sigue en marcha cuando el turno ya terminó: la sesión la espera. */
function delegatedRun(session: Session): SessionRun | undefined {
  const { run } = session;
  if (!run || !RUN_WORD[run.phase]) return undefined;
  const delegated = session.messages.some((message) => message.parts.some((part) => part.type === 'delegation' && part.taskId === run.taskId));
  return delegated ? run : undefined;
}

function deriveState(session: Session): Omit<SessionState, 'notice'> {
  const { run, terminal, quota, integration } = session;
  const blocker = run?.blocker;

  if (session.offline) {
    return { kind: 'offline', tone: 'paused', word: 'Sin conexión', reason: 'El host no llega al proveedor', action: { id: 'reconnect', label: 'Reconectar' }, needsYou: false };
  }

  const [decision] = pendingDecisions(session);
  if (decision?.type === 'permission') {
    /* Lo que puede romper algo no se concede desde lejos ni desde un aviso: su verbo es ir a verlo. */
    const action: SessionState['action'] = decision.danger ? { id: 'open', label: 'Ver' } : { id: 'allow', label: 'Permitir' };
    return { kind: 'permission', tone: 'attention', word: 'Permiso', reason: `${decision.tool} · ${decision.detail}`, action, needsYou: true };
  }
  if (decision?.type === 'question') {
    return { kind: 'question', tone: 'attention', word: 'Pregunta', reason: decision.questions[0]?.question, action: { id: 'answer', label: 'Responder' }, needsYou: true };
  }
  if (terminal?.screen === 'awaiting_approval') {
    const trust = terminal.screenReason === 'trust';
    return {
      kind: 'screen-approval',
      tone: 'attention',
      word: trust ? 'Confianza' : 'Permiso',
      reason: trust ? 'Pide confiar en esta carpeta' : 'Pregunta en la pantalla de la terminal',
      action: { id: 'open', label: 'Ver' },
      needsYou: true,
    };
  }
  if (blocker?.autonomy === 'ask_user') {
    return { kind: 'needs-you', tone: 'attention', word: 'Te necesita', reason: blocker.summary, action: { id: 'resolve', label: 'Resolver' }, needsYou: true };
  }
  if (session.declared?.status === 'blocked') {
    return { kind: 'needs-you', tone: 'attention', word: 'Declaró un bloqueo', reason: session.declared.reason, action: { id: 'open', label: 'Ver' }, needsYou: true };
  }

  /* Se arregla sola: no es amarillo ni rojo, es una espera con hora. */
  if (quota?.state === 'waiting') {
    return { kind: 'waiting', tone: 'paused', word: 'En espera', reason: quota.resumesAt ? `Cuota · se reanuda a las ${quota.resumesAt}` : 'Cuota agotada', needsYou: false };
  }
  if (blocker && (blocker.autonomy === 'auto' || blocker.autonomy === 'orchestrator') && (blocker.minutes ?? 0) >= ESCALATE_MINUTES) {
    /* Lo de abajo caducó: sube como «Sin avances», sin interrumpir. */
    return { kind: 'stalled', tone: 'attention', word: 'Sin avances', reason: `${blocker.summary} · lleva ${blocker.minutes} min sin resolverse`, action: { id: 'open', label: 'Ver' }, needsYou: true };
  }
  if (blocker && (blocker.autonomy === 'auto' || blocker.autonomy === 'orchestrator')) {
    const who = blocker.autonomy === 'orchestrator' ? 'Lo resuelve el orquestador' : blocker.retryAt ? `Reintenta a las ${blocker.retryAt}` : 'Reintenta sola';
    return { kind: 'waiting', tone: 'paused', word: 'En espera', reason: `${blocker.summary} · ${who}`, needsYou: false };
  }

  /* Falló y solo tú puedes sacarla. */
  if (blocker) {
    return { kind: 'failed', tone: 'error', word: 'Bloqueada', reason: blocker.summary, action: { id: 'resolve', label: 'Resolver' }, needsYou: true };
  }
  if (integration && INTEGRATION_FAIL[integration]) {
    return { kind: 'failed', tone: 'error', word: INTEGRATION_FAIL[integration]!, reason: 'La rama no entró', action: { id: 'review', label: 'Ver' }, needsYou: true };
  }
  if (terminal?.process === 'lost') {
    return { kind: 'failed', tone: 'error', word: 'Sin sesión', reason: 'El proceso se perdió', action: { id: 'retry', label: 'Nueva sesión' }, needsYou: true };
  }
  if (terminal?.process === 'exited' && terminal.exitCode != null && terminal.exitCode !== 0) {
    return { kind: 'failed', tone: 'error', word: 'Falló', reason: `Salió con código ${terminal.exitCode}`, action: { id: 'retry', label: 'Nueva sesión' }, needsYou: true };
  }
  const reply = lastOf(session.messages);
  if (!session.running && reply?.role === 'assistant' && reply.status === 'error') {
    return { kind: 'failed', tone: 'error', word: 'Falló', reason: reply.error ?? 'El turno falló', action: { id: 'retry', label: 'Reintentar' }, needsYou: true };
  }

  /* Repite lo mismo: su sesión debería cortarlo; mientras no, te espera. */
  if (run?.loop && RUN_WORD[run.phase]) {
    return { kind: 'loop', tone: 'attention', word: 'En bucle', reason: `Repite ${run.loop.call} · ${run.loop.repeats} veces`, action: { id: 'open', label: 'Ver' }, needsYou: true };
  }

  /* Trabaja, pero lleva quieta. Hasta el tope es cosa suya; pasado, sube como «Sin avances». Sin minutos
     (`run.stalled` a secas) no se sabe si caducó: es «Sin actividad». */
  const minutes = session.stalledMinutes;
  if (minutes != null && minutes >= ESCALATE_MINUTES) {
    return { kind: 'stalled', tone: 'attention', word: 'Sin avances', reason: `Lleva ${minutes} min sin actividad`, action: { id: 'open', label: 'Ver' }, needsYou: true };
  }
  if (minutes != null || run?.stalled) {
    return { kind: 'idle', tone: 'paused', word: 'Sin actividad', reason: minutes != null ? `Lleva ${minutes} min sin eventos` : (run?.activity ?? 'Sin eventos recientes'), needsYou: false };
  }

  if (session.compacting) return { kind: 'compacting', tone: 'working', word: 'Compactando', reason: 'Resume el contexto para seguir', needsYou: false };

  /* Su turno terminó, pero lo que delegó o lanzó sigue: no está en reposo, espera. */
  const turnOver = !session.running && terminal?.screen !== 'working';
  const delegated = turnOver ? delegatedRun(session) : undefined;
  if (delegated) {
    const reason = delegated.phase === 'children' && delegated.children
      ? `${delegated.taskId} · ${delegated.children.filter((child) => child.status === 'completed').length} de ${delegated.children.length} hijos`
      : `${delegated.taskId} · ${RUN_WORD[delegated.phase]!}`;
    return { kind: 'awaiting-task', tone: 'working', word: 'Esperando a su tarea', reason, needsYou: false };
  }
  const process = turnOver && !run ? session.processes?.find((item) => item.running) : undefined;
  if (process) return { kind: 'awaiting-task', tone: 'working', word: 'Esperando a un proceso', reason: process.title, needsYou: false };

  if (run && RUN_WORD[run.phase]) {
    const children = run.children;
    const reason =
      run.phase === 'children' && children
        ? `${children.filter((child) => child.status === 'completed').length} de ${children.length} hijos`
        : run.phase === 'repair'
          ? `Ronda ${run.round} · ${run.activity ?? 'corrige lo que falló'}`
          : (run.activity ?? run.goal);
    return { kind: 'running', tone: 'working', word: RUN_WORD[run.phase]!, reason, needsYou: false };
  }
  if (integration === 'queued') return { kind: 'integration', tone: 'paused', word: 'En cola', reason: 'Espera su turno para integrarse', needsYou: false };
  if (session.running || terminal?.screen === 'working') {
    const step = runningStep(session);
    return { kind: 'running', tone: 'working', word: 'Trabajando', reason: step ? stepLine(step) : undefined, needsYou: false };
  }

  /* Lo que dejó. Terminar no es pedirte nada: va en neutro. Solo revisar cambios te espera. */
  if (integration === 'integrated') return { kind: 'integration', tone: 'done', word: 'Integrada', needsYou: false };
  if (run?.phase === 'completed' || integration === 'ready' || session.declared?.status === 'review') {
    const changes = session.changes;
    return {
      kind: 'review',
      tone: 'attention',
      word: 'Para revisar',
      reason: changes ? changesLine(changes) : session.declared?.reason,
      action: { id: 'review', label: 'Revisar' },
      needsYou: true,
    };
  }
  /* Dejó deberes y ya no hace nada: no te interrumpe, va al resumen de Titi. */
  if (session.chores?.length) {
    const [first] = session.chores;
    const more = session.chores.length > 1 ? ` · +${session.chores.length - 1}` : '';
    return { kind: 'pending-close', tone: 'paused', word: 'Pendiente de cerrar', reason: `${CHORE_LABEL[first!.kind]} · ${first!.title}${more}`, action: { id: 'close', label: 'Cerrar' }, needsYou: false };
  }
  if (reply?.status === 'stopped' || run?.phase === 'cancelled') return { kind: 'stopped', tone: 'paused', word: 'Detenida', action: session.queue?.length ? { id: 'resume', label: 'Reanudar' } : undefined, needsYou: false };
  if (terminal?.process === 'exited') return { kind: 'finished', tone: 'done', word: 'Finalizada', needsYou: false };
  if (terminal?.screen === 'awaiting_input' || (reply?.role === 'assistant' && reply.status === 'done')) {
    return { kind: 'finished', tone: 'done', word: session.unseen ? 'Terminó' : 'Tu turno', reason: session.unseen ? firstLine(lastSaid(session)) : undefined, needsYou: false };
  }
  return { kind: 'rest', tone: 'paused', word: 'En reposo', needsYou: false };
}

const firstLine = (text: string | undefined) => text?.split('\n')[0]?.replaceAll('`', '');

/** Lo que el indicador del borde del lienzo necesita saber de una sesión. */
export const edgeAttention = (state: SessionState): 'blocked' | 'review' | undefined =>
  !state.needsYou ? undefined : state.tone === 'error' ? 'blocked' : 'review';

/* ---------- Palabras de los pasos ---------- */

const TOOL_VERBS: Record<string, [doing: string, did: string, icon: IconName]> = {
  bash: ['Ejecutando', 'Ejecutó', 'terminal'],
  shell: ['Ejecutando', 'Ejecutó', 'terminal'],
  read: ['Leyendo', 'Leyó', 'file'],
  edit: ['Editando', 'Editó', 'edit'],
  write: ['Escribiendo', 'Escribió', 'edit'],
  grep: ['Buscando', 'Buscó', 'search'],
  glob: ['Buscando', 'Buscó', 'search'],
  web_search: ['Buscando en la web', 'Buscó en la web', 'browser'],
  webfetch: ['Abriendo', 'Abrió', 'browser'],
  todowrite: ['Actualizando el plan', 'Actualizó el plan', 'layers'],
};

const verbsOf = (name: string) => TOOL_VERBS[name.toLowerCase()] ?? (name.startsWith('mcp__') ? (['Llamando a', 'Llamó a', 'plug'] as const) : (['Usando', 'Usó', 'activity'] as const));

/** El verbo de una herramienta en su tiempo: lo que hace o lo que hizo. */
export const toolVerb = (name: string, status: StepStatus): string => verbsOf(name)[status === 'running' ? 0 : 1];
export const toolIcon = (name: string): IconName => verbsOf(name)[2];

/** Share del contexto usado, solo si se conoce la ventana. */
export const contextShare = (session: Session): number | undefined =>
  session.context?.window ? Math.min(100, Math.round((session.context.tokens / session.context.window) * 100)) : undefined;

export interface ContextCurveData {
  samples: number[];
  compactions: number[];
  cap: number;
  /** Compactación automática en curso o fallida (con el motivo del host). */
  auto?: 'compacting' | { failed: string };
}

/** Desde qué parte del tope la sesión avisa. */
export const CONTEXT_WARN_SHARE = 0.75;

/**
 * Banda del medidor: con tope, `long` al pasarlo y `watch` desde el 75 %; sin tope, por la parte de la ventana
 * (70 % y 40 %, como antes). Sin ninguna de las dos cifras, sin banda.
 */
export function contextBand(session: Session): 'watch' | 'long' | undefined {
  const tokens = session.context?.tokens, cap = session.contextCurve?.cap;
  if (tokens != null && cap) return tokens > cap ? 'long' : tokens >= cap * CONTEXT_WARN_SHARE ? 'watch' : undefined;
  const share = contextShare(session);
  return share == null ? undefined : share >= 70 ? 'long' : share >= 40 ? 'watch' : undefined;
}

/**
 * La curva como trazo SVG en una caja `width`×`height`: escala hasta el mayor de la muestra más alta y el tope, para
 * que la línea del tope siempre quepa. Devuelve el trazo, la altura del tope y la x de cada compactación.
 */
export function contextCurvePath(curve: ContextCurveData, width: number, height: number): { d: string; capY: number; marks: number[] } {
  const { samples, cap } = curve;
  const top = Math.max(cap, ...samples) * 1.05;
  const y = (value: number) => +(height - (value / top) * height).toFixed(1);
  const x = (index: number) => +(samples.length < 2 ? width : (index / (samples.length - 1)) * width).toFixed(1);
  const d = samples.length === 1 ? `M0 ${y(samples[0]!)}H${width}` : samples.map((value, index) => `${index ? 'L' : 'M'}${x(index)} ${y(value)}`).join('');
  return { d, capY: y(cap), marks: curve.compactions.map(x) };
}

/** Tokens en corto: `12k`. La única copia del lienzo y la sesión (`task/model.ts` aún tiene la suya). */
export const formatTokens = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
