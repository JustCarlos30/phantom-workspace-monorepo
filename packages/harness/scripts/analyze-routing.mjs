#!/usr/bin/env node
// Informe del ruteo de modelos por TAREA (no por run): por carril, modelo inicial y modelo final.
// Solo lectura sobre el almacén de Phantom. La agregación son funciones puras exportadas; main hace la E/S.
import path from 'node:path';
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { Store } from '../src/store.mjs';
import { phantomRecords, loadPriceTable } from '../src/ledger.mjs';

const tokenClasses = ['input', 'output', 'cacheRead', 'cacheWrite', 'reasoning'];
const sum = values => values.reduce((total, value) => total + value, 0);
const mean = values => values.length ? sum(values) / values.length : null;

/** Intervalo de Wilson para una proporción k/n (z = 1.96 para 95%). Devuelve null sin muestra. */
export function wilson(k, n, z = 1.96) {
  if (!Number.isInteger(n) || n < 1 || !Number.isInteger(k) || k < 0 || k > n) return null;
  const p = k / n, z2 = z * z, denominator = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denominator;
  const half = z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n)) / denominator;
  return { low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

/**
 * Vista de una tarea. `entry`: { taskId, lane, status, contractModel, runs: [run] } con runs del más antiguo al más
 * reciente y cada run { requestedModel, finalModel, rung, repairs, escalations, models, tokens, listCost, durationMs }.
 * Los runs anteriores al ruteo (sin finalModel ni models) cuentan como sin escalado y con modelo final = pedido.
 */
export function taskView(entry) {
  const runs = entry.runs ?? [];
  const first = runs[0], last = runs.at(-1);
  const initial = first?.requestedModel ?? entry.contractModel ?? null;
  const final = last?.finalModel ?? last?.requestedModel ?? initial;
  const legacy = runs.some(run => run.finalModel == null && !Array.isArray(run.models));
  const tokens = Object.fromEntries(tokenClasses.map(key => [key, sum(runs.map(run => run.tokens?.[key] ?? 0))]));
  // Un run con tokens y sin costo (precio ausente o caché sin tarifa) deja el costo de la tarea en null.
  const unpriced = runs.some(run => sum(tokenClasses.map(key => run.tokens?.[key] ?? 0)) > 0 && typeof run.listCost !== 'number');
  const repairKnown = runs.filter(run => Number.isFinite(run.repairs));
  const durations = runs.map(run => run.durationMs);
  return {
    taskId: entry.taskId, lane: entry.lane ?? null, initial, final, legacy,
    accepted: entry.status === 'completed',
    escalated: runs.some(run => (run.escalations ?? 0) > 0),
    finalRung: last?.rung ?? 0,
    repairs: repairKnown.length ? sum(repairKnown.map(run => run.repairs)) : null,
    tokens, listCost: unpriced ? null : sum(runs.map(run => run.listCost ?? 0)),
    wallMs: durations.length && durations.every(Number.isFinite) ? sum(durations) : null,
    denied: entry.denied ?? [], judgeRejections: entry.judgeRejections ?? 0,
  };
}

/** Agrupa por (carril, modelo inicial, modelo final). Tareas sin runs se cuentan aparte y no entran en ningún grupo. */
export function summarizeRouting(entries) {
  const groups = new Map();
  let withoutRuns = 0, legacyTasks = 0;
  for (const entry of entries) {
    if (!entry.runs?.length) { withoutRuns++; continue; }
    const view = taskView(entry);
    legacyTasks += Number(view.legacy);
    const key = JSON.stringify([view.lane, view.initial, view.final]);
    if (!groups.has(key)) groups.set(key, { lane: view.lane, initialModel: view.initial, finalModel: view.final, views: [] });
    groups.get(key).views.push(view);
  }
  const rows = [...groups.values()].map(({ lane, initialModel, finalModel, views }) => {
    const accepted = views.filter(view => view.accepted).length;
    const escalated = views.filter(view => view.escalated);
    const escalatedByRung = {}, deniedByReason = {};
    for (const view of escalated) escalatedByRung[view.finalRung] = (escalatedByRung[view.finalRung] ?? 0) + 1;
    for (const view of views) for (const reason of view.denied) deniedByReason[reason] = (deniedByReason[reason] ?? 0) + 1;
    const unpricedTasks = views.filter(view => view.listCost === null).length;
    // Costo total sin ninguna tarea sin precio; con alguna, null y `unpricedTasks` lo explica.
    const listCost = unpricedTasks ? null : sum(views.map(view => view.listCost));
    const repairs = views.filter(view => view.repairs !== null).map(view => view.repairs);
    const wall = views.filter(view => view.wallMs !== null).map(view => view.wallMs);
    return {
      lane, initialModel, finalModel, tasks: views.length, legacyTasks: views.filter(view => view.legacy).length,
      accepted, acceptanceRate: accepted / views.length, acceptanceWilson95: wilson(accepted, views.length),
      meanRepairs: mean(repairs), tasksWithRepairData: repairs.length,
      escalatedTasks: escalated.length, escalatedByRung, deniedByReason, judgeRejections: sum(views.map(view => view.judgeRejections)),
      tokens: Object.fromEntries(tokenClasses.map(key => [key, sum(views.map(view => view.tokens[key]))])),
      listCost, unpricedTasks, costPerAccepted: listCost !== null && accepted ? listCost / accepted : null,
      meanWallMs: mean(wall), tasksWithWallTime: wall.length,
    };
  }).sort((a, b) => [a.lane, a.initialModel, a.finalModel].map(String).join('\0').localeCompare([b.lane, b.initialModel, b.finalModel].map(String).join('\0')));
  return { groups: rows, totals: { tasks: sum(rows.map(row => row.tasks)), legacyTasks, tasksWithoutRuns: withoutRuns } };
}

const inside = (workspace, project) => {
  if (project == null) return false;
  const relative = path.relative(workspace, path.resolve(project));
  return relative === '' || relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};

/** Lee el almacén (solo lectura) y arma las entradas por tarea. `prices` es el Map de priceTable o undefined. */
export function collectEntries(store, { prices, since, workspace } = {}) {
  const records = new Map(phantomRecords(store, prices ? { prices } : {}).map(record => [record.sessionId, record]));
  const entries = [];
  for (const task of store.list()) {
    const runs = store.db.prepare('SELECT document FROM runs WHERE task_id=? ORDER BY rowid').all(task.id).map(row => JSON.parse(row.document));
    const rows = runs.map(run => {
      const record = records.get(run.id);
      return {
        id: run.id, status: run.status, requestedModel: run.requestedModel ?? null, finalModel: run.finalModel ?? null,
        rung: run.rung ?? 0, repairs: run.repairs ?? null, escalations: run.escalations ?? 0, models: run.models ?? null,
        tokens: record?.tokens, listCost: prices ? record?.listCost ?? null : null, durationMs: record?.durationMs ?? null,
        day: record?.day ?? null, project: record?.project ?? null,
      };
    });
    if (since && rows.length && !(rows[0].day >= since)) continue;
    if (workspace && rows.length && !inside(workspace, rows[0].project)) continue;
    if (workspace && !rows.length) continue;
    const events = rows.length ? store.events(task.id) : [];
    entries.push({
      taskId: task.id, lane: task.contract?.lane ?? null, status: task.status, contractModel: task.contract?.model ?? null, runs: rows,
      denied: events.filter(event => event.type === 'model.escalation_denied').map(event => event.data?.reason ?? 'desconocido'),
      judgeRejections: events.filter(event => event.type === 'judge.verdict' && event.data?.passed === false).length,
    });
  }
  return entries;
}

const pct = value => value === null ? 'n/d' : `${(value * 100).toFixed(1)}%`;
const usd = value => value === null ? 'n/d' : `$${value.toFixed(4)}`;
const short = value => value >= 1e6 ? `${Number((value / 1e6).toFixed(1))}M` : value >= 1e3 ? `${Number((value / 1e3).toFixed(1))}k` : String(value);

export function formatReport(report) {
  const lines = [];
  for (const row of report.groups) {
    const ci = row.acceptanceWilson95 ? `[${pct(row.acceptanceWilson95.low)}, ${pct(row.acceptanceWilson95.high)}]` : 'n/d';
    lines.push(`${row.lane ?? '(sin carril)'}  ${row.initialModel ?? 'n/d'} -> ${row.finalModel ?? 'n/d'}`);
    lines.push(`  tareas ${row.tasks} (antiguas sin ruteo: ${row.legacyTasks}); aceptadas ${row.accepted} (${pct(row.acceptanceRate)}, Wilson 95% ${ci})`);
    lines.push(`  reparaciones medias ${row.meanRepairs === null ? 'n/d' : row.meanRepairs.toFixed(2)}; escaladas ${row.escalatedTasks} por peldaño final ${JSON.stringify(row.escalatedByRung)}; denegados ${JSON.stringify(row.deniedByReason)}; rechazos del judge ${row.judgeRejections}`);
    lines.push(`  tokens ${tokenClasses.map(key => `${key} ${short(row.tokens[key])}`).join(', ')}`);
    lines.push(`  costo de lista ${usd(row.listCost)}${row.unpricedTasks ? ` (${row.unpricedTasks} tareas sin precio completo)` : ''}; por tarea aceptada ${usd(row.costPerAccepted)}; reloj medio ${row.meanWallMs === null ? 'n/d' : `${(row.meanWallMs / 1000).toFixed(1)} s`}`);
  }
  const { totals } = report;
  lines.push(`Total: ${totals.tasks} tareas; ${totals.legacyTasks} anteriores al ruteo (sin finalModel/models: tratadas como sin escalado y con modelo final = pedido); ${totals.tasksWithoutRuns} sin runs omitidas.`);
  return lines.join('\n');
}

export async function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({ args: argv, options: {
    data: { type: 'string' }, models: { type: 'string' }, workspace: { type: 'string' }, since: { type: 'string' }, json: { type: 'boolean' },
  } });
  if (values.since !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(values.since)) throw new Error('--since debe ser YYYY-MM-DD');
  const data = path.resolve(values.data ?? process.env.PHANTOM_HOME ?? path.join(process.env.XDG_STATE_HOME ?? path.join(homedir(), '.local/state'), 'phantom'));
  const workspace = values.workspace ? path.resolve(values.workspace) : undefined;
  const prices = values.models !== undefined ? await loadPriceTable(path.resolve(values.models))
    : workspace ? await loadPriceTable(path.join(workspace, 'phantom.models.json'), { optional: true }) : null;
  const store = new Store(path.join(data, 'phantom.sqlite'), { readOnly: true });
  try {
    const report = summarizeRouting(collectEntries(store, { prices: prices ?? undefined, since: values.since, workspace }));
    console.log(values.json ? JSON.stringify({ priced: prices !== null, ...report }, null, 2) : formatReport(report));
  } finally { store.close(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(`Phantom: ${error.message}`); process.exitCode = 1; });
}
