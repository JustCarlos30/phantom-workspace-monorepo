/**
 * Límites de la mesa: el modelo puro que lee la forma real de los datos del host y del harness y dice
 * dónde se rompe. No pinta nada; las historias de `Examples/Límites` lo enseñan con las piezas de verdad.
 * Estado: alpha.
 *
 * Cada función responde una regla de `docs/INVENTARIO.md` §3 o del ADR 0008/0009 con los datos que hoy
 * existen. Lo que la regla necesita y el dato no trae va como hallazgo en `Limites.mdx`.
 */
import { contains } from '../../canvas/group';

/* ---------- La forma real de un evento del host ---------- */

/** Un evento del diario del host (`workspace-events.json`), con los campos que se usan aquí. */
export interface HostEvent {
  kind: 'terminal' | 'card' | 'integration';
  entityId: string;
  /** El título tal cual llega. A veces es el id. */
  title: string;
  /** ISO. */
  at: string;
  status?: 'working' | 'review' | 'idle' | 'blocked' | 'failed' | 'queued' | 'cancelled';
  /** Alertas del workspace: no cambian el estado. */
  alert?: 'stalled' | 'unattended';
  /** `blocker.autonomy`: quién resuelve el bloqueo. */
  autonomy?: 'auto' | 'orchestrator' | 'ask_user' | 'human';
  /** Nombre del proyecto del lienzo. */
  project: string;
  /** La terminal ya no está en el lienzo o la card ya se cerró en el registro. */
  closed?: boolean;
  /** El objetivo que el registro de tareas sí tenía cuando el título llegó como id. */
  goal?: string;
}

const time = (event: Pick<HostEvent, 'at'>) => Date.parse(event.at);

/** Tiempo de asiento (§3, regla 2). */
export const SETTLE_MS = 20_000;

/** Pausa por sesión entre dos interrupciones (§10, regla nueva). Propuesta: 10 min. */
export const COOLDOWN_MS = 10 * 60_000;

/* ---------- Títulos ---------- */

const UUID = /^(task_|run_)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Títulos que no dicen nada aunque no sean un id. */
const GENERIC = new Set(['terminal', 'claude', 'codex', 'opencode', 'sesión', 'nueva sesión']);

/** El título es un id (o está vacío): no se puede enseñar. */
export const isIdTitle = (title: string, id?: string) => !title.trim() || title === id || UUID.test(title.trim());

/** El título es legible pero no distingue nada («Terminal»). */
export const isGenericTitle = (title: string) => GENERIC.has(title.trim().toLowerCase());

export type TitleSource = 'title' | 'goal' | 'branch' | 'folder' | 'none';

export interface ReadableTitle {
  text: string;
  from: TitleSource;
}

/**
 * Título legible siempre (§3, regla 7): el título; si es un id o genérico, el objetivo; después la rama o la
 * carpeta. Nunca un id. Sin nada, dice qué es.
 */
export function readableTitle(input: { title: string; id?: string; kind?: HostEvent['kind']; goal?: string; branch?: string; folder?: string }): ReadableTitle {
  const { title, id, goal, branch, folder, kind } = input;
  if (!isIdTitle(title, id) && !isGenericTitle(title)) return { text: title, from: 'title' };
  if (goal?.trim() && !isIdTitle(goal, id) && !isGenericTitle(goal)) return { text: goal.trim(), from: 'goal' };
  /* Una rama con el uuid de la terminal tampoco es legible. */
  const shortBranch = branch?.replace(/^phantom\/(terminal|task)-/, '');
  if (branch && shortBranch && !UUID.test(shortBranch)) return { text: branch, from: 'branch' };
  if (folder?.trim()) return { text: folder.trim(), from: 'folder' };
  return { text: kind === 'card' ? 'Tarea sin título' : 'Sesión sin título', from: 'none' };
}

/* ---------- Asiento e idas y vueltas ---------- */

/**
 * Los cambios de estado que duraron el tiempo de asiento: lo que existiría para ti. Un estado sin siguiente
 * sigue vivo y cuenta. Las alertas no son estado y se dejan pasar.
 */
export function settle(events: readonly HostEvent[], settleMs = SETTLE_MS): HostEvent[] {
  const statuses = events.filter((event) => event.status);
  return statuses.filter((event, index) => {
    const next = statuses.slice(index + 1).find((other) => other.entityId === event.entityId);
    return !next || time(next) - time(event) >= settleMs;
  });
}

/** Cuántas veces cambia de estado (sin contar repeticiones del mismo). */
export function transitions(events: readonly HostEvent[]): number {
  let count = 0;
  let last: HostEvent['status'];
  for (const event of events) {
    if (!event.status) continue;
    if (last && event.status !== last) count += 1;
    last = event.status;
  }
  return count;
}

/** Minutos entre el primer y el último evento. */
export const spanMinutes = (events: readonly HostEvent[]) => (events.length < 2 ? 0 : (time(events[events.length - 1]!) - time(events[0]!)) / 60_000);

/* ---------- Interrupciones ---------- */

/** Bloquea y solo tú lo destrabas: lo `auto` y lo `orchestrator` se quedan abajo (§1). */
export const interrupts = (event: HostEvent) => (event.status === 'blocked' || event.status === 'failed') && event.autonomy !== 'auto' && event.autonomy !== 'orchestrator';

export interface Interruption {
  entityId: string;
  /** Cuándo interrumpió. */
  at: string;
  /** Bloqueos de la misma sesión que entraron en su pausa: actualizan el aviso, no vuelven a interrumpir. */
  absorbed: string[];
}

/**
 * Las interrupciones que verías: estados asentados que bloquean. Con `cooldownMs`, un bloqueo de la misma
 * sesión dentro de la pausa sustituye al aviso anterior en vez de volver a sonar.
 */
export function interruptions(events: readonly HostEvent[], { settleMs = SETTLE_MS, cooldownMs = 0 } = {}): Interruption[] {
  const out: Interruption[] = [];
  const lastBy = new Map<string, Interruption>();
  for (const event of settle(events, settleMs)) {
    if (!interrupts(event)) continue;
    const previous = lastBy.get(event.entityId);
    if (previous && time(event) - Date.parse(previous.at) < cooldownMs) {
      previous.absorbed.push(event.at);
      continue;
    }
    const next = { entityId: event.entityId, at: event.at, absorbed: [] };
    out.push(next);
    lastBy.set(event.entityId, next);
  }
  return out;
}

/* ---------- «Te esperan» ---------- */

export interface WaitList {
  /** Lo que queda en la lista. */
  waits: HostEvent[];
  /** Lo que sale de la lista y Titi cuenta en el resumen. */
  digest: HostEvent[];
}

/**
 * «Te esperan» con o sin caducidad (§10, regla nueva). Sin ella, nada sale nunca: `review` no se limpia al
 * cerrar la sesión. Con ella, lo cerrado pasa al resumen.
 */
export function waitList(entries: readonly HostEvent[], { expire }: { expire: boolean }): WaitList {
  if (!expire) return { waits: [...entries], digest: [] };
  return { waits: entries.filter((entry) => !entry.closed), digest: entries.filter((entry) => entry.closed) };
}

/** La palabra de una entrada: su estado o su alerta. */
export const entryWord = (entry: HostEvent): string =>
  entry.alert === 'unattended' ? 'Sin atender' : entry.alert === 'stalled' ? 'Sin avances' : entry.status === 'review' ? 'Para revisar' : entry.status === 'failed' ? 'Falló' : entry.status === 'blocked' ? 'Bloqueada' : (entry.status ?? 'Evento');

/** Cuenta por clave, de mayor a menor. */
export function tally<T>(items: readonly T[], key: (item: T) => string): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

/* ---------- Checks: ¿ya fallaba en la base? ---------- */

export interface CheckResult {
  name: string;
  passed: boolean;
  error?: string;
  durationMs?: number;
}

/** `preexisting`: fallaba antes y sigue igual. `broke`: lo rompió el cambio. `fixed`: lo arregló. */
export type CheckVerdict = 'passes' | 'preexisting' | 'broke' | 'fixed';

export function checkVerdicts(baseline: readonly CheckResult[], final: readonly CheckResult[]): { name: string; verdict: CheckVerdict; final: CheckResult }[] {
  return final.map((check) => {
    const before = baseline.find((item) => item.name === check.name);
    const verdict: CheckVerdict = check.passed ? (before && !before.passed ? 'fixed' : 'passes') : before && !before.passed ? 'preexisting' : 'broke';
    return { name: check.name, verdict, final: check };
  });
}

/**
 * Regla del ADR 0009 (incidente, punto 1): un check que ya fallaba en la base no se admite o el informe dice
 * «fallaba antes». Devuelve el resumen honesto del bloqueo, o null si nada falló.
 */
export function blockSummary(verdicts: ReturnType<typeof checkVerdicts>): { admit: boolean; summary: string } | null {
  const failing = verdicts.filter((item) => item.verdict === 'preexisting' || item.verdict === 'broke');
  if (!failing.length) return null;
  const preexisting = failing.filter((item) => item.verdict === 'preexisting');
  if (preexisting.length === failing.length) {
    return { admit: false, summary: `${preexisting.map((item) => item.name).join(', ')} ya fallaba antes del cambio: el cambio no lo rompió` };
  }
  return { admit: true, summary: `El cambio rompió ${failing.filter((item) => item.verdict === 'broke').map((item) => item.name).join(', ')}` };
}

/* ---------- Avisos: entregado no es enviado ---------- */

/**
 * Lo que de verdad le pasó a un aviso escrito en una sesión. El host solo sabe que escribió (`written`); que
 * se envió lo confirma el hook `UserPromptSubmit` (`submitted`).
 */
export type DeliveryVerdict = 'sent' | 'typed-not-sent' | 'not-written';

export function deliveryVerdict({ written, submitted }: { written: boolean; submitted?: boolean }): DeliveryVerdict {
  if (!written) return 'not-written';
  return submitted ? 'sent' : 'typed-not-sent';
}

export const DELIVERY_WORD: Record<DeliveryVerdict, string> = {
  sent: 'Enviado',
  'typed-not-sent': 'Escrito sin enviar',
  'not-written': 'No llegó',
};

/* ---------- Objetos con dueño ---------- */

/** `alive`: su sesión sigue en el lienzo. `orphan`: la sesión que lo lanzó ya no está. `loose`: nunca tuvo. */
export type Ownership = 'alive' | 'orphan' | 'loose';

export const ownership = (owner: string | undefined, liveSessions: ReadonlySet<string>): Ownership => (!owner ? 'loose' : liveSessions.has(owner) ? 'alive' : 'orphan');

/* ---------- Grupos que se pisan ---------- */

interface Frame {
  id: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const inside = (outer: Frame, inner: Frame) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
const cross = (a: Frame, b: Frame) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Pares de marcos que se pisan: uno dentro de otro (`nested`) o cruzados (`overlap`). */
export function frameClashes(frames: readonly Frame[]): { a: Frame; b: Frame; relation: 'nested' | 'overlap' }[] {
  const out: { a: Frame; b: Frame; relation: 'nested' | 'overlap' }[] = [];
  frames.forEach((a, i) => {
    for (const b of frames.slice(i + 1)) {
      if (!cross(a, b)) continue;
      out.push({ a, b, relation: inside(a, b) || inside(b, a) ? 'nested' : 'overlap' });
    }
  });
  return out;
}

/** De cuántos grupos es un objeto con la regla «pertenecer es estar dentro» (`contains`). */
export const groupsOf = (frames: readonly Frame[], box: { x: number; y: number; width: number; height: number }) => frames.filter((frame) => contains(frame, box));

/* ---------- Vistas previas ---------- */

/** `ready`: sirve una historia. `zombie`: el healthcheck responde y no sirve nada. `down`: no responde. */
export type PreviewHealth = 'ready' | 'zombie' | 'down';

/** Ver si una vista está sana exige pedir una historia, no solo la portada (§10). */
export const previewHealth = ({ health, story }: { health: boolean; story: boolean }): PreviewHealth => (!health ? 'down' : story ? 'ready' : 'zombie');
