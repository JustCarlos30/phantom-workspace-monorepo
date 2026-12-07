/**
 * Ficha de una tarea o card: lo que hoy solo sale en JSON (`phantom show ID`) leído por una persona. Estado: alpha.
 *
 * La forma de entrada es la REAL, recortada: `TaskRecord` es la salida de `phantom show ID` (sin `base`,
 * procesos, rutas ni salidas de los checks) más `baseline-checks.json` del run y, en una card, la ficha de
 * cada hijo con `phantom show` de su `taskId`. Todo lo demás se deriva aquí, sin estado ni React, para que la
 * hoja de la mesa y el `.html` exportado digan lo mismo.
 *
 * Ojo al conectar: es la salida de la CLI (`bin/phantom.mjs`, `show`: el documento de la tarea más el run
 * completo). La operación `show` del MCP (`toolkit-mcp.mjs`, herramienta `tasks`) es una proyección más corta:
 * su `run` no trae `evidence`, `judge`, `timings`, `tokensSpent` ni `childTokens`, y la tarea no trae
 * `cause`, `next` ni `waiting`. Con solo el MCP, la ficha se queda sin checks, juez ni presupuesto.
 */
import type { StatusKey } from '../../components/Status/Status';

/* ---------- Vocabulario del harness ---------- */
/*
 * Espejo de `packages/harness`, que es la fuente de verdad: si allí cambia un valor, cambia aquí. Lo demás de
 * la UI (canvas, sesión, revisión) importa estos tipos en vez de declarar los suyos.
 */

/** `task.status` (`store.mjs`). `verifying` es la fase de verificación de un intento (`store.phase`). */
export type TaskStatus =
  | 'ready'
  | 'running'
  | 'verifying'
  | 'recovering'
  | 'blocked'
  | 'completed'
  | 'cancelled'
  | 'expired'
  | 'superseded';

/** Orden de ciclo de vida: lo que espera, lo que corre, lo parado y lo cerrado. */
export const TASK_STATUSES: readonly TaskStatus[] = [
  'ready',
  'running',
  'verifying',
  'recovering',
  'blocked',
  'completed',
  'cancelled',
  'expired',
  'superseded',
];

/** Cerrada sin completar: no vuelve a correr (`retention.mjs`, `TERMINAL_TASK` menos `completed`). */
export const isDiscarded = (status: TaskStatus) => status === 'cancelled' || status === 'expired' || status === 'superseded';

/** Un intento vivo: corre, verifica o se está recuperando (`process-sweep.mjs`). */
export const isLive = (status: TaskStatus) => status === 'running' || status === 'verifying' || status === 'recovering';

/**
 * `run.status` (`store.mjs`). Un intento que acaba con la tarea `blocked` queda `failed`; uno que la
 * recuperación cierra sin evidencia queda `interrupted`. `failed` es de los intentos, nunca de la tarea.
 */
export type RunStatus = 'running' | 'recovering' | 'completed' | 'failed' | 'cancelled' | 'interrupted';

/** `contract.lane` (`contract.mjs`). */
export type TaskLane = 'live' | 'direct' | 'coordinated' | 'inspect';

/** `task.cause`: `classifyBlock` de `board.mjs`. Solo existe mientras la tarea está `blocked`. */
export type BlockCause = 'judge' | 'provider' | 'budget' | 'harness' | 'contract' | 'work' | 'interrupted' | 'unknown';

export const BLOCK_CAUSES: readonly BlockCause[] = ['judge', 'provider', 'budget', 'harness', 'contract', 'work', 'interrupted', 'unknown'];

/** `task.waiting`: aviso de límite del proveedor leído del motivo (`waiting.mjs`, `parseLimitWait`). */
export interface TaskWaiting {
  kind: '5-hour' | 'weekly' | 'session' | 'other';
  /** El texto literal del aviso («resets 3pm (Europe/Madrid)»). */
  resetsText: string | null;
  /** ISO 8601; null si no se pudo leer la hora. */
  resetsAt: string | null;
  since: string;
}

/** Veredicto del judge por ítem (`judge.mjs`, `parseVerdict`). */
export type JudgeVerdictStatus = 'met' | 'unmet' | 'unverifiable';

/**
 * `run.result.childStates[].status` (`coordination.mjs`): el estado del hijo o, si no llegó a cerrarse, por qué.
 * `failed` y `skipped` son del plan de la card, no estados de tarea.
 */
export type ChildState = TaskStatus | 'pending' | 'failed' | 'skipped';

/** `payload.closure.acceptance` de los eventos de cierre (`task-events.mjs`). */
export type TaskAcceptance = 'accepted' | 'rejected' | 'not_applicable';

/**
 * `payload.closure.integration`: el harness no registra integración y nunca la infiere, así que hoy es siempre
 * `not_recorded` (`EVENTS.md`). «Pendiente de integrar» no es un estado de tarea.
 */
export type TaskIntegration = 'not_recorded';

/* ---------- Forma real (phantom show) ---------- */

export interface ContractCheck {
  name: string;
  kind: string;
  argv: string[];
  timeoutMs: number;
  minPassedTests?: number;
  /** Tests que la tarea escribe: en la base no existen, y no es un fallo. */
  minNewPassedTests?: number;
}

export interface TaskBudget {
  timeoutMs: number;
  maxTurns: number;
  maxTools: number;
  maxRepairs: number;
  maxTokens: number;
}

export interface ChildContract {
  key: string;
  goal: string;
  scope: string[];
  checks: ContractCheck[];
  dependencies: string[];
  model: string;
  budget: TaskBudget;
}

export interface TaskContract {
  goal: string;
  lane: TaskLane;
  scope: string[];
  checks: ContractCheck[];
  dependencies: string[];
  model: string;
  budget: TaskBudget;
  classification?: { mode: string; risk: string; reasons: string[]; docs?: string[] };
  judge?: { requirements?: string[]; model?: string; budget?: Partial<TaskBudget> };
  coordination?: { maxConcurrency: number; children: ChildContract[] };
}

export interface TestCounts {
  tests: number;
  passed: number;
  failed: number;
  cancelled: number;
  skipped: number;
  todo: number;
}

/** Un check ejecutado: en la base (`baseline-checks.json`) o en una verificación (`run.evidence`). */
export interface CheckResult {
  name: string;
  passed: boolean;
  exitCode: number | null;
  /** `timeout`, `missing_test_report`… */
  error: string | null;
  durationMs: number;
  tests: {
    counts?: TestCounts;
    minPassedTests?: number;
    baselinePassedTests?: number;
    minNewPassedTests?: number;
  } | null;
}

export interface RunPhase {
  name: string;
  /** Milisegundos desde `run.startedAt`. */
  startMs: number;
  endMs?: number;
  durationMs?: number;
  status: string;
}

export interface JudgeVerdict {
  id: string;
  status: JudgeVerdictStatus;
  evidence: string;
}

export interface TaskRun {
  id: string;
  status: RunStatus;
  startedAt: string;
  endedAt?: string;
  turns: number;
  tools: number;
  /** Tarea directa: tokens de este intento. */
  tokensSpent?: number;
  /** Card: tokens de cada hijo, por run. */
  childTokens?: Record<string, number>;
  timings?: { mode?: string; phases: RunPhase[]; totalMs: number };
  /** Una entrada por verificación: en orden, la última manda. */
  evidence: { stage?: string; passed: boolean; checks: CheckResult[] }[];
  reason?: string;
  /** `run.judge` (`coordination.mjs`, `live.mjs`): `passed` es que todos los veredictos son `met`. */
  judge?: {
    passed: boolean;
    model: string;
    /** Lo que se juzgó (de `judge.json`): el objetivo, cada hijo y cada requisito. */
    items: { id: string; text: string }[];
    verdicts: JudgeVerdict[];
    summary?: string;
  };
  result?: {
    changed?: string[];
    summary?: string;
    childStates?: { key: string; taskId: string | null; status: ChildState; reason: string | null; runId: string | null }[];
    children?: { key: string; taskId: string; runId: string }[];
  };
}

export interface TaskRecord {
  id: string;
  kind: 'task' | 'card';
  status: TaskStatus;
  /** Solo en los hijos de una card. */
  childKey?: string;
  parentTaskId?: string;
  /** Id del último intento (`run_<uuid>`); null si nunca corrió. */
  latestRun?: string | null;
  contract: TaskContract;
  contractRevision: number;
  createdAt: string;
  updatedAt: string;
  admissionWarnings?: string[];
  budgetHistory?: { at: string; changes: { field: string; from: number; to: number }[]; reason: string }[];
  reason?: string;
  /** Por qué se paró (`classifyBlock`). Solo mientras está `blocked`. */
  cause?: BlockCause;
  /** Cómo destrabarla (`nextStep`): texto con comandos entre comillas invertidas. */
  next?: string;
  /** Bloqueada por un límite del proveedor: cuándo se libera. */
  waiting?: TaskWaiting;
  /** La tarea `blocked` o `cancelled` que esta sustituye al completarse (`--supersedes`). */
  supersedes?: string;
  /** La que la sustituyó, si está `superseded`. */
  supersededBy?: string;
  /** `baseline-checks.json`: los checks sobre la base, antes de tocar nada. */
  baseline?: CheckResult[];
  run: TaskRun | null;
  /** Card: la ficha de cada hijo. */
  children?: TaskRecord[];
}

/* ---------- Palabras ---------- */

export const STATUS_WORD: Record<TaskStatus, string> = {
  ready: 'Lista',
  running: 'Trabajando',
  verifying: 'Verificando',
  recovering: 'Recuperando',
  blocked: 'Bloqueada',
  completed: 'Completada',
  cancelled: 'Cancelada',
  expired: 'Caducada',
  superseded: 'Sustituida',
};

/** El color solo si te toca: rojo lo que se paró, amarillo lo que espera; lo cerrado va en neutro. */
export const STATUS_TONE: Record<TaskStatus, StatusKey> = {
  ready: 'attention',
  running: 'working',
  verifying: 'working',
  recovering: 'working',
  blocked: 'error',
  completed: 'done',
  cancelled: 'paused',
  expired: 'paused',
  superseded: 'paused',
};

export const RUN_STATUS_WORD: Record<RunStatus, string> = {
  running: 'En curso',
  recovering: 'Recuperando',
  completed: 'Completado',
  failed: 'Falló',
  cancelled: 'Cancelado',
  interrupted: 'Interrumpido',
};

export const LANE_WORD: Record<TaskLane, string> = {
  live: 'Live',
  direct: 'Directa',
  coordinated: 'Card',
  inspect: 'Solo lectura',
};

export const LANE_HINT: Record<TaskLane, string> = {
  live: 'sin ejecutor; la sesión edita y registra',
  direct: 'un ejecutor con contrato',
  coordinated: 'hijos en paralelo, integración y juez',
  inspect: 'solo lectura',
};

/** Una frase por causa de `classifyBlock`; el paso siguiente lo trae `next`. */
export const CAUSE_WORD: Record<BlockCause, string> = {
  judge: 'El juez no dio por cumplido el artefacto',
  provider: 'Límite o fallo del proveedor',
  budget: 'Se acabó el presupuesto',
  harness: 'Fallo interno del harness',
  contract: 'El contrato no se admitió',
  work: 'El trabajo no pasó la verificación',
  interrupted: 'La ejecución se interrumpió',
  unknown: 'Causa desconocida',
};

/** Nombre corto de la causa, para chips y etiquetas. */
export const CAUSE_LABEL: Record<BlockCause, string> = {
  judge: 'Juez',
  provider: 'Proveedor',
  budget: 'Presupuesto',
  harness: 'Harness',
  contract: 'Contrato',
  work: 'Verificación',
  interrupted: 'Interrumpida',
  unknown: 'Bloqueo',
};

export const causeWord = (cause?: BlockCause) => (cause ? CAUSE_WORD[cause] : undefined);

const PHASE_WORD: Record<string, string> = {
  reuse_validation: 'Reutilización',
  integration_workspace: 'Workspace de integración',
  preflight: 'Checks en la base',
  children: 'Hijos',
  integration: 'Integración',
  integration_verification: 'Verificación conjunta',
  judge: 'Juez',
  publication: 'Publicación',
  preparation: 'Preparación',
  engine_startup: 'Arranque del motor',
  session_attach: 'Sesión',
  engine_shutdown: 'Cierre del motor',
};

/** `agent_round_1` → «Ronda 2»; `verification_0` → «Verificación 1». */
export function phaseWord(name: string): string {
  const round = /^agent_round_(\d+)$/.exec(name);
  if (round) return `Ronda ${Number(round[1]) + 1}`;
  const check = /^verification_(\d+)$/.exec(name);
  if (check) return `Verificación ${Number(check[1]) + 1}`;
  return PHASE_WORD[name] ?? name.replaceAll('_', ' ');
}

/* ---------- Formatos ---------- */

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace('.', ',')} M`;
  if (n >= 1000) return `${Math.round(n / 1000)} k`;
  return String(n);
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  if (m < 60) return rest ? `${m} min ${rest} s` : `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/** Hora local `HH:MM`. */
export const clock = (date: Date | string) =>
  new Date(date).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', hour12: false });

export const shortId = (id: string) => id.replace(/^(task|run)_/, '').slice(0, 8);

/* ---------- Cabecera ---------- */

const PAREN = /\s*\(([^()]*)\)/g;
const firstSentence = (text: string) => /^(.+?[.:])(\s|$)/s.exec(text)?.[1]?.replace(/[.:]$/, '') ?? text;

/** El título: la primera frase del objetivo sin paréntesis, con tope. */
export function taskTitle(task: TaskRecord, max = 90): string {
  const plain = firstSentence(task.contract.goal.trim().replace(PAREN, '')).trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

/** El porqué: de dónde vino (el paréntesis «encargo de…», «plan…») y lo que sigue a la primera frase. */
export function taskWhy(task: TaskRecord): string | undefined {
  const goal = task.contract.goal.trim();
  const origin = [...goal.matchAll(PAREN)].map((match) => match[1]!).find((text) => /^(encargo|plan|pedido|petición)/i.test(text));
  const plain = goal.replace(PAREN, '');
  const body = plain.slice(firstSentence(plain).length + 1).trim();
  const lead = origin ? `${origin[0]!.toUpperCase()}${origin.slice(1)}.` : '';
  return [lead, body].filter(Boolean).join(' ') || undefined;
}

export interface Meter {
  label: string;
  used: number;
  max: number;
  text: string;
  /** 0–1, cortado a 1. */
  ratio: number;
  over: boolean;
}

const meter = (label: string, used: number, max: number, format: (n: number) => string): Meter => ({
  label,
  used,
  max,
  text: `${format(used)} de ${format(max)}`,
  ratio: max > 0 ? Math.min(1, used / max) : 0,
  over: used > max,
});

/** Tokens del intento: los del ejecutor en una directa, la suma de los hijos en una card. */
export function tokensUsed(task: TaskRecord): number | undefined {
  const run = task.run;
  if (!run) return undefined;
  if (run.tokensSpent != null) return run.tokensSpent;
  if (run.childTokens) return Object.values(run.childTokens).reduce((sum, n) => sum + n, 0);
  return undefined;
}

export function runDurationMs(task: TaskRecord): number | undefined {
  const run = task.run;
  if (!run) return undefined;
  if (run.endedAt) return new Date(run.endedAt).getTime() - new Date(run.startedAt).getTime();
  return run.timings?.totalMs;
}

/** Presupuesto usado frente al tope: tokens, tiempo, turnos y herramientas. */
export function budgetMeters(task: TaskRecord): Meter[] {
  const budget = task.contract.budget;
  const meters: Meter[] = [];
  const tokens = tokensUsed(task);
  if (tokens != null) meters.push(meter('Tokens', tokens, budget.maxTokens, formatTokens));
  const time = runDurationMs(task);
  if (time != null) meters.push(meter('Tiempo', time, budget.timeoutMs, formatDuration));
  if (task.run) {
    meters.push(meter('Turnos', task.run.turns, budget.maxTurns, String));
    meters.push(meter('Herramientas', task.run.tools, budget.maxTools, String));
  }
  return meters;
}

/** `claude-code/sonnet` → «Sonnet · Claude Code». */
export function modelWord(model: string): string {
  const [engine, name] = model.includes('/') ? model.split('/', 2) : ['', model];
  const pretty = (s: string) => s.replace(/(^|-)(\w)/g, (_m, sep: string, c: string) => `${sep ? ' ' : ''}${c.toUpperCase()}`);
  return engine ? `${pretty(name!)} · ${pretty(engine)}` : pretty(name!);
}

/* ---------- Checks ---------- */

export type BaseState = 'passed' | 'failed' | 'new' | 'unknown';

export interface CheckRow {
  name: string;
  command: string;
  state: 'passed' | 'failed' | 'pending';
  /** «25 de 25», «timeout a los 5 min»… */
  detail: string;
  durationMs?: number;
  timeoutMs: number;
  /** Cómo estaba en la base: si ya fallaba, el fallo no es de la tarea. */
  base: BaseState;
  baseDetail?: string;
  /** Falló en una verificación anterior y pasó en otra ronda. */
  repairedIn?: number;
}

function resultDetail(result: CheckResult, timeoutMs: number): string {
  if (result.error === 'timeout') return `sin terminar a los ${formatDuration(timeoutMs)}`;
  if (result.error === 'missing_test_report') return 'sin informe de tests';
  const counts = result.tests?.counts;
  if (counts) return counts.failed ? `${counts.failed} de ${counts.tests} fallan` : `${counts.passed} de ${counts.tests}`;
  if (result.error) return result.error;
  return result.passed ? 'sale con 0' : `sale con ${result.exitCode ?? '?'}`;
}

/** Cada check del contrato con su último resultado, su duración y cómo estaba en la base. */
export function checkRows(task: TaskRecord): CheckRow[] {
  const evidence = task.run?.evidence ?? [];
  return task.contract.checks.map((check) => {
    const rounds = evidence.map((entry) => entry.checks.find((item) => item.name === check.name));
    const lastIndex = rounds.findLastIndex((item) => item != null);
    const last = lastIndex >= 0 ? rounds[lastIndex] : undefined;
    const firstFail = rounds.findIndex((item) => item && !item.passed);
    const base = task.baseline?.find((item) => item.name === check.name);
    const isNew = check.minNewPassedTests != null;
    const baseState: BaseState = !base ? 'unknown' : base.passed ? 'passed' : isNew ? 'new' : 'failed';
    return {
      name: check.name,
      command: check.argv.join(' '),
      state: !last ? 'pending' : last.passed ? 'passed' : 'failed',
      detail: last ? resultDetail(last, check.timeoutMs) : 'sin correr',
      durationMs: last?.durationMs,
      timeoutMs: check.timeoutMs,
      base: baseState,
      baseDetail: base ? (baseState === 'new' ? 'test nuevo: aún no existía' : resultDetail(base, check.timeoutMs)) : undefined,
      repairedIn: last?.passed && firstFail >= 0 && firstFail < lastIndex ? lastIndex + 1 : undefined,
    };
  });
}

/* ---------- Fases ---------- */

export interface PhaseRow {
  name: string;
  title: string;
  at?: string;
  durationMs?: number;
  status: 'done' | 'running' | 'failed' | 'pending';
  /** La fase de los hijos de una card los lleva colgados. */
  children?: TaskRecord[];
}

/** Las fases del run con su hora; las técnicas de menos de un segundo no cuentan la historia y se omiten. */
export function phaseRows(task: TaskRecord, { all = false } = {}): PhaseRow[] {
  const run = task.run;
  if (!run?.timings) return [];
  const start = new Date(run.startedAt).getTime();
  return run.timings.phases
    .filter((phase) => all || (phase.durationMs ?? 0) >= 1000 || phase.name === 'children' || phase.name === 'judge')
    .map((phase) => ({
      name: phase.name,
      title: phaseWord(phase.name),
      at: clock(new Date(start + phase.startMs)),
      durationMs: phase.durationMs,
      status: phase.status === 'completed' ? 'done' : phase.status === 'failed' ? 'failed' : phase.endMs == null ? 'running' : 'done',
      children: phase.name === 'children' ? task.children : undefined,
    }));
}

/* ---------- Hijos ---------- */

export interface ChildSummary {
  key: string;
  status: TaskStatus;
  model: string;
  goal: string;
  dependencies: string[];
  scope: string[];
  startedAt?: string;
  durationMs?: number;
  tokens?: Meter;
  checks: { passed: number; total: number };
  rounds: number;
  changed: string[];
}

export function childSummary(child: TaskRecord): ChildSummary {
  const rows = checkRows(child);
  const tokens = tokensUsed(child);
  return {
    key: child.childKey ?? shortId(child.id),
    status: child.status,
    model: child.contract.model,
    goal: child.contract.goal,
    dependencies: child.contract.dependencies,
    scope: child.contract.scope,
    startedAt: child.run?.startedAt,
    durationMs: runDurationMs(child),
    tokens: tokens != null ? meter('Tokens', tokens, child.contract.budget.maxTokens, formatTokens) : undefined,
    checks: { passed: rows.filter((row) => row.state === 'passed').length, total: rows.length },
    rounds: Math.max(1, child.run?.evidence.length ?? 0),
    changed: child.run?.result?.changed ?? [],
  };
}

/* ---------- Juez ---------- */

export interface JudgeRow {
  id: string;
  /** «Objetivo», «Hijo hooks», «Requisito 2». */
  label: string;
  text?: string;
  status: JudgeVerdictStatus;
  evidence: string;
}

function judgeLabel(id: string): string {
  if (id === 'goal') return 'Objetivo';
  if (id.startsWith('child:')) return `Hijo ${id.slice(6)}`;
  const req = /^req:(\d+)$/.exec(id);
  if (req) return `Requisito ${req[1]}`;
  return id;
}

export function judgeRows(task: TaskRecord): JudgeRow[] {
  const judge = task.run?.judge;
  if (!judge) return [];
  return judge.verdicts.map((verdict) => ({
    id: verdict.id,
    label: judgeLabel(verdict.id),
    text: judge.items.find((item) => item.id === verdict.id)?.text,
    status: verdict.status,
    evidence: verdict.evidence,
  }));
}

/* ---------- Bloqueo ---------- */

export interface NextStep {
  text: string;
  /** El comando que lo hace, para copiar. */
  command?: string;
}

/**
 * El campo `next`, en pasos: «revisa los checks con `phantom show ID` y reintenta con `phantom run ID`, o
 * reemplaza con `…`» → tres pasos, cada uno con su comando.
 */
export function nextSteps(next?: string): NextStep[] {
  if (!next) return [];
  const [lead, body] = /^[^:`]+:\s/.test(next) ? [next.slice(0, next.indexOf(':')), next.slice(next.indexOf(':') + 1)] : ['', next];
  const steps: NextStep[] = [];
  const re = /([^`]*?)`([^`]+)`/g;
  let match: RegExpExecArray | null;
  let rest = body;
  while ((match = re.exec(body))) {
    const text = match[1]!.replace(/^[\s,.;]*(y|o)?\s*/i, '').replace(/\s*(con|usa)\s*$/i, '').trim();
    steps.push({ text: text ? `${text[0]!.toUpperCase()}${text.slice(1)}` : 'Ejecuta', command: match[2] });
    rest = body.slice(re.lastIndex);
  }
  const tail = rest.replace(/^[\s,.;]+/, '').replace(/\.$/, '').trim();
  if (tail) steps.push({ text: tail });
  if (!steps.length && lead) steps.push({ text: next });
  return steps;
}

export interface Blocker {
  reason: string;
  cause?: string;
  /** Lo primero del `next`: «La verificación falló». */
  lead?: string;
  steps: NextStep[];
  /** Los checks que la pararon; los que ya fallaban en la base, aparte. */
  failing: CheckRow[];
  failingBefore: CheckRow[];
}

export function blockerOf(task: TaskRecord): Blocker | undefined {
  if (task.status !== 'blocked') return undefined;
  const rows = checkRows(task).filter((row) => row.state === 'failed');
  const lead = task.next && /^[^:`]+:\s/.test(task.next) ? task.next.slice(0, task.next.indexOf(':')) : undefined;
  return {
    reason: task.reason ?? task.run?.reason ?? STATUS_WORD[task.status],
    cause: causeWord(task.cause),
    lead,
    steps: nextSteps(task.next),
    failing: rows.filter((row) => row.base !== 'failed'),
    failingBefore: rows.filter((row) => row.base === 'failed'),
  };
}

/* ---------- Cambios ---------- */

export interface ChangeGroup {
  /** El hijo que lo entregó; sin hijos, vacío. */
  key?: string;
  files: string[];
  /** Ya entraron en el conjunto (card completada) o siguen aisladas en su hijo. */
  isolated: boolean;
}

export function changeGroups(task: TaskRecord): ChangeGroup[] {
  const changed = task.run?.result?.changed;
  if (changed?.length) return [{ files: changed, isolated: false }];
  return (task.children ?? [])
    .map((child) => ({ key: child.childKey, files: child.run?.result?.changed ?? [], isolated: true }))
    .filter((group) => group.files.length);
}

export const changedCount = (task: TaskRecord) => changeGroups(task).reduce((sum, group) => sum + group.files.length, 0);

/** Archivos del alcance que nadie tocó (y tocados fuera del alcance, que no debería haber). */
export function scopeDiff(task: TaskRecord): { untouched: string[]; outside: string[] } {
  const touched = new Set(changeGroups(task).flatMap((group) => group.files));
  const scope = new Set(task.contract.scope);
  return {
    untouched: touched.size ? task.contract.scope.filter((file) => !touched.has(file)) : [],
    outside: [...touched].filter((file) => !scope.has(file)),
  };
}

/* ---------- Hallazgos para memoria ---------- */

export interface Finding {
  id: string;
  /** Regla: lo que la próxima tarea debe hacer distinto. Observación: un dato que conviene recordar. */
  kind: 'rule' | 'observation';
  text: string;
  /** De dónde sale, para comprobarlo. */
  source: string;
}

/**
 * Lo que esta tarea enseña y debería pasar a la memoria del proyecto (`memory_add`): no se escribe solo,
 * se propone. Sale de los datos, no de la opinión del agente.
 */
export function findingsOf(task: TaskRecord): Finding[] {
  const findings: Finding[] = [];
  const rows = checkRows(task);

  for (const row of rows.filter((item) => item.base === 'failed')) {
    findings.push({
      id: `base:${row.name}`,
      kind: 'rule',
      text: `«${row.name}» (${row.command}) ya fallaba en la base: ${row.baseDetail}. Un check que falla en la base no se admite; arréglalo o sácalo del contrato antes de lanzar.`,
      source: 'baseline-checks.json',
    });
  }

  const time = runDurationMs(task);
  const preflight = task.run?.timings?.phases.find((phase) => phase.name === 'preflight');
  if (preflight?.durationMs && time && rows.some((row) => row.base === 'failed') && task.children?.length) {
    findings.push({
      id: 'preflight-ran-anyway',
      kind: 'rule',
      text: `La base falló en «Checks en la base» y aun así corrieron ${task.children.length} hijos (${formatDuration(time - preflight.durationMs)} más) para bloquear al final. Si la base falla, se para ahí.`,
      source: 'timings.json',
    });
  }

  for (const child of task.children ?? []) {
    for (const row of checkRows(child).filter((item) => item.repairedIn)) {
      findings.push({
        id: `repair:${child.childKey}:${row.name}`,
        kind: 'observation',
        text: `El hijo ${child.childKey} necesitó otra ronda: «${row.name}» falló en la primera verificación y pasó en la ${row.repairedIn}.`,
        source: `run ${shortId(child.run?.id ?? '')}`,
      });
    }
  }
  for (const row of rows.filter((item) => item.repairedIn)) {
    findings.push({
      id: `repair:${row.name}`,
      kind: 'observation',
      text: `«${row.name}» falló en la primera verificación y pasó en la ${row.repairedIn}.`,
      source: 'run.evidence',
    });
  }

  /* Los avisos de admisión que el propio harness ya corrigió subiendo el tope se cuentan una vez, en el historial. */
  const raised = new Set((task.budgetHistory ?? []).flatMap((entry) => entry.changes.map((change) => change.field)));
  task.admissionWarnings?.forEach((warning, index) => {
    const code = /^([a-zA-Z_]+):\s*/.exec(warning);
    if (code && raised.has(code[1]!)) return;
    const text = code ? `${warning[code[0].length]!.toUpperCase()}${warning.slice(code[0].length + 1)}` : warning;
    findings.push({ id: `warning:${index}`, kind: 'observation', text, source: 'admissionWarnings' });
  });

  for (const entry of task.budgetHistory ?? []) {
    for (const change of entry.changes) {
      findings.push({
        id: `budget:${entry.at}:${change.field}`,
        kind: 'observation',
        text: `${change.field} pasó de ${change.from} a ${change.to}: ${entry.reason}.`,
        source: 'budgetHistory',
      });
    }
  }

  const tokens = budgetMeters(task).find((item) => item.label === 'Tokens');
  if (tokens && task.status === 'completed' && tokens.ratio < 0.2) {
    findings.push({
      id: 'tokens-low',
      kind: 'observation',
      text: `Usó ${tokens.text} tokens (${Math.round(tokens.ratio * 100)} %): para un encargo así, el tope puede bajar.`,
      source: 'usage',
    });
  }

  for (const row of judgeRows(task).filter((item) => item.status !== 'met')) {
    findings.push({ id: `judge:${row.id}`, kind: 'rule', text: `El juez no dio por cumplido «${row.label}»: ${row.evidence}`, source: 'judge.json' });
  }
  return findings;
}

/* ---------- Todo junto ---------- */

export interface TaskSheetModel {
  id: string;
  kind: TaskRecord['kind'];
  title: string;
  why?: string;
  goal: string;
  status: TaskStatus;
  word: string;
  tone: StatusKey;
  lane: TaskLane;
  model: string;
  createdAt: string;
  startedAt?: string;
  endedAt?: string;
  meters: Meter[];
  scope: string[];
  scopeDiff: ReturnType<typeof scopeDiff>;
  checks: CheckRow[];
  phases: PhaseRow[];
  children: ChildSummary[];
  judge?: { passed: boolean; model: string; summary?: string; rows: JudgeRow[]; requirements: string[] };
  blocker?: Blocker;
  changes: ChangeGroup[];
  summary?: string;
  findings: Finding[];
}

/** Lo que pinta la ficha: la misma salida para la hoja y para el `.html`. */
export function taskSheet(task: TaskRecord): TaskSheetModel {
  const judge = task.run?.judge;
  return {
    id: task.id,
    kind: task.kind,
    title: taskTitle(task),
    why: taskWhy(task),
    goal: task.contract.goal,
    status: task.status,
    word: STATUS_WORD[task.status],
    tone: STATUS_TONE[task.status],
    lane: task.contract.lane,
    model: task.contract.model,
    createdAt: task.createdAt,
    startedAt: task.run?.startedAt,
    endedAt: task.run?.endedAt,
    meters: budgetMeters(task),
    scope: task.contract.scope,
    scopeDiff: scopeDiff(task),
    checks: checkRows(task),
    phases: phaseRows(task),
    children: (task.children ?? []).map(childSummary),
    judge: judge
      ? { passed: judge.passed, model: judge.model, summary: judge.summary, rows: judgeRows(task), requirements: task.contract.judge?.requirements ?? [] }
      : undefined,
    blocker: blockerOf(task),
    changes: changeGroups(task),
    summary: task.run?.result?.summary,
    findings: findingsOf(task),
  };
}
