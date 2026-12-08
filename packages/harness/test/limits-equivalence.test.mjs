// La lectura acotada de `limits` (salto por mtime, caché por archivo y descarte de líneas sin la marca) devuelve lo
// mismo que la lectura completa original, que queda aquí como referencia.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, appendFile, readdir, readFile, utimes, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { codexQuota, claudeLimitHits } from '../src/ledger-sources.mjs';
import { limitsStatus, limitsCache } from '../src/limits.mjs';

const DAY = 86400000, NOW = Date.now();
const localDay = time => {
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const iso = value => {
  if (value == null) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const stamp = ago => new Date(NOW - ago).toISOString();

// --- Referencia: el algoritmo anterior, que lee y parsea todas las líneas de todos los archivos. ---
async function files(directory) {
  const found = [];
  const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...await files(filename));
    else if (entry.isFile() && entry.name.endsWith('.jsonl')) found.push(filename);
  }
  return found;
}
async function rows(filename) {
  const found = [];
  for (const line of (await readFile(filename, 'utf8')).split(/\r?\n/)) {
    try { const value = JSON.parse(line); if (value && typeof value === 'object') found.push(value); } catch { /* línea rota */ }
  }
  return found;
}
async function referenceHits(directory, { since } = {}) {
  const hits = [], seen = new Set();
  for (const filename of await files(directory)) for (const line of await rows(filename)) {
    const content = line.message?.content;
    const text = typeof content === 'string' ? content
      : Array.isArray(content) ? content.map(block => typeof block?.text === 'string' ? block.text : '').join('\n') : '';
    if (line.isApiErrorMessage !== true && line.error !== 'rate_limit') continue;
    if (!text.includes("You've hit your") || !/limit/i.test(text)) continue;
    const at = iso(line.timestamp);
    if (!at || (since && localDay(at) < since)) continue;
    const key = line.message?.id ?? line.uuid ?? `${filename}:${at}:${text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const type = line.quotaLimits?.rateLimitType;
    const fromType = typeof type !== 'string' || !type ? null : type === 'five_hour' ? '5-hour' : /week|seven_day/i.test(type) ? 'weekly' : type;
    const epoch = line.quotaLimits?.resetsAt;
    const resetsAt = typeof epoch === 'number' && Number.isFinite(epoch) ? iso(epoch * 1000) : null;
    hits.push({ class: fromType ?? (/5-hour/i.test(text) ? '5-hour' : /weekly/i.test(text) ? 'weekly' : /session/i.test(text) ? 'session' : 'other'),
      at, text: text.trim().split('\n')[0].slice(0, 160), resetsAt, sessionId: line.sessionId ?? path.basename(filename, '.jsonl') });
  }
  return hits;
}
async function referenceQuota(directory) {
  let latest = null;
  for (const filename of await files(directory)) for (const line of await rows(filename)) {
    const payload = line.payload;
    if (line.type !== 'event_msg' || payload?.type !== 'token_count' || !payload.rate_limits?.primary) continue;
    const at = iso(line.timestamp);
    if (!at || (latest && at < latest.at)) continue;
    const primary = payload.rate_limits.primary;
    latest = { usedPercent: primary.used_percent, windowMinutes: primary.window_minutes,
      resetsAt: iso(typeof primary.resets_at === 'number' ? primary.resets_at * 1000 : primary.resets_at), planType: payload.rate_limits.plan_type ?? null, at };
  }
  return latest;
}

async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'limits-equivalence-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}
/** Escribe el archivo y le pone como mtime el instante de su última línea con fecha, como una transcripción real. */
async function jsonl(directory, filename, lines, mtime) {
  const target = path.join(directory, filename);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, lines.map(line => typeof line === 'string' ? line : JSON.stringify(line)).join('\n') + '\n');
  const last = mtime ?? lines.filter(line => line?.timestamp).map(line => new Date(line.timestamp).getTime()).filter(Number.isFinite).at(-1);
  if (last !== undefined) await utimes(target, new Date(last), new Date(last));
  return target;
}
const notice = (uuid, text, ago, extra = { isApiErrorMessage: true }) => ({ type: 'assistant', uuid, sessionId: `s-${uuid}`, timestamp: stamp(ago), ...extra, message: { content: [{ type: 'text', text }] } });
const prose = ago => ({ type: 'assistant', uuid: `p${ago}`, timestamp: stamp(ago), message: { content: [{ type: 'text', text: 'trabajo normal, sin avisos' }] } });

async function claudeTree(directory) {
  // Reciente, con duplicados, prosa que cita el aviso, líneas rotas y contenido como cadena.
  await jsonl(directory, 'proyecto-a/reciente.jsonl', [
    prose(3 * 3600000), notice('1', "You've hit your 5-hour limit · resets 3pm", 2 * 3600000), notice('1', "You've hit your 5-hour limit · resets 3pm", 2 * 3600000),
    '{rota', '', notice('2', "You've hit your 5-hour limit (lo comenta el asistente)", 3600000, {}),
    { uuid: '3', timestamp: stamp(1800000), error: 'rate_limit', message: { content: "You've hit your limit\nsegunda línea" }, quotaLimits: { rateLimitType: 'seven_day_opus', resetsAt: Math.floor((NOW + DAY) / 1000) } },
    { uuid: 'sin-fecha', isApiErrorMessage: true, message: { content: "You've hit your weekly limit" } },
    { timestamp: stamp(900000), isApiErrorMessage: true, message: { id: 'msg_1', content: "You've hit your session limit" } },
  ]);
  // El mismo mensaje repetido en otro archivo (sidechain) y uno sin uuid, cuya clave lleva la ruta.
  await jsonl(directory, 'proyecto-a/sub/agente.jsonl', [
    notice('1', "You've hit your 5-hour limit · resets 3pm", 2 * 3600000),
    { timestamp: stamp(600000), isApiErrorMessage: true, message: { content: "You've hit your weekly limit · resets Mon" } },
  ]);
  // Sesión larga: empezó fuera de la ventana y sigue viva; sus avisos antiguos no cuentan con `since`.
  await jsonl(directory, 'proyecto-b/larga.jsonl', [notice('4', "You've hit your weekly limit", 20 * DAY), prose(19 * DAY), notice('5', "You've hit your 5-hour limit", 2 * DAY), prose(DAY)]);
  // En el borde: modificada el día anterior al inicio de la ventana; se lee (margen) y no aporta.
  await jsonl(directory, 'proyecto-b/borde.jsonl', [notice('6', "You've hit your 5-hour limit", 8 * DAY)]);
  // Antiguas: no se leen con `since`; sin `since` cuentan.
  await jsonl(directory, 'proyecto-c/vieja.jsonl', [notice('7', "You've hit your weekly limit", 30 * DAY), notice('1', "You've hit your 5-hour limit · resets 3pm", 30 * DAY)]);
  await jsonl(directory, 'proyecto-c/sin-avisos.jsonl', [prose(40 * DAY), prose(39 * DAY)]);
  await writeFile(path.join(directory, 'proyecto-c/notas.txt'), "You've hit your limit");
}

test('claudeLimitHits acotado equivale a la lectura completa, con y sin since, en frío y con caché', async t => {
  const directory = await fixture(t);
  await claudeTree(directory);
  const since = localDay(NOW - 7 * DAY), cache = new Map();
  for (const window of [since, localDay(NOW - DAY), localDay(NOW - 60 * DAY), undefined]) {
    const expected = await referenceHits(directory, { since: window });
    assert.deepEqual(await claudeLimitHits(directory, { since: window }), expected, `sin caché, since=${window}`);
    assert.deepEqual(await claudeLimitHits(directory, { since: window, cache }), expected, `caché en frío, since=${window}`);
    assert.deepEqual(await claudeLimitHits(directory, { since: window, cache }), expected, `caché caliente, since=${window}`);
  }
  const week = await referenceHits(directory, { since });
  assert.deepEqual(week.map(hit => hit.class), ['5-hour', 'weekly', 'session', 'weekly', '5-hour']);
  assert.ok((await referenceHits(directory)).length > week.length, 'la referencia sin ventana ve los avisos antiguos');
});

test('con since no se leen los archivos antiguos; la caché no relee lo que no cambió y sigue los cambios', async t => {
  const directory = await fixture(t);
  await claudeTree(directory);
  const since = localDay(NOW - 7 * DAY), cache = new Map();
  await claudeLimitHits(directory, { since, cache });
  assert.deepEqual([...cache.keys()].map(file => path.relative(directory, file)).sort(),
    ['proyecto-a/reciente.jsonl', 'proyecto-a/sub/agente.jsonl', 'proyecto-b/borde.jsonl', 'proyecto-b/larga.jsonl'], 'solo entran los archivos de la ventana');

  // Sin cambios: se sirve lo guardado (un valor centinela lo delata) y el resultado no se puede alterar desde fuera.
  const recent = path.join(directory, 'proyecto-a/reciente.jsonl'), kept = cache.get(recent).value;
  const first = await claudeLimitHits(directory, { since, cache });
  first[0].class = 'alterado';
  assert.equal(cache.get(recent).value, kept);
  assert.deepEqual(await claudeLimitHits(directory, { since, cache }), await referenceHits(directory, { since }));

  // Un archivo que crece se relee; uno nuevo entra; uno borrado sale de la caché.
  await appendFile(recent, JSON.stringify(notice('8', "You've hit your weekly limit · nuevo", 0)) + '\n');
  await jsonl(directory, 'proyecto-d/nueva.jsonl', [notice('9', "You've hit your 5-hour limit", 60000)]);
  await rm(path.join(directory, 'proyecto-b/larga.jsonl'));
  const after = await claudeLimitHits(directory, { since, cache });
  assert.deepEqual(after, await referenceHits(directory, { since }));
  assert.ok(after.some(hit => hit.text.endsWith('nuevo')) && after.some(hit => hit.sessionId === 's-9') && !after.some(hit => hit.sessionId === 's-5'));
  assert.notEqual(cache.get(recent).value, kept);
  assert.equal(cache.has(path.join(directory, 'proyecto-b/larga.jsonl')), false);

  // Mismo tamaño pero otro mtime (reescritura): también se relee.
  const edge = path.join(directory, 'proyecto-b/borde.jsonl'), text = await readFile(edge, 'utf8');
  await writeFile(edge, text.replace('5-hour', 'weekly'.padEnd(6)));
  assert.deepEqual(await claudeLimitHits(directory, { since: localDay(NOW - 60 * DAY), cache }), await referenceHits(directory, { since: localDay(NOW - 60 * DAY) }));
});

test('codexQuota con caché equivale a la lectura completa, también con empates y archivos que cambian', async t => {
  const directory = await fixture(t);
  const quota = (ago, used, extra = {}) => ({ type: 'event_msg', timestamp: stamp(ago), payload: { type: 'token_count', rate_limits: { primary: { used_percent: used, window_minutes: 300, resets_at: 1800000000 }, plan_type: 'pro', ...extra } } });
  assert.equal(await codexQuota(directory, { cache: new Map() }), null);
  await jsonl(directory, '2026/a.jsonl', [quota(DAY, 10), quota(3600000, 20), { type: 'event_msg', timestamp: stamp(0), payload: { type: 'token_count' } }, '{rota']);
  await jsonl(directory, '2026/b.jsonl', [quota(3600000, 30), quota(2 * DAY, 40), { type: 'response_item', timestamp: stamp(0), payload: { rate_limits: { primary: {} } } }]);
  await jsonl(directory, '2026/c.jsonl', [quota(5 * DAY, 50), { type: 'event_msg', payload: quota(0, 99).payload }]);
  const cache = new Map();
  const expected = await referenceQuota(directory);
  assert.equal(expected.usedPercent, 30, 'entre instantes iguales gana el último leído');
  assert.deepEqual(await codexQuota(directory), expected);
  assert.deepEqual(await codexQuota(directory, { cache }), expected);
  const warm = await codexQuota(directory, { cache });
  assert.deepEqual(warm, expected);
  warm.usedPercent = -1;
  assert.deepEqual(await codexQuota(directory, { cache }), expected, 'el resultado no comparte objeto con la caché');
  await appendFile(path.join(directory, '2026/a.jsonl'), JSON.stringify(quota(0, 77)) + '\n');
  assert.deepEqual(await codexQuota(directory, { cache }), await referenceQuota(directory));
  assert.equal((await codexQuota(directory, { cache })).usedPercent, 77);
  await rm(path.join(directory, '2026/a.jsonl'));
  assert.deepEqual(await codexQuota(directory, { cache }), expected);
});

test('limitsStatus da lo mismo con y sin caché', async t => {
  const directory = await fixture(t), claudeDir = path.join(directory, 'claude'), codexDir = path.join(directory, 'codex');
  await claudeTree(claudeDir);
  await jsonl(codexDir, 'a.jsonl', [{ type: 'event_msg', timestamp: stamp(3600000), payload: { type: 'token_count', rate_limits: { primary: { used_percent: 42, window_minutes: 300, resets_at: Math.floor((NOW + 3600000) / 1000) } } } }]);
  const plain = await limitsStatus({ codexDir, claudeDir, now: NOW }), cache = limitsCache();
  assert.deepEqual(await limitsStatus({ codexDir, claudeDir, now: NOW, cache }), plain);
  assert.deepEqual(await limitsStatus({ codexDir, claudeDir, now: NOW, cache }), plain);
  assert.ok(cache.claude.size > 0 && cache.codex.size === 1);
  assert.deepEqual(plain.providers.find(p => p.id === 'claude').notices.map(n => [n.kind, n.count]).sort(), [['5-hour', 2], ['session', 1], ['weekly', 2]]);
});
