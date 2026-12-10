// Mide el contexto por turno (input + cache read + cache write; sin output ni razonamiento) de cada sesión
// de Claude Code y OpenCode, y simula un tope con compactación automática.
// Uso: node context-curve.mjs [días=7] [salida.json]
import { createReadStream } from 'node:fs';
import { readdir, stat, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import os from 'node:os';

const days = Number(process.argv[2] ?? 7);
const out = process.argv[3];
const since = Date.now() - days * 86400000;
const CAPS = [100000, 140000, 180000];
const SUMMARY = 15000; // tamaño supuesto del resumen tras compactar

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.name.endsWith('.jsonl')) yield full;
  }
}

const sessions = []; // { engine, id, project, model, series: number[] }

async function claudeCode() {
  const root = path.join(os.homedir(), '.claude/projects');
  for await (const file of walk(root)) {
    if ((await stat(file)).mtimeMs < since) continue;
    const seen = new Set();
    const series = [];
    let model = null;
    let project = path.basename(path.dirname(file.includes('/subagents/') ? path.dirname(path.dirname(file)) : file));
    const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.includes('"usage"') || !line.includes('"assistant"')) continue;
      let row;
      try { row = JSON.parse(line); } catch { continue; }
      const msg = row.message;
      if (row.type !== 'assistant' || !msg?.usage) continue;
      if (row.timestamp && Date.parse(row.timestamp) < since) continue;
      const key = `${msg.id}:${row.requestId ?? ''}`;
      if (seen.has(key)) continue; // un mensaje en streaming aparece en varias líneas con el mismo usage
      seen.add(key);
      const u = msg.usage;
      const ctx = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
      if (ctx > 0) series.push(ctx);
      model = msg.model ?? model;
    }
    if (series.length) sessions.push({ engine: 'claude-code', id: path.basename(file, '.jsonl'), project, model, sub: file.includes('/subagents/'), series });
  }
}

function openCode() {
  const file = path.join(os.homedir(), '.local/share/opencode/opencode.db');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const dirs = new Map(db.prepare('SELECT id, directory, parent_id FROM session').all().map(r => [r.id, r]));
    const bySession = new Map();
    for (const row of db.prepare('SELECT session_id, data FROM message WHERE time_created >= ? ORDER BY time_created').iterate(since)) {
      let data;
      try { data = JSON.parse(row.data); } catch { continue; }
      if (data.role !== 'assistant' || !data.tokens) continue;
      const t = data.tokens;
      const ctx = (t.input ?? 0) + (t.cache?.read ?? 0) + (t.cache?.write ?? 0);
      if (ctx <= 0) continue;
      let s = bySession.get(row.session_id);
      if (!s) {
        const meta = dirs.get(row.session_id);
        s = { engine: 'opencode', id: row.session_id, project: meta?.directory ?? null, model: data.modelID ?? null, sub: Boolean(meta?.parent_id), series: [] };
        bySession.set(row.session_id, s);
      }
      s.series.push(ctx);
    }
    sessions.push(...bySession.values());
  } finally { db.close(); }
}

/** Simula un tope: al cruzar `cap`, compacta antes de esa llamada (lee el contexto una vez y queda base + resumen). */
function simulate(series, cap) {
  const base = Math.min(series[0], 40000);
  let offset = 0, prev = 0, total = 0, overhead = 0, compactions = 0;
  for (const ctx of series) {
    if (prev && ctx < prev * 0.6) offset = 0; // compactación o reinicio natural
    prev = ctx;
    let sim = ctx - offset;
    if (sim > cap) {
      overhead += sim; // la llamada de compactación lee el contexto entero
      compactions++;
      offset = ctx - (base + SUMMARY);
      sim = base + SUMMARY;
    }
    total += sim;
  }
  return { total: total + overhead, compactions };
}

const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) + '%' : '-');
const k = n => (n / 1000).toFixed(0) + 'k';
const M = n => (n / 1e6).toFixed(1) + 'M';
function quantile(sorted, q) { return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]; }

await claudeCode();
try { openCode(); } catch (error) { console.error('OpenCode no leído:', error.message); }

const report = { days, summary: SUMMARY, engines: {} };
for (const engine of ['claude-code', 'opencode']) {
  const list = sessions.filter(s => s.engine === engine);
  if (!list.length) continue;
  const calls = list.flatMap(s => s.series);
  const real = calls.reduce((a, b) => a + b, 0);
  const maxes = list.map(s => Math.max(...s.series)).sort((a, b) => a - b);
  const e = {
    sessions: list.length, subagents: list.filter(s => s.sub).length, calls: calls.length, contextTokens: real,
    maxPerSession: { p50: quantile(maxes, 0.5), p90: quantile(maxes, 0.9), max: maxes.at(-1) },
    above: Object.fromEntries(CAPS.map(c => [c, { sessions: maxes.filter(m => m > c).length, calls: calls.filter(x => x > c).length, tokensInCallsAbove: calls.filter(x => x > c).reduce((a, b) => a + b, 0) }])),
    caps: Object.fromEntries(CAPS.map(c => {
      let total = 0, compactions = 0;
      for (const s of list) { const r = simulate(s.series, c); total += r.total; compactions += r.compactions; }
      return [c, { total, saved: real - total, compactions }];
    })),
    top: list.map(s => ({ id: s.id, project: s.project, model: s.model, sub: s.sub, calls: s.series.length, max: Math.max(...s.series), total: s.series.reduce((a, b) => a + b, 0), series: s.series }))
      .sort((a, b) => b.total - a.total).slice(0, 12),
  };
  report.engines[engine] = e;
  console.log(`\n=== ${engine} · últimos ${days} días ===`);
  console.log(`sesiones ${e.sessions} (subagentes ${e.subagents}) · llamadas ${e.calls} · contexto leído ${M(real)}`);
  console.log(`contexto máximo por sesión: mediana ${k(e.maxPerSession.p50)} · p90 ${k(e.maxPerSession.p90)} · máx ${k(e.maxPerSession.max)}`);
  for (const c of CAPS) {
    const a = e.above[c], s = e.caps[c];
    console.log(`tope ${k(c)}: ${a.sessions} sesiones lo pasan · ${pct(a.calls, e.calls)} de las llamadas · ${pct(a.tokensInCallsAbove, real)} del contexto en llamadas sobre el tope → con compactación: ${M(s.total)} (ahorro ${pct(s.saved, real)}, ${s.compactions} compactaciones)`);
  }
  console.log('sesiones que más contexto leyeron:');
  for (const t of e.top.slice(0, 8)) console.log(`  ${M(t.total)} · ${t.calls} turnos · máx ${k(t.max)} · ${t.model ?? '?'} · ${(t.project ?? '').slice(-45)}${t.sub ? ' (sub)' : ''}`);
}
if (out) await writeFile(out, JSON.stringify(report));
