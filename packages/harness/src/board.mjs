import path from 'node:path';
import { waitingTasks } from './waiting.mjs';

const localDay = value => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const known = value => typeof value === 'number' && Number.isFinite(value);
const sum = values => values.reduce((total, value) => total + value, 0);
const median = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
/** Sum of the values that exist; null when none exists (absent is not zero). */
const spentOf = runs => {
  const values = runs.map(run => run.tokensSpent).filter(known);
  return values.length ? sum(values) : null;
};

const limitClass = text => /5-hour/i.test(text) ? '5-hour' : /weekly/i.test(text) ? 'weekly' : /session/i.test(text) ? 'session' : null;

/** Cause of a failed/blocked run, from its reason; wrappers are classified by the inner reason. */
export function classifyBlock(reason) {
  let text = typeof reason === 'string' ? reason : '';
  for (let depth = 0; depth < 5; depth++) {
    const child = /^Hijo [^:]*:\s*/.exec(text);
    const independent = /^continue-independent:[\s\S]*?\(failed:\s*([\s\S]*?)\)?\s*$/.exec(text);
    if (child) text = text.slice(child[0].length);
    else if (independent) text = independent[1];
    else break;
  }
  if (/judge_/.test(text)) return 'judge';
  if (/5-hour limit|weekly limit|session limit|rate_limit|OpenCode (GET|POST)|claude_code_error|El motor reportó un error|fetch failed/i.test(text)) return 'provider';
  if (/Presupuesto/.test(text)) return 'budget';
  if (/EISDIR|El verificador no terminó de forma controlada|process_guard/.test(text)) return 'harness';
  if (/PHANTOM_GATE_REFUSED|Check inicial no ejecutable|regresión previa|unauthorized_request|admisi[oó]n|no acreditan pruebas suficientes|comprobaciones iniciales modificaron|checks modificaron el artefacto|git_dirty/i.test(text)) return 'contract';
  if (/Verificación fallida|No hay un cambio atribuible|verificación conjunta falló/i.test(text)) return 'work';
  // Incluye los motivos que deja `phantom recover` (store.finishRecovery / abandonRecovery).
  if (/recovery|recuperaci[oó]n|controlador (perdido|muerto|interrumpido)|controlador.*perdid|workspace desaparecido/i.test(text)) return 'interrupted';
  return 'unknown';
}

const phaseName = name => /^agent_round_\d+$/.test(name) ? 'agent' : /^verification_\d+$/.test(name) ? 'verification' : name;
const workspaceOf = (run, task) => run.workspace ?? (typeof task?.project === 'string' ? task.project : task?.contract?.workspace ?? null);
const inside = (root, project) => {
  if (!project) return false;
  const relative = path.relative(root, path.resolve(project));
  return relative === '' || relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};

/**
 * Pure summary. tasks/runs: documents already read, or null when the store is absent.
 * claudeHits: result of claudeLimitHits or null; codexQuota: result of codexQuota or null.
 */
export function board({ tasks = null, runs = null, since, workspace = null, claudeHits = null, codexQuota = null, now = Date.now() } = {}) {
  const root = workspace ? path.resolve(workspace) : null;
  const byTask = new Map((tasks ?? []).map(task => [task.id, task]));
  let selected = null;
  if (runs) {
    selected = runs.filter(run => {
      const day = localDay(run.startedAt);
      if (since && (!day || day < since)) return false;
      return !root || inside(root, workspaceOf(run, byTask.get(run.taskId)));
    });
  }
  const result = { since: since ?? null, workspace: root, budget: null, blocks: null, phases: null, objectives: null, limits: null, unclosed: null };

  if (selected && tasks) {
    const grouped = new Map();
    for (const run of selected) {
      if (!grouped.has(run.taskId)) grouped.set(run.taskId, []);
      grouped.get(run.taskId).push(run);
    }
    const perTask = [...grouped].map(([taskId, taskRuns]) => {
      const task = byTask.get(taskId);
      const maxTokens = task?.contract?.budget?.maxTokens ?? null;
      const spent = spentOf(taskRuns);
      return { taskId, maxTokens: known(maxTokens) ? maxTokens : null, spent, ratio: known(maxTokens) && maxTokens > 0 && spent !== null ? spent / maxTokens : null };
    });
    const ratios = perTask.map(item => item.ratio).filter(known);
    result.budget = { tasks: perTask, aggregate: {
      tasks: perTask.length, medianRatio: median(ratios), over80: ratios.filter(ratio => ratio > 0.8).length, noData: perTask.length - ratios.length,
    } };

    const causes = {};
    for (const run of selected) {
      if (run.status !== 'failed' && run.status !== 'blocked') continue;
      const cause = typeof run.cause === 'string' && run.cause ? run.cause : classifyBlock(run.reason);
      const entry = causes[cause] ??= { runs: 0, tokens: null, unknownTokens: 0, runIds: [] };
      entry.runs++; entry.runIds.push(run.id);
      if (known(run.tokensSpent)) entry.tokens = (entry.tokens ?? 0) + run.tokensSpent; else entry.unknownTokens++;
    }
    result.blocks = { total: sum(Object.values(causes).map(entry => entry.runs)), causes };

    const phases = {};
    let withTimings = 0;
    for (const run of selected) {
      if (!Array.isArray(run.timings?.phases)) continue;
      withTimings++;
      for (const phase of run.timings.phases) {
        if (typeof phase?.name !== 'string' || !known(phase.durationMs)) continue;
        (phases[phaseName(phase.name)] ??= []).push(phase.durationMs);
      }
    }
    result.phases = { runsWithTimings: withTimings, runsWithoutTimings: selected.length - withTimings,
      byName: Object.fromEntries(Object.entries(phases).map(([name, values]) => [name, { count: values.length, totalMs: sum(values), medianMs: median(values) }])) };

    // Una tarea superseded y su sucesora son un solo objetivo, identificado por la sucesora final.
    const finalOf = taskId => {
      const seen = new Set();
      let task = byTask.get(taskId);
      while (task?.status === 'superseded' && task.supersededBy && byTask.has(task.supersededBy) && !seen.has(task.id)) { seen.add(task.id); task = byTask.get(task.supersededBy); }
      return task?.id ?? taskId;
    };
    const merged = new Map();
    for (const [taskId, taskRuns] of grouped) {
      const key = finalOf(taskId);
      if (!merged.has(key)) merged.set(key, []);
      merged.get(key).push(...taskRuns);
    }
    const objectives = [...merged].map(([taskId, taskRuns]) => ({ taskId, attempts: taskRuns.length, tokens: spentOf(taskRuns),
      unknownTokenRuns: taskRuns.filter(run => !known(run.tokensSpent)).length, completed: byTask.get(taskId)?.status === 'completed' }));
    const achieved = objectives.filter(item => item.completed);
    const achievedTokens = achieved.map(item => item.tokens).filter(known);
    const neverTokens = objectives.filter(item => !item.completed).map(item => item.tokens).filter(known);
    result.objectives = { objectives, aggregate: {
      objectives: objectives.length, achieved: achieved.length, achievedAfterRetry: achieved.filter(item => item.attempts > 1).length,
      tokensPerAchieved: achievedTokens.length ? sum(achievedTokens) / achievedTokens.length : null,
      tokensInNeverAchieved: neverTokens.length ? sum(neverTokens) : null,
    } };
  }

  if (tasks) {
    const inScope = root ? tasks.filter(task => inside(root, typeof task.project === 'string' ? task.project : task.contract?.workspace)) : tasks;
    const tally = { total: 0, byRisk: {}, byMode: {}, live: 0 };
    for (const task of inScope) {
      if (task.contract?.lane === 'live') { tally.live++; continue; }
      tally.total++;
      const c = task.contract?.classification;
      tally.byRisk[c?.risk ?? 'unclassified'] = (tally.byRisk[c?.risk ?? 'unclassified'] ?? 0) + 1;
      tally.byMode[c?.mode ?? 'unclassified'] = (tally.byMode[c?.mode ?? 'unclassified'] ?? 0) + 1;
    }
    result.classification = tally;
    const DAY = 86400000;
    const projectName = task => {
      const common = task.project?.commonDir;
      if (typeof common === 'string' && common) return path.basename(common).endsWith('.git') ? path.basename(path.dirname(common)) : path.basename(common);
      const ws = task.contract?.workspace;
      return typeof ws === 'string' && ws ? path.basename(ws) : '?';
    };
    const byStatus = { blocked: { count: 0, maxDays: 0 }, ready: { count: 0, maxDays: 0 }, recovering: { count: 0, maxDays: 0 } };
    const old = [];
    for (const task of inScope) {
      if (!byStatus[task.status]) continue;
      const stamp = Date.parse(task.updatedAt ?? task.createdAt);
      if (Number.isNaN(stamp) || now - stamp < DAY) continue;
      const days = Math.floor((now - stamp) / DAY);
      byStatus[task.status].count++;
      byStatus[task.status].maxDays = Math.max(byStatus[task.status].maxDays, days);
      old.push({ id: task.id, status: task.status, days, project: projectName(task), goal: task.contract?.goal ?? null });
    }
    old.sort((a, b) => b.days - a.days);
    const counts = {};
    for (const item of old) counts[item.project] = (counts[item.project] ?? 0) + 1;
    result.unclosed = { minDays: 1, total: old.length, byStatus,
      byProject: Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1])), tasks: old };
  } else result.classification = null;

  const claudeAvailable = selected !== null || claudeHits !== null;
  if (claudeAvailable || codexQuota) {
    let claude = null;
    if (claudeAvailable) {
      const classes = {};
      const add = (kind, at, text, from, resetsAt = null) => {
        const entry = classes[kind] ??= { count: 0, fromRuns: 0, fromTranscripts: 0, last: null, resetsAt: null, active: null };
        entry.count++; entry[from]++;
        if (at && (!entry.last || at > entry.last.at)) { entry.last = { at, text }; entry.resetsAt = resetsAt ?? null; }
        else if (resetsAt && !entry.resetsAt) entry.resetsAt = resetsAt;
      };
      for (const run of selected ?? []) {
        if (run.status !== 'failed' && run.status !== 'blocked') continue;
        const kind = limitClass(String(run.reason ?? '').match(/(5-hour|weekly|session) limit/i)?.[0] ?? '');
        if (kind) add(kind, run.endedAt ?? run.startedAt, run.reason, 'fromRuns');
      }
      for (const hit of claudeHits ?? []) add(hit.class ?? 'other', hit.at, hit.text, 'fromTranscripts', hit.resetsAt);
      for (const entry of Object.values(classes)) {
        const reset = entry.resetsAt ? new Date(entry.resetsAt).getTime() : NaN;
        entry.active = Number.isNaN(reset) ? null : reset > now;
      }
      claude = { note: 'avisos observados; Claude no publica porcentaje de cuota local', transcripts: claudeHits !== null, runs: selected !== null, classes };
    }
    result.limits = { codex: codexQuota ?? null, claude };
  }
  if (tasks) {
    const list = waitingTasks(root ? tasks.filter(task => inside(root, typeof task.project === 'string' ? task.project : task.contract?.workspace)) : tasks, now);
    result.limits ??= { codex: null, claude: null };
    result.limits.waiting = { tasks: list, due: list.filter(item => item.due === true).length, nextResetAt: list.find(item => item.resetsAt)?.resetsAt ?? null };
  }
  return result;
}

const short = value => value == null ? 'n/d' : value >= 1e6 ? `${Number((value / 1e6).toFixed(1))}M` : value >= 1e3 ? `${Number((value / 1e3).toFixed(1))}k` : String(Math.round(value));
const seconds = ms => `${(ms / 1000).toFixed(1)}s`;

export function renderBoard(data) {
  const lines = [];
  const section = (title, value, body) => { lines.push(`# ${title}`); if (value === null) lines.push('  (fuente ausente)'); else body(value); };
  section('Presupuesto', data.budget, ({ aggregate: a }) => lines.push(
    `  tareas ${a.tasks}; mediana gasto/presupuesto ${a.medianRatio === null ? 'n/d' : a.medianRatio.toFixed(2)}; >0.8: ${a.over80}; sin dato: ${a.noData}`));
  section('Bloqueos', data.blocks, ({ total, causes }) => {
    lines.push(`  fallidos/bloqueados: ${total}`);
    for (const [cause, entry] of Object.entries(causes)) lines.push(`  ${cause}: ${entry.runs} runs, ${short(entry.tokens)} tokens${entry.unknownTokens ? ` (+${entry.unknownTokens} sin dato)` : ''}`);
  });
  section('Fases', data.phases, ({ byName, runsWithTimings }) => {
    lines.push(`  runs con tiempos: ${runsWithTimings}`);
    for (const [name, entry] of Object.entries(byName)) lines.push(`  ${name}: total ${seconds(entry.totalMs)}, mediana ${seconds(entry.medianMs)} (${entry.count})`);
  });
  section('Objetivos', data.objectives, ({ aggregate: a }) => lines.push(
    `  objetivos ${a.objectives}; logrados ${a.achieved}; tras más de un intento ${a.achievedAfterRetry}; tokens por logrado ${short(a.tokensPerAchieved)}; tokens en nunca logrados ${short(a.tokensInNeverAchieved)}`));
  section('Sin cerrar', data.unclosed ?? null, ({ minDays, total, byStatus: s, byProject }) => lines.push(
    `  más de ${minDays} día: ${total}; bloqueadas ${s.blocked.count} (hasta ${s.blocked.maxDays} días); sin correr ${s.ready.count}; en recuperación ${s.recovering.count}`,
    `  por proyecto: ${Object.entries(byProject).map(([name, n]) => `${name} ${n}`).join('; ') || 'ninguno'}`));
  section('Clasificación', data.classification ?? null, ({ total, byRisk, byMode, live }) => {
    const list = counts => Object.entries(counts).map(([key, n]) => `${key} ${n}`).join('; ') || 'ninguna';
    lines.push(`  tareas ${total}; live (aparte) ${live}`, `  por riesgo: ${list(byRisk)}`, `  por modo: ${list(byMode)}`);
  });
  section('Límites', data.limits, ({ codex, claude, waiting }) => {
    if (waiting) lines.push(`  En espera por límite: ${waiting.tasks.length}; vencidas ${waiting.due}; próximo reinicio ${waiting.nextResetAt ?? 'n/d'}`);
    lines.push(codex ? `  Codex: ${codex.usedPercent}% usado; ventana ${codex.windowMinutes} min; reinicio ${codex.resetsAt ?? 'desconocido'}` : '  Codex: sin dato');
    if (!claude) lines.push('  Claude: sin dato');
    else {
      const entries = Object.entries(claude.classes);
      lines.push(`  Claude (avisos observados, sin porcentaje de cuota): ${entries.length ? '' : 'ninguno'}`.trimEnd());
      for (const [kind, entry] of entries) lines.push(`    ${kind}: ${entry.count}${entry.last ? `; último ${entry.last.at}: ${String(entry.last.text).slice(0, 160)}` : ''}; reinicio ${entry.resetsAt ?? 'n/d'}; activo ${entry.active === null ? 'n/d' : entry.active ? 'sí' : 'no'}`);
    }
  });
  return lines.join('\n');
}
