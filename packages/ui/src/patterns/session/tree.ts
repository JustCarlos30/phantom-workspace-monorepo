/**
 * El árbol de una sesión: lo que puso en marcha y de dónde le vino el encargo. Solo datos que el host y el
 * harness dan hoy (`docs/INVENTARIO.md` §1, §3, §7 y §11; ADR 0008). Lo pinta `SessionTree`.
 *
 * Solo la tarea y la card (`TaskLaunch`) salen del harness, con su vocabulario (`../task/model`); subagentes,
 * procesos, servicios y encargos son estado del host.
 */
import type { IconName } from '../../components/Icon/icons';
import type { StatusKey } from '../../components/Status/Status';
import { PREVIEW_TONE, PREVIEW_WORD, type BrowserPreview } from '../canvas/objects';
import { ESCALATE_MINUTES, formatTokens, type RunChild, type SessionPhase, type SessionRun, type StepStatus } from './model';

/* ---------- Las seis formas de lanzar algo ---------- */

/**
 * Las formas se distinguen por dónde corren (§11): el subagente vive dentro de la sesión; la tarea y la card,
 * en el harness; el proceso y el servicio, en el host; el encargo, en otra terminal.
 */
export type LaunchKind = 'subagent' | 'task' | 'card' | 'process' | 'service' | 'handoff';

export const LAUNCH_WORD: Record<LaunchKind, string> = {
  subagent: 'Subagente',
  task: 'Tarea',
  card: 'Card',
  process: 'Proceso',
  service: 'Servicio',
  handoff: 'Encargo',
};

export const LAUNCH_ICON: Record<LaunchKind, IconName> = {
  subagent: 'bot',
  task: 'sparkles',
  card: 'layers',
  process: 'terminal',
  service: 'plug',
  handoff: 'external',
};

/** De quién es un proceso o servicio. Lo que no levantó esta sesión se dice: no se puede cerrar sin su sí. */
export interface LaunchOwner {
  /** Lo levantó esta sesión (`mine` del host). */
  self: boolean;
  /** Título legible de la sesión dueña, si no es esta. Nunca un id. */
  title?: string;
}

interface LaunchBase {
  id: string;
  /** Título legible: el objetivo, la descripción o el nombre. */
  title: string;
  /** Cuándo se lanzó, ya formateado («06:20»). */
  at?: string;
}

/** Una llamada `Agent`/`Task`. Vive en el proceso de la sesión: muere con ella y no se verifica. */
export interface SubagentLaunch extends LaunchBase {
  kind: 'subagent';
  /** Tipo de subagente (`revisor`, `Explore`). */
  agent: string;
  status: StepStatus;
  /** Lo que hace ahora (`currentActivity`). */
  activity?: string;
  /** Pasos que lleva. */
  steps?: number;
  /** Lanzado en segundo plano: la sesión no lo espera. */
  background?: boolean;
  model?: string;
}

/** Un hijo de una card: su propio contrato y su propio worktree. */
export interface TreeChild extends RunChild {
  taskId?: string;
  /** Hijos que tienen que entregar antes (`dependencies`): arranca sobre su entrega. */
  dependsOn?: string[];
  /** Gasto del hijo (`run.tokensSpent`) frente a su tope (`contract.budget.maxTokens`). */
  tokens?: { tokensSpent: number; maxTokens?: number };
  /** Rondas, si hubo reparación. */
  round?: number;
  /** Cuánto tardó o lleva, ya formateado («2 min»). */
  duration?: string;
  /** Por qué acabó así (`child.settled.reason`). */
  reason?: string;
}

/** Una tarea del harness (`direct`) o una card (`coordinated`) con sus hijos. Sigue viva si cierras la sesión. */
export interface TaskLaunch extends LaunchBase, Omit<SessionRun, 'children' | 'goal'> {
  kind: 'task' | 'card';
  /** Modelo del ejecutor (`claude-code/sonnet`). */
  model?: string;
  children?: TreeChild[];
  /** Hijos a la vez (`coordination.maxConcurrency`). */
  concurrency?: number;
  /** Cuánto lleva o tardó. */
  duration?: string;
}

/**
 * Un proceso (`agent launch`). El estado es el del comando, no el de la shell: «corriendo» en la app solo
 * dice que la shell vive (§7).
 */
export interface ProcessLaunch extends LaunchBase {
  kind: 'process';
  command: string;
  state: 'running' | 'exited' | 'stopped' | 'lost';
  exitCode?: number;
  /** El comando acabó, pero la shell sigue abierta. */
  shellAlive?: boolean;
  /** Puerto en el que escucha, si escucha. */
  port?: number;
  url?: string;
  owner: LaunchOwner;
}

/** Un servicio de `compose.yaml` levantado con `env up`. Lo comparten las sesiones del proyecto. */
export interface ServiceLaunch extends LaunchBase {
  kind: 'service';
  /** Nombre en `compose.yaml` (`vista`). */
  service: string;
  status: 'healthy' | 'starting' | 'running' | 'unhealthy' | 'exited' | 'not-created';
  /** `persistent` se queda; `ephemeral` se baja al cerrar (`x-phantom.lifecycle`). */
  lifecycle?: 'persistent' | 'ephemeral';
  /** Para qué es (`x-phantom.purpose`). */
  purpose?: string;
  url?: string;
  owner: LaunchOwner;
  /**
   * `project`: «En vivo», una instancia en la rama base. `session`: la vista previa de esta sesión, en
   * `<sesión>.<proyecto>.localhost`; es la fila «Vista previa» y lleva a su navegador.
   */
  scope?: 'project' | 'session';
  /** `<sesión>.<proyecto>.localhost`, para la vista de la sesión. */
  host?: string;
  /** Se durmió al pasar el tope de vistas vivas: el servicio sigue creado, la página no. */
  asleep?: boolean;
  /** Lo que dice el host: el paso al levantar, el motivo del fallo, hace cuánto se durmió. */
  detail?: string;
}

/** La fase de la vista previa de un servicio de sesión, con las palabras del navegador. */
export function previewOf(launch: ServiceLaunch): BrowserPreview {
  const state =
    launch.status === 'starting'
      ? 'starting'
      : launch.status === 'unhealthy'
        ? 'failed'
        : launch.asleep || launch.status === 'exited' || launch.status === 'not-created'
          ? 'asleep'
          : 'ready';
  return { state, service: launch.service, detail: launch.detail };
}

/** La vista previa de la sesión, si tiene: el primer servicio de alcance `session`. */
export const sessionPreview = (data: { launches: readonly Launch[] }): ServiceLaunch | undefined =>
  data.launches.find((launch): launch is ServiceLaunch => launch.kind === 'service' && launch.scope === 'session');

/** Un encargo a otra terminal (`agent handoff`). Su estado es el que esa sesión declara. */
export interface HandoffLaunch extends LaunchBase {
  kind: 'handoff';
  to: { project: string; session: string; branch?: string };
  /** `terminal.agent.status` de la sesión que lo recibió (estado del host, no del harness); `integrated` si su rama ya entró. */
  status: 'idle' | 'working' | 'review' | 'blocked' | 'integrated';
  /** Su último paso declarado (`agent.step`). */
  step?: string;
}

export type Launch = SubagentLaunch | TaskLaunch | ProcessLaunch | ServiceLaunch | HandoffLaunch;

/** De dónde vino la sesión: un encargo de otra terminal, de Titi o tuyo. */
export interface TreeOrigin {
  from: 'handoff' | 'titi' | 'you';
  /** Quién lo mandó y desde qué proyecto. */
  session?: string;
  project?: string;
  at?: string;
  /** El brief, si se quiere enseñar entero. */
  brief?: string;
}

/** Una fase del plan de la sesión (`agent phases`), con la tarea que la lleva. */
export interface TreePhase extends SessionPhase {
  /** Tarea enlazada (`phases start KEY ID` o `phases task`). */
  taskId?: string;
  /** Nota al cerrar o motivo del bloqueo. */
  note?: string;
}

export interface SessionTreeData {
  origin?: TreeOrigin;
  /** Título del plan (`plan.title`). */
  planTitle?: string;
  /** Al cerrar una fase, el host lanza la siguiente ya registrada (`chain`). */
  chain?: boolean;
  phases?: TreePhase[];
  launches: Launch[];
}

/* ---------- El estado de cada rama ---------- */

/**
 * Lo que se pinta de una rama. Mismo vocabulario que `sessionState`: amarillo y rojo solo si algo te bloquea;
 * terminar va en neutro; lo que espera con hora es una espera.
 */
export interface LaunchState {
  tone: StatusKey;
  word: string;
  /** Qué hace o qué pasó, en una frase. */
  reason?: string;
  /** Te bloquea: sube a la sesión y, si es tuyo, a Titi. */
  needsYou: boolean;
}

const RUN_WORD: Partial<Record<SessionRun['phase'], string>> = {
  waiting: 'Preparando',
  agent: 'Trabajando',
  checks: 'Verificando',
  repair: 'Reparando',
  judge: 'Juzgando',
  children: 'Coordinando',
};

export const CHILD_WORD: Record<RunChild['status'], string> = {
  ready: 'En cola',
  running: 'Trabajando',
  verifying: 'Verificando',
  recovering: 'Recuperando',
  completed: 'Aceptado',
  blocked: 'Bloqueado',
  cancelled: 'Cancelado',
  expired: 'Caducado',
  superseded: 'Sustituido',
};

export const CHILD_TONE: Record<RunChild['status'], StatusKey> = {
  ready: 'paused',
  running: 'working',
  verifying: 'working',
  recovering: 'working',
  completed: 'done',
  blocked: 'error',
  cancelled: 'paused',
  expired: 'paused',
  superseded: 'paused',
};

const childrenLine = (children: readonly TreeChild[]) => `${children.filter((child) => child.status === 'completed').length} de ${children.length} hijos`;

function taskState(task: TaskLaunch): LaunchState {
  const { blocker } = task;
  if (blocker?.autonomy === 'ask_user') return { tone: 'attention', word: 'Te necesita', reason: blocker.summary, needsYou: true };
  if (blocker && (blocker.autonomy === 'auto' || blocker.autonomy === 'orchestrator')) {
    if ((blocker.minutes ?? 0) >= ESCALATE_MINUTES) {
      return { tone: 'attention', word: 'Sin avances', reason: `${blocker.summary} · lleva ${formatMinutes(blocker.minutes!)} sin resolverse`, needsYou: true };
    }
    const who = blocker.autonomy === 'orchestrator' ? 'la resuelve la sesión' : blocker.retryAt ? `reintenta a las ${blocker.retryAt}` : 'reintenta sola';
    return { tone: 'paused', word: 'En espera', reason: `${blocker.summary} · ${who}`, needsYou: false };
  }
  if (blocker || task.phase === 'blocked') return { tone: 'error', word: 'Bloqueada', reason: blocker?.summary, needsYou: true };
  if (task.loop && RUN_WORD[task.phase]) return { tone: 'attention', word: 'En bucle', reason: `Repite ${task.loop.call} · ${task.loop.repeats} veces`, needsYou: true };
  if (task.stalled) return { tone: 'attention', word: 'Sin avances', reason: task.activity, needsYou: true };
  if (RUN_WORD[task.phase]) {
    const reason =
      task.phase === 'children' && task.children ? childrenLine(task.children) : task.phase === 'repair' ? `Ronda ${task.round} · ${task.activity ?? 'corrige lo que falló'}` : task.activity;
    return { tone: 'working', word: RUN_WORD[task.phase]!, reason, needsYou: false };
  }
  /* Aceptada no es integrada: va en neutro, como terminar. */
  if (task.phase === 'completed') return { tone: 'done', word: task.acceptance === 'rejected' ? 'Rechazada' : 'Aceptada', needsYou: false };
  return { tone: 'paused', word: 'Cancelada', needsYou: false };
}

/** El estado de una rama. Es la única deducción: fila, resumen y aviso leen de aquí. */
export function launchState(launch: Launch): LaunchState {
  switch (launch.kind) {
    case 'subagent':
      if (launch.status === 'running') return { tone: 'working', word: 'Trabajando', reason: launch.activity, needsYou: false };
      if (launch.status === 'error') return { tone: 'error', word: 'Falló', reason: launch.activity, needsYou: false };
      if (launch.status === 'stopped') return { tone: 'paused', word: 'Detenido', needsYou: false };
      return { tone: 'done', word: 'Terminó', needsYou: false };
    case 'task':
    case 'card':
      return taskState(launch);
    case 'process': {
      const shell = launch.shellAlive ? ' · la shell sigue abierta' : '';
      if (launch.state === 'running') {
        /* Un servidor no «trabaja»: escucha. Solo respira lo que avanza. */
        return launch.port
          ? { tone: 'done', word: 'Escucha', reason: `:${launch.port}`, needsYou: false }
          : { tone: 'working', word: 'Corriendo', reason: launch.command, needsYou: false };
      }
      if (launch.state === 'lost') return { tone: 'error', word: 'Perdido', reason: 'El host ya no lo ve', needsYou: false };
      if (launch.state === 'exited' && launch.exitCode != null && launch.exitCode !== 0) {
        return { tone: 'error', word: `Salió con ${launch.exitCode}`, reason: `${launch.command}${shell}`, needsYou: false };
      }
      if (launch.state === 'exited') return { tone: 'done', word: 'Terminó', reason: shell ? shell.slice(3) : undefined, needsYou: false };
      return { tone: 'paused', word: 'Parado', needsYou: false };
    }
    case 'service': {
      if (launch.scope === 'session') {
        const preview = previewOf(launch);
        return { tone: PREVIEW_TONE[preview.state], word: PREVIEW_WORD[preview.state], reason: preview.state === 'ready' ? (launch.host ?? launch.url) : launch.detail, needsYou: false };
      }
      switch (launch.status) {
        case 'healthy':
        case 'running':
          return { tone: 'done', word: 'Arriba', reason: launch.url, needsYou: false };
        case 'starting':
          return { tone: 'working', word: 'Arrancando', needsYou: false };
        case 'unhealthy':
          return { tone: 'error', word: 'No responde', reason: launch.url, needsYou: false };
        case 'exited':
          return { tone: 'paused', word: 'Bajado', needsYou: false };
        default:
          return { tone: 'paused', word: 'Sin crear', needsYou: false };
      }
    }
    case 'handoff':
      switch (launch.status) {
        case 'working':
          return { tone: 'working', word: 'Trabajando', reason: launch.step, needsYou: false };
        case 'review':
          return { tone: 'attention', word: 'Para revisar', reason: launch.step, needsYou: true };
        case 'blocked':
          return { tone: 'attention', word: 'Declaró un bloqueo', reason: launch.step, needsYou: true };
        case 'integrated':
          return { tone: 'done', word: 'Integrada', reason: launch.step, needsYou: false };
        default:
          return { tone: 'paused', word: 'En reposo', reason: launch.step, needsYou: false };
      }
  }
}

/** Lo que va a la derecha de una fila: un solo dato, el que más dice de esa forma. */
export function launchMeta(launch: Launch): string | undefined {
  switch (launch.kind) {
    case 'subagent':
      return launch.steps != null ? `${launch.steps} ${launch.steps === 1 ? 'paso' : 'pasos'}` : undefined;
    case 'task':
    case 'card': {
      if (launch.children?.length) return childrenLine(launch.children).replace(' hijos', '');
      const passed = launch.checks.filter((check) => check.passed === true).length;
      return launch.checks.length ? `${passed}/${launch.checks.length} checks` : undefined;
    }
    case 'process':
      return launch.port ? `:${launch.port}` : undefined;
    case 'service':
      return launch.service;
    case 'handoff':
      /* El proyecto ya lo dice su grupo. */
      return undefined;
  }
}

/* ---------- Grupos y resumen ---------- */

export type LaunchGroupId = 'subagents' | 'tasks' | 'runtime' | 'handoffs';

/** Se agrupa por dónde vive, de lo más cercano a lo más lejano: en la sesión, en el harness, en el host, en otra terminal. */
export const LAUNCH_GROUPS: readonly { id: LaunchGroupId; title: string; kinds: readonly LaunchKind[] }[] = [
  { id: 'subagents', title: 'Subagentes', kinds: ['subagent'] },
  { id: 'tasks', title: 'Tareas y cards', kinds: ['task', 'card'] },
  { id: 'runtime', title: 'Procesos y servicios', kinds: ['process', 'service'] },
  { id: 'handoffs', title: 'Encargos', kinds: ['handoff'] },
];

export interface LaunchGroup {
  id: string;
  title: string;
  /** Para los encargos: el proyecto al que fueron. */
  project?: string;
  launches: Launch[];
}

/** Los grupos con algo dentro. Los encargos se parten por proyecto de destino: adónde fue se ve sin abrir nada. */
export function groupLaunches(launches: readonly Launch[]): LaunchGroup[] {
  return LAUNCH_GROUPS.flatMap((group): LaunchGroup[] => {
    const inside = launches.filter((launch) => group.kinds.includes(launch.kind));
    if (!inside.length) return [];
    if (group.id !== 'handoffs') return [{ id: group.id, title: group.title, launches: inside }];
    const projects = [...new Set(inside.map((launch) => (launch as HandoffLaunch).to.project))];
    return projects.map((project) => ({ id: `handoffs:${project}`, title: group.title, project, launches: inside.filter((launch) => (launch as HandoffLaunch).to.project === project) }));
  });
}

export interface TreeSummary {
  /** Lo que trabaja (verde). Un servidor que escucha no cuenta. */
  live: number;
  /** Lo que te bloquea (amarillo o rojo). */
  waiting: number;
  /** Lo que acabó (aceptado, integrado, terminado). */
  settled: number;
  total: number;
}

export function treeSummary(data: SessionTreeData): TreeSummary {
  const states = data.launches.map(launchState);
  return {
    live: states.filter((state) => state.tone === 'working').length,
    waiting: states.filter((state) => state.needsYou).length,
    settled: states.filter((state) => state.tone === 'done' && !state.reason?.startsWith(':')).length,
    total: states.length,
  };
}

/** La línea del resumen, en palabras: «3 en marcha · 2 te esperan», o «8 lanzados» si todo está quieto. */
export function summaryLine(summary: TreeSummary): string {
  const parts = [summary.live ? `${summary.live} en marcha` : null, summary.waiting ? `${summary.waiting} ${summary.waiting === 1 ? 'te espera' : 'te esperan'}` : null];
  /* El total solo cuando nada pide la vista: lo vivo y lo que espera dicen más. */
  return parts.filter(Boolean).join(' · ') || `${summary.total} ${summary.total === 1 ? 'lanzado' : 'lanzados'}`;
}

/** La fase en curso, o cuántas van. */
export function phaseLine(phases: readonly TreePhase[] | undefined): string | undefined {
  if (!phases?.length) return undefined;
  const current = phases.findIndex((phase) => phase.status === 'running' || phase.status === 'blocked');
  const done = phases.filter((phase) => phase.status === 'done').length;
  return current >= 0 ? `Fase ${current + 1} de ${phases.length} · ${phases[current]!.title}` : `${done} de ${phases.length} fases`;
}

/* ---------- Mover las fases ---------- */

/** Los verbos de `agent phases`, más subir y bajar (que es `phases set` con otro orden). */
export type PhaseMove = 'start' | 'done' | 'block' | 'reset' | 'up' | 'down';

/** Qué verbos tiene una fase según su estado: no se ofrece lo que no cambiaría nada. */
export function phaseMoves(phase: TreePhase, index: number, count: number): PhaseMove[] {
  const moves: PhaseMove[] = [];
  if (phase.status !== 'running') moves.push('start');
  if (phase.status !== 'done') moves.push('done');
  if (phase.status !== 'blocked' && phase.status !== 'done') moves.push('block');
  if (phase.status !== 'pending') moves.push('reset');
  if (index > 0) moves.push('up');
  if (index < count - 1) moves.push('down');
  return moves;
}

export const PHASE_MOVE_WORD: Record<PhaseMove, string> = {
  start: 'Empezar',
  done: 'Marcar hecha',
  block: 'Bloquear…',
  reset: 'Volver a pendiente',
  up: 'Subir',
  down: 'Bajar',
};

/** Aplica un movimiento de forma local, como lo dejaría el host. Sirve a las stories y a la vista optimista. */
export function movePhase(phases: readonly TreePhase[], id: string, move: PhaseMove): TreePhase[] {
  const index = phases.findIndex((phase) => phase.id === id);
  if (index < 0) return [...phases];
  const next = [...phases];
  if (move === 'up' || move === 'down') {
    const to = move === 'up' ? index - 1 : index + 1;
    if (to < 0 || to >= next.length) return next;
    [next[index], next[to]] = [next[to]!, next[index]!];
    return next;
  }
  const status: Record<Exclude<PhaseMove, 'up' | 'down'>, TreePhase['status']> = { start: 'running', done: 'done', block: 'blocked', reset: 'pending' };
  next[index] = { ...next[index]!, status: status[move] };
  return next;
}

/** Reordena según el arrastre: las fases `keys` pasan antes o después de `target`. */
export function reorderPhases(phases: readonly TreePhase[], keys: ReadonlySet<string>, target: string, position: 'before' | 'after'): TreePhase[] {
  const moving = phases.filter((phase) => keys.has(phase.id));
  const rest = phases.filter((phase) => !keys.has(phase.id));
  const at = rest.findIndex((phase) => phase.id === target);
  if (at < 0) return [...phases];
  rest.splice(position === 'before' ? at : at + 1, 0, ...moving);
  return rest;
}

/* ---------- Formato ---------- */

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** «376k de 2,6M». */
export function tokensLine(used: number, max?: number): string {
  const big = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString('es', { maximumFractionDigits: 1 })}M` : formatTokens(n));
  return max ? `${big(used)} de ${big(max)}` : big(used);
}
