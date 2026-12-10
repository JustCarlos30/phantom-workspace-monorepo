const LIMIT = /hit your[^.\n]*limit|(5-hour|weekly|session) limit|rate_limit|usage limit/i;

const offsetMs = (ms, zone) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    .formatToParts(new Date(ms)).map(part => [part.type, Number(part.value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(ms / 1000) * 1000;
};

/** Instante UTC (ms) de la fecha/hora local indicada en la zona, o null si esa hora local no existe. */
const zonedInstant = (y, m, d, hour, minute, zone) => {
  const wall = Date.UTC(y, m - 1, d, hour, minute);
  let guess = wall - offsetMs(wall, zone);
  guess = wall - offsetMs(guess, zone);
  return offsetMs(guess, zone) + guess === wall ? guess : null;
};

function nextOccurrence(hour, minute, zone, now) {
  const today = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(new Date(now)).map(part => [part.type, Number(part.value)]));
  for (let offset = 0; offset <= 3; offset++) {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
    const instant = zonedInstant(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), hour, minute, zone);
    if (instant !== null && instant > now) return new Date(instant).toISOString();
  }
  return null;
}

/** Tareas blocked con waiting, ordenadas por resetsAt (sin hora al final). due: null sin resetsAt. */
export function waitingTasks(tasks, now = Date.now()) {
  return (tasks ?? []).filter(task => task.status === 'blocked' && task.waiting).map(task => {
    const at = task.waiting.resetsAt ? Date.parse(task.waiting.resetsAt) : NaN;
    return { id: task.id, goal: String(task.contract?.goal ?? '').slice(0, 80), kind: task.waiting.kind, resetsAt: task.waiting.resetsAt ?? null, due: Number.isNaN(at) ? null : at <= now };
  }).sort((a, b) => a.resetsAt === b.resetsAt ? 0 : a.resetsAt === null ? 1 : b.resetsAt === null ? -1 : a.resetsAt < b.resetsAt ? -1 : 1);
}

/** Aviso de límite del proveedor -> { kind, resetsText, resetsAt }; null si el texto no es un aviso de límite. */
export function parseLimitWait(reason, now = Date.now()) {
  const text = typeof reason === 'string' ? reason : '';
  if (!LIMIT.test(text)) return null;
  const kind = /5-hour/i.test(text) ? '5-hour' : /weekly/i.test(text) ? 'weekly' : /session/i.test(text) ? 'session' : 'other';
  const resetsText = /\bresets\b[^\n]*/i.exec(text)?.[0].trim() ?? null;
  let resetsAt = null;
  // Límite con hora absoluta (OpenRouter vía OpenCode: «resets at 2026-12-10T17:00:00.000Z»).
  const absolute = resetsText && /^resets\s+at\s+(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z)\b/i.exec(resetsText);
  if (absolute && Number.isFinite(Date.parse(absolute[1]))) return { kind, resetsText: absolute[0], resetsAt: new Date(absolute[1]).toISOString() };
  const time = resetsText && /^resets\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*\(([^)]+)\)/i.exec(resetsText);
  if (time) {
    const hour12 = Number(time[1]), minute = Number(time[2] ?? 0);
    if (hour12 >= 1 && hour12 <= 12 && minute <= 59) {
      const hour = (hour12 % 12) + (time[3].toLowerCase() === 'pm' ? 12 : 0);
      try { resetsAt = nextOccurrence(hour, minute, time[4].trim(), now); } catch { resetsAt = null; }
    }
  }
  return { kind, resetsText, resetsAt };
}
