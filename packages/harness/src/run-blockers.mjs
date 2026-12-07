const zonedISO = /\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})/i;
const httpDate = /(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT/;
const months = 'january february march april may june july august september october november december'.split(' ');

export function zonedTimestamp(value) {
  if (typeof value !== 'string' || value.match(zonedISO)?.[0] !== value) return NaN;
  const at = Date.parse(value);
  const day = Date.parse(value.slice(0, 10));
  return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === value.slice(0, 10) ? at : NaN;
}

function localReset(text, now) {
  const match = /\bresets?\s+(?:at\s+)?(?:(\w{3,9})\s+(\d{1,2}),?\s+(?:at\s+)?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*\(([A-Za-z_+\-/0-9]+)\)/i.exec(text);
  if (!match || !Number.isFinite(new Date(now).getTime())) return NaN;
  const [, month, day, hour, minute = '0', meridiem, zone] = match;
  if (!/^(?:UTC|GMT)$/i.test(zone) && !zone.includes('/')) return NaN;
  if (+minute > 59 || (meridiem ? +hour < 1 || +hour > 12 : +hour > 23)) return NaN;
  let format;
  try { format = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); }
  catch { return NaN; }
  const wall = at => {
    const parts = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  };
  const today = new Date(wall(now));
  const monthIndex = month ? months.findIndex(name => name === month.toLowerCase() || name.slice(0, 3) === month.toLowerCase()) : today.getUTCMonth();
  if (monthIndex < 0) return NaN;
  const target = Date.UTC(today.getUTCFullYear() + Number(Boolean(month && today.getUTCMonth() === 11 && monthIndex === 0)),
    monthIndex, day ? +day : today.getUTCDate(), meridiem ? +hour % 12 + (meridiem.toLowerCase() === 'pm' ? 12 : 0) : +hour, +minute);
  if (new Date(target).getUTCMonth() !== monthIndex) return NaN;
  const candidates = local => [-24, 0, 24].map(hourOffset => {
    const sample = local + hourOffset * 3_600_000;
    return local - (wall(sample) - sample);
  }).filter(at => wall(at) === local);
  const sameDay = candidates(target);
  const latest = Math.max(...sameDay);
  // Ante un pliegue DST se usa la segunda ocurrencia; una hora inexistente no se adivina.
  return latest > now || day || !sameDay.length ? latest : Math.max(...candidates(target + 86_400_000));
}

function retryTimestamp(value, now, seconds = false) {
  if (seconds && /^\d+$/.test(String(value))) return now + Number(value) * 1000;
  if (typeof value === 'string' && value.match(httpDate)?.[0] === value) {
    const at = Date.parse(value);
    return Number.isFinite(at) && new Date(at).toUTCString() === value ? at : NaN;
  }
  return zonedTimestamp(value);
}

export function classifyBlocker(reason, task, now = Date.now()) {
  const text = [typeof reason === 'string' ? reason : reason?.message, reason?.code, reason?.category].filter(Boolean).join(' ');
  if (/\b(?:presupuesto|budget(?:[_ -]\w+)*|max(?:turns|tokens|tools|repairs)|margen de reparación agotado)\b/i.test(text)) return { category: 'budget' };
  if (/\b(?:pol[ií]tica|policy|authori[sz]ation|autorizaci[oó]n|authority|scope)(?:\b|_)|\b\w+_by_policy\b/i.test(text)) return { category: 'policy' };
  if (task?.status === 'cancelled' || /\b(?:model_request_permanent|provider_permanent|model_(?:capabilities_)?unavailable|insufficient_quota)\b/i.test(text)) return { category: 'other' };
  const status = reason?.statusCode ?? reason?.status ?? reason?.response?.status;
  if (String(status) !== '429' && !/(?:^|[\s:("'=])429(?=$|[\s),}"';.:])|\b(?:rate[_ -]?limit(?:ed|s|_error|_exceeded)?|5[ -]hour (?:usage )?limit|usage[_ -]limit|too many requests|you(?:'ve| have) hit your limit)\b/i.test(text)) return { category: 'other' };

  const advertised = reason?.headers ?? reason?.response?.headers;
  const retryAfter = advertised?.get?.('retry-after') ?? advertised?.['retry-after'] ?? advertised?.['Retry-After'];
  const labelled = [...text.matchAll(/\b(retry[-_ ]after|retry[-_ ]?at|resets?(?:\s+at)?)\s*["']?\s*[:=]?\s*["']?\s*/gi)];
  const times = [retryTimestamp(reason?.retryAt, now), retryTimestamp(retryAfter, now, true), localReset(text, now)];
  for (const match of labelled) {
    const rest = text.slice(match.index + match[0].length);
    const value = rest.match(new RegExp(`^(?:${zonedISO.source}|${httpDate.source})(?![\\w:+-])`, 'i'))?.[0]
      ?? (/after/i.test(match[1]) ? /^(\d+)(?=$|[\s"',;])/.exec(rest)?.[1] : undefined);
    times.push(retryTimestamp(value, now, /after/i.test(match[1])));
  }
  const retryAt = Math.max(...times.filter(at => at > now && Number.isFinite(new Date(at).getTime())));
  return Number.isFinite(retryAt) ? { category: 'quota', retryAt: new Date(retryAt).toISOString() } : { category: 'quota' };
}
