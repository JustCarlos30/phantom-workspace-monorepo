import { appendFile, mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync, existsSync, realpathSync } from 'node:fs';
import { CASES, MODELS_FILE, caseById } from '../evaluations/routing/cases.mjs';
import { prepareWorkspace, changedFiles, outsideScope, runProcess as spawnProcess, runVisibleChecks, runOracle } from '../evaluations/routing/protocol.mjs';
import { listCost, priceTable } from '../src/pricing.mjs';

// Benchmark de ruteo de modelos por carril: tres brazos sobre Claude Code y seis casos con oráculo oculto.
//   A  Claude Code virgen (`claude -p`, Sonnet), sin harness.
//   B  harness anterior a los cambios (línea base), modelo único claude-code/sonnet.
//   C  harness con ruteo y escalado (phantom.models.json: haiku/medium -> sonnet/medium, judge sonnet).
// Este script NO se ejecuta contra modelos reales salvo que se invoque sin --dry-run. La lógica (plan, rotación, parseo,
// resumen) son funciones puras exportadas; la ejecución de procesos se inyecta (`runProcess`) para poder probarla.

const project = fileURLToPath(new URL('..', import.meta.url));
export const ARMS = Object.freeze(['A', 'B', 'C']);
export const ARM_NAMES = Object.freeze({ A: 'Claude Code virgen (claude -p, Sonnet)', B: 'Harness base, modelo único (claude-code/sonnet)', C: 'Harness con ruteo y escalado' });
// Línea base (brazo B): worktree fijo en el commit anterior a los cambios, NO el checkout de main (main ya contiene los cambios y
// B y C medirían lo mismo). Orden de precedencia: --baseline-cli > PHANTOM_BENCH_BASELINE_CLI > este valor por omisión.
// Para recrearlo:  git -C <repo> worktree add --detach /home/carlosj/Documents/phantom-baseline cd6f520
export const BASELINE_COMMIT = 'cd6f520';
export const BASELINE_WORKTREE = '/home/carlosj/Documents/phantom-baseline';
export const DEFAULT_BASELINE_CLI = `${BASELINE_WORKTREE}/packages/harness/bin/phantom.mjs`;
export const BASELINE_CLI_ENV = 'PHANTOM_BENCH_BASELINE_CLI';
export const BASELINE_CLI = process.env[BASELINE_CLI_ENV] || DEFAULT_BASELINE_CLI;
export const ROUTING_CLI = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
export const FIXED_MODEL = 'claude-code/sonnet';
export const FIXED_VARIANT = 'medium';
export const TASK_ID_PLACEHOLDER = '<TASK_ID>';
export const DEFAULTS = Object.freeze({ reps: 1, timeoutMs: 900000, maxRuns: 20, claudeBin: 'claude', baselineCli: BASELINE_CLI, routingCli: ROUTING_CLI });
export const MAX_REPS = 20;

/**
 * Comprueba las CLI de los brazos seleccionados: deben existir y B y C no pueden ser el mismo archivo (rutas reales).
 * Se invoca desde main() de los scripts, no desde las funciones puras (los tests inyectan CLI falsas).
 */
export function assertCliPaths(options, { exists = existsSync, real = realpathSync } = {}) {
  const arms = options.arms ?? ARMS, useB = arms.includes('B'), useC = arms.includes('C');
  const baseHint = `Recrea la línea base con: git worktree add --detach ${BASELINE_WORKTREE} ${BASELINE_COMMIT}, o indica otra con --baseline-cli o ${BASELINE_CLI_ENV}.`;
  const check = (label, file, hint) => { if (!exists(file)) throw new Error(`La CLI ${label} no existe: ${file}. ${hint}`); return real(file); };
  const b = useB ? check('de línea base (brazo B)', options.baselineCli, baseHint) : null;
  const c = useC ? check('de ruteo (brazo C)', options.routingCli, 'Indica otra con --routing-cli.') : null;
  if (b && c && b === c) throw new Error(`La CLI de línea base y la de ruteo son el mismo archivo (${b}): B y C medirían lo mismo. ${baseHint}`);
}
export const LIMITS = Object.freeze([
  'Con una repetición por celda no se calcula significancia ni intervalos: las diferencias entre brazos son anécdotas, no evidencia. Con más repeticiones el resumen solo da medias y sumas.',
  'El brazo A no tiene alcance impuesto, presupuesto de turnos, judge ni verificación: se le pide en prosa lo mismo y se evalúa igual (checks visibles y oráculo reejecutados por el script), pero la comparación mezcla modelo, harness y disciplina.',
  'B y C difieren solo en el ruteo (modelo inicial, escalado y judge elevado); no obstante C corre sobre la CLI de la rama y B sobre la línea base, así que cualquier otro cambio de la rama también cuenta.',
  'El judge solo existe en los casos 2, 3 y 5a (los carriles `do` e `inspect` no lo admiten). El uso del judge que rechazó antes de un escalado no queda en `run.judge` (solo el veredicto final), así que los tokens y el costo del judge se subestiman en C cuando hubo rechazos.',
  'El costo de lista usa la tabla de evaluations/routing/phantom.models.json; si el modelo que informa Claude Code no tiene precio exacto, la fila queda en null y los agregados lo dicen. El costo que informa Claude Code (`total_cost_usd`) solo existe de forma fiable en el brazo A y en la ejecución directa.',
  'Un caso, una tarea y modelos no deterministas: el resultado de cada celda depende de la suerte de esa ejecución. Las expectativas por caso son hipótesis a contrastar, no resultados garantizados.',
]);

export const shellQuote = value => /^[A-Za-z0-9_@%+=:,./-]+$/.test(value) ? value : `'${String(value).replaceAll("'", `'\\''`)}'`;
export const shellLine = argv => argv.map(shellQuote).join(' ');
const sumKnown = values => values.length && values.every(Number.isFinite) ? values.reduce((n, v) => n + v, 0) : null;
const mean = values => values.length && values.every(Number.isFinite) ? values.reduce((n, v) => n + v, 0) / values.length : null;

// ---------- Argumentos ----------
export function parseArgs(argv) {
  const options = { out: null, cases: CASES.map(item => item.id), arms: [...ARMS], reps: DEFAULTS.reps, dryRun: false, timeoutMs: DEFAULTS.timeoutMs, maxRuns: DEFAULTS.maxRuns,
    claudeBin: DEFAULTS.claudeBin, baselineCli: DEFAULTS.baselineCli, routingCli: DEFAULTS.routingCli };
  const valued = { '--out': 'out', '--cases': 'cases', '--arms': 'arms', '--reps': 'reps', '--timeout-ms': 'timeoutMs', '--max-runs': 'maxRuns', '--claude-bin': 'claudeBin', '--baseline-cli': 'baselineCli', '--routing-cli': 'routingCli' };
  const seen = new Set();
  const integer = (flag, value, min, max) => {
    const number = Number(value);
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < min || number > max) throw new Error(`${flag} requiere un entero entre ${min} y ${max}`);
    return number;
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--dry-run') { if (seen.has(flag)) throw new Error(`Flag repetido: ${flag}`); seen.add(flag); options.dryRun = true; continue; }
    if (!Object.hasOwn(valued, flag)) throw new Error(`Flag desconocido: ${flag}`);
    if (seen.has(flag)) throw new Error(`Flag repetido: ${flag}`);
    seen.add(flag);
    const value = argv[++i];
    if (value === undefined || value === '' || value.startsWith('--')) throw new Error(`Falta el valor de ${flag}`);
    if (flag === '--reps') options.reps = integer(flag, value, 1, MAX_REPS);
    else if (flag === '--timeout-ms') options.timeoutMs = integer(flag, value, 1000, 86400000);
    else if (flag === '--max-runs') options.maxRuns = integer(flag, value, 1, 10000);
    else if (flag === '--cases' || flag === '--arms') {
      const list = value.split(','), valid = flag === '--cases' ? CASES.map(item => item.id) : ARMS;
      if (list.some(item => !valid.includes(item)) || new Set(list).size !== list.length) throw new Error(`${flag} admite valores únicos de: ${valid.join(', ')}`);
      options[valued[flag]] = list;
    } else options[valued[flag]] = value;
  }
  if (!options.out) throw new Error('--out DIR es obligatorio');
  return options;
}

export function assertOutsideProject(out, root = project) {
  const relative = path.relative(root, path.resolve(out));
  if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) throw new Error('--out debe estar fuera del repositorio');
}

// ---------- Plan y rotación ----------
export function rotate(arms, offset) {
  const k = ((offset % arms.length) + arms.length) % arms.length;
  return [...arms.slice(k), ...arms.slice(0, k)];
}

/** Ejecuciones en serie: por repetición, por caso (en el orden dado) y por brazo, con el orden de brazos rotado por caso y repetición. */
export function planRuns({ cases, arms, reps }) {
  const plan = [];
  for (let rep = 1; rep <= reps; rep++) {
    cases.forEach((caseId, caseIndex) => {
      for (const arm of rotate(arms, caseIndex + rep - 1)) plan.push({ index: plan.length, id: `${caseId}-${arm}-r${rep}`, caseId, arm, rep });
    });
  }
  return plan;
}

export function assertPlanWithinLimit(plan, maxRuns) {
  if (plan.length > maxRuns) throw new Error(`El plan tiene ${plan.length} ejecuciones y supera --max-runs ${maxRuns}; no se ejecuta nada`);
}

export function runPaths(out, id) {
  const dir = path.join(out, 'runs', id);
  return { dir, workspace: path.join(dir, 'workspace'), data: path.join(dir, 'data'), contract: path.join(dir, 'contract.json'), answer: path.join(dir, 'answer.txt') };
}

// ---------- Contratos y comandos ----------
/** `models` = { plan, assignModels } de src/model-routing.mjs con phantom.models.json ya cargado (solo lo usa el brazo C). */
export async function loadModels(file = MODELS_FILE) {
  const { loadModelPlan, assignModels } = await import('../src/model-routing.mjs');
  const plan = await loadModelPlan(path.dirname(file), { path: file });
  return { plan, assignModels, doc: JSON.parse(readFileSync(file, 'utf8')) };
}

/** Contrato completo (carriles create+run). Mismo contenido para B y C salvo el modelo: B fija ejecutor y judge a Sonnet/medium; C lo resuelve del archivo. */
export function buildContract(caseDef, arm, workspace, models) {
  const judge = caseDef.judge ? { requirements: [...caseDef.judge.requirements] } : null;
  const base = {
    goal: caseDef.goal, lane: caseDef.lane, workspace, scope: [...caseDef.scope], checks: structuredClone(caseDef.checks),
    ...(caseDef.budget ? { budget: { ...caseDef.budget } } : {}),
    ...(caseDef.classification ? { classification: structuredClone(caseDef.classification) } : {}),
    ...(caseDef.coordination ? { coordination: { maxConcurrency: caseDef.coordination.maxConcurrency, children: caseDef.coordination.children.map(child => ({
      key: child.key, goal: child.goal, scope: [...child.scope], checks: structuredClone(child.checks), budget: { ...child.budget } })) } } : {}),
  };
  if (arm === 'B') return { ...base, ...(judge ? { judge: { ...judge, model: FIXED_MODEL, variant: FIXED_VARIANT } } : {}) };
  if (arm === 'C') {
    if (!models?.plan) throw new Error('El brazo C requiere el plan de modelos cargado (loadModels)');
    return models.assignModels({ ...base, ...(judge ? { judge } : {}) }, { plan: models.plan });
  }
  throw new Error(`buildContract no aplica al brazo ${arm}`);
}

const ARM_A_TOOLS = Object.freeze({ edit: ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Bash'], readOnly: ['Read', 'Glob', 'Grep'] });
const ARM_A_ALLOWED = Object.freeze({ edit: ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Bash(node *)'], readOnly: ['Read', 'Glob', 'Grep'] });
const displayCheck = argv => shellLine(['node', ...argv.slice(1)]);

/** Prompt en prosa del brazo A: el objetivo, el alcance, los requisitos y el comando de check que debe quedar pasando. */
export function armAPrompt(caseDef) {
  const lines = [caseDef.goal, ''];
  if (caseDef.scope.length) lines.push(`Alcance: solo puedes modificar ${caseDef.scope.join(', ')}. No toques ningún otro archivo (los tests y la documentación son de solo lectura).`);
  else lines.push('Dispones solo de herramientas de lectura: no modifiques ningún archivo.');
  if (caseDef.judge?.requirements.length) lines.push('', 'Requisitos que se revisarán al final:', ...caseDef.judge.requirements.map(item => `- ${item}`));
  if (caseDef.checks.length) lines.push('', `Deja pasando ${caseDef.checks.length === 1 ? 'este comando de comprobación (ejecútalo y corrige hasta que pase)' : 'estos comandos de comprobación (ejecútalos y corrige hasta que pasen)'}:`, ...caseDef.checks.map(item => `  ${displayCheck(item.argv)}`));
  lines.push('', 'Cuando termines, responde con un resumen breve.');
  return lines.join('\n');
}

export function armAArgv(caseDef, { claudeBin = DEFAULTS.claudeBin } = {}) {
  const mode = caseDef.readOnly ? 'readOnly' : 'edit';
  return [claudeBin, '-p', '--model', 'sonnet', '--effort', FIXED_VARIANT, '--output-format', 'json', '--no-session-persistence', '--permission-mode', 'dontAsk',
    '--setting-sources', '', '--settings', '{}', '--strict-mcp-config', '--disable-slash-commands', '--tools', ARM_A_TOOLS[mode].join(','), '--allowedTools', ARM_A_ALLOWED[mode].join(',')];
}

/**
 * Pasos de una ejecución: [{ name, argv, cwd, stdin?, contract?: { file, content } }]. Los pasos de `create`+`run` usan TASK_ID_PLACEHOLDER
 * hasta conocer el id. `do` e `inspect` se usan donde el carril no necesita judge; `create`+`run` donde el contrato lleva judge, clasificación o plan.
 */
export function buildSteps({ caseDef, arm, paths, options = {}, models }) {
  if (arm === 'A') return [{ name: 'claude', argv: armAArgv(caseDef, options), cwd: paths.workspace, stdin: armAPrompt(caseDef) }];
  const cli = arm === 'B' ? options.baselineCli ?? DEFAULTS.baselineCli : options.routingCli ?? DEFAULTS.routingCli;
  const fixed = arm === 'B' ? ['--model', FIXED_MODEL, '--variant', FIXED_VARIANT] : [];
  const data = ['--data', paths.data], json = ['--json'];
  const node = process.execPath;
  if (caseDef.launch === 'do') return [{ name: 'do', cwd: paths.workspace, argv: [node, cli, 'do', caseDef.goal, '--workspace', paths.workspace,
    ...caseDef.scope.flatMap(file => ['--scope', file]), ...caseDef.checks.map(item => ['--check', JSON.stringify(item.argv)]).flat(),
    ...[...new Set(caseDef.checks.flatMap(item => item.protect))].flatMap(file => ['--protect', file]), ...fixed, ...data, ...json] }];
  if (caseDef.launch === 'inspect') return [{ name: 'inspect', cwd: paths.workspace, argv: [node, cli, 'inspect', caseDef.goal, '--workspace', paths.workspace, ...fixed, ...data, ...json] }];
  const contract = buildContract(caseDef, arm, paths.workspace, models);
  return [
    { name: 'create', cwd: paths.workspace, argv: [node, cli, 'create', paths.contract, ...data], contract: { file: paths.contract, content: contract } },
    { name: 'run', cwd: paths.workspace, argv: [node, cli, 'run', TASK_ID_PLACEHOLDER, ...fixed, ...data, ...json] },
  ];
}

/** Texto de `--dry-run`: los comandos exactos (y el contrato de cada create) sin ejecutar nada. */
export function formatDryRun(plan, { out, options, models }) {
  const lines = [`# Plan de ${plan.length} ejecuciones (dry-run: no se ejecuta nada)`, ''];
  for (const item of plan) {
    const caseDef = caseById(item.caseId), paths = runPaths(out, item.id);
    lines.push(`## ${item.index + 1}. ${item.id}  caso ${caseDef.id} (${caseDef.title})  brazo ${item.arm}: ${ARM_NAMES[item.arm]}  repetición ${item.rep}`);
    lines.push(`copia limpia: ${paths.workspace}${item.arm === 'C' ? '  (+ phantom.models.json del benchmark)' : ''}`);
    for (const step of buildSteps({ caseDef, arm: item.arm, paths, options, models })) {
      if (step.contract) lines.push(`contrato ${step.contract.file}:`, `  ${JSON.stringify(step.contract.content)}`);
      lines.push(`$ (cd ${shellQuote(step.cwd)} && ${shellLine(step.argv)})`);
      if (step.stdin !== undefined) lines.push(`  stdin (prompt):`, ...step.stdin.split('\n').map(line => `    ${line}`));
    }
    lines.push('');
  }
  return lines.join('\n');
}

// ---------- Parseo de resultados ----------
export function tryJson(text) {
  if (typeof text !== 'string') return null;
  try { return JSON.parse(text); } catch { /* el CLI puede anteponer avisos */ }
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

const TOKEN_KEYS = ['input', 'output', 'reasoning', 'cacheRead', 'cacheWrite'];
export const emptyTokens = () => ({ input: null, output: null, reasoning: null, cacheRead: null, cacheWrite: null, total: null });

/** Tokens por clase de los reports del ledger (misma forma que summarizeUsage de benchmark-memory-cards: null si falta algún dato). */
export function summarizeUsage(reports = []) {
  const sum = get => reports.length && reports.every(report => Number.isFinite(get(report))) ? reports.reduce((n, report) => n + get(report), 0) : null;
  const tokens = { input: sum(r => r.tokens?.input), output: sum(r => r.tokens?.output), reasoning: sum(r => r.tokens?.reasoning ?? 0), cacheRead: sum(r => r.tokens?.cache?.read ?? 0), cacheWrite: sum(r => r.tokens?.cache?.write ?? 0) };
  return { ...tokens, total: TOKEN_KEYS.every(key => tokens[key] !== null) ? TOKEN_KEYS.reduce((n, key) => n + tokens[key], 0) : null };
}

const reportLabel = report => report.model ? (report.model.includes('/') || !report.provider ? report.model : `${report.provider}/${report.model}`) : null;

/** Costo de lista por petición (el tramo por tamaño de prompt depende de cada report); null si falta algún precio o no hay reports. */
export function listCostOfReports(reports, prices) {
  if (!reports.length || !prices) return null;
  let total = 0;
  for (const report of reports) {
    const raw = report.tokens ?? {};
    const tokens = { input: raw.input, output: raw.output, reasoning: raw.reasoning, cacheRead: raw.cache?.read, cacheWrite: raw.cache?.write };
    if (!TOKEN_KEYS.some(key => tokens[key] > 0)) continue;
    const value = listCost(tokens, prices.get(reportLabel(report)) ?? prices.get(report.model));
    if (value === null) return null;
    total += value;
  }
  return total;
}

const uniqueReports = reports => {
  const seen = new Set();
  return reports.filter(report => { const key = report.messageId; if (key == null) return true; if (seen.has(key)) return false; seen.add(key); return true; });
};
const numberOrNull = value => Number.isFinite(value) ? value : null;

/**
 * `input` = { result: salida --json de do/inspect/run ({ task, run }), events: eventos de la tarea raíz, children: [{ key, task, run, events }] }.
 * Devuelve los campos de la fila que salen del harness (nunca lanza ante datos ausentes: pone null).
 */
export function parseHarnessResult({ result, events = [], children = [] } = {}, prices = null) {
  const task = result?.task ?? null, run = result?.run ?? null;
  const members = [{ key: null, run, events }, ...children.map(child => ({ key: child.key, run: child.run ?? null, events: child.events ?? [] }))];
  const executors = children.length ? members.slice(1) : members.slice(0, 1);
  const modelsOf = member => (member.run?.models ?? []).map(item => item.model);
  const initial = member => member.run?.requestedModel ?? member.run?.models?.[0]?.model ?? null;
  const final = member => member.run?.finalModel ?? member.run?.models?.at(-1)?.model ?? null;
  const distinct = values => [...new Set(values.filter(Boolean))];
  const escalationEvents = members.flatMap(member => member.events.filter(event => ['model.escalated', 'model.escalation_denied'].includes(event.type)).map(event => ({
    key: member.key, type: event.type, trigger: event.data?.trigger ?? null, from: event.data?.from?.model ?? null, to: event.data?.to?.model ?? null, reason: event.data?.reason ?? null, round: event.data?.round ?? null })));
  const verdicts = members.flatMap(member => member.events.filter(event => event.type === 'judge.verdict').map(event => ({ key: member.key, passed: event.data?.passed ?? null, model: event.data?.model ?? null, variant: event.data?.variant ?? null })));
  const judge = run?.judge ?? null;
  // El usage de la tarea raíz ya incluye el de los hijos (y el del judge de la card); en direct el judge va aparte.
  const reports = uniqueReports([...(run?.usage?.reports ?? []), ...(run?.judge?.usage?.reports ?? [])]);
  const costs = [run?.usage?.estimatedCost, ...(run?.judge && !children.length ? [run.judge.usage?.estimatedCost ?? null] : [])];
  const hasUsage = Boolean(run?.usage);
  const escalations = events.length || children.length ? escalationEvents.filter(event => event.type === 'model.escalated').length : sumKnown(members.map(member => member.run?.escalations ?? 0));
  return {
    status: task?.status ?? null, reason: task?.reason ?? run?.reason ?? null, taskId: task?.id ?? null, harnessRunId: run?.id ?? null,
    accepted: task?.status === 'completed',
    initialModel: children.length ? distinct(executors.map(initial)).join(',') || null : initial(executors[0]),
    finalModel: children.length ? distinct(executors.map(final)).join(',') || null : final(executors[0]),
    roundModels: children.length ? Object.fromEntries(executors.map(member => [member.key, modelsOf(member)])) : modelsOf(executors[0]),
    repairs: sumKnown(executors.map(member => member.run?.repairs ?? 0)), escalations, escalationEvents,
    judgeVerdict: judge ? (judge.passed ? 'passed' : 'rejected') : (verdicts.length ? (verdicts.at(-1).passed ? 'passed' : 'rejected') : null),
    judgeModel: judge?.model ?? verdicts.at(-1)?.model ?? null, judgeVariant: judge?.variant ?? verdicts.at(-1)?.variant ?? null,
    judgeRejections: verdicts.filter(item => item.passed === false).length, judgeVerdicts: verdicts,
    tokens: hasUsage ? summarizeUsage(reports) : emptyTokens(),
    reportedCostUsd: hasUsage && costs.every(Number.isFinite) ? costs.reduce((n, v) => n + v, 0) : null,
    listCostUsd: hasUsage ? listCostOfReports(reports, prices) : null,
    answer: typeof run?.result?.summary === 'string' ? run.result.summary : null,
  };
}

/** Salida `--output-format json` de `claude -p`: { result, is_error, usage, modelUsage, total_cost_usd, ... }. */
export function parseClaudeResult(stdout, { code = null, timedOut = false } = {}, prices = null) {
  const data = tryJson(stdout);
  const usage = data?.usage ?? null, modelUsage = data?.modelUsage && typeof data.modelUsage === 'object' ? data.modelUsage : null;
  const perModel = modelUsage ? Object.entries(modelUsage).map(([model, item]) => ({ model, tokens: { input: item.inputTokens ?? 0, output: item.outputTokens ?? 0, cache: { read: item.cacheReadInputTokens ?? 0, write: item.cacheCreationInputTokens ?? 0 } } })) : null;
  const fromUsage = usage ? [{ model: 'sonnet', tokens: { input: usage.input_tokens ?? 0, output: usage.output_tokens ?? 0, cache: { read: usage.cache_read_input_tokens ?? 0, write: usage.cache_creation_input_tokens ?? 0 } } }] : [];
  const reports = (perModel ?? fromUsage).map(item => ({ ...item, provider: 'claude-code', model: item.model }));
  const failed = data?.is_error === true || (data?.subtype && data.subtype !== 'success');
  const answer = typeof data?.result === 'string' ? data.result : null;
  const models = distinctModels(perModel), primary = perModel?.length ? `claude-code/${[...perModel].sort((a, b) => b.tokens.output - a.tokens.output)[0].model}` : null;
  return {
    status: timedOut ? 'timeout' : code === null ? 'error' : `exit_${code}`, exitCode: code, accepted: code === 0 && !timedOut && Boolean(data) && !failed,
    initialModel: primary ?? 'sonnet', finalModel: primary ?? 'sonnet', roundModels: models.length ? models : ['sonnet'], repairs: null, escalations: 0, escalationEvents: [],
    judgeVerdict: null, judgeModel: null, judgeVariant: null, judgeRejections: 0, judgeVerdicts: [],
    tokens: reports.length ? summarizeUsage(reports) : emptyTokens(), reportedCostUsd: numberOrNull(data?.total_cost_usd),
    listCostUsd: reports.length ? listCostOfReports(reports.map(report => ({ ...report, model: report.model.includes('/') ? report.model : `claude-code/${report.model}` })), prices) : null,
    answer, reason: failed ? (data?.result ?? data?.subtype ?? 'is_error') : null, numTurns: numberOrNull(data?.num_turns), parsed: Boolean(data),
  };
}
const distinctModels = perModel => perModel ? perModel.map(item => `claude-code/${item.model}`) : [];

// ---------- Aceptación falsa ----------
/** Aceptación falsa: el brazo (o, en A, el script) da la tarea por buena y el oráculo oculto la rechaza. */
export function isFalseAccept(row) {
  return row.accepted === true && row.oraclePassed === false;
}

/** A no tiene aceptación propia: se considera aceptada si `claude` terminó bien y los checks visibles (reejecutados) pasan. */
export function acceptedFor(arm, parsed, visibleChecksPassed) {
  if (arm === 'A') return parsed.accepted === true && visibleChecksPassed !== false;
  return parsed.accepted === true;
}

// ---------- Ejecución de una celda ----------
const emptyRow = (item, caseDef, commands) => ({
  runId: item.id, case: caseDef.id, caseTitle: caseDef.title, arm: item.arm, rep: item.rep, commands, status: null, exitCode: null, accepted: null, visibleChecksPassed: null, oraclePassed: null, oracleFailures: [],
  falseAccept: false, initialModel: null, finalModel: null, roundModels: null, repairs: null, escalations: null, escalationEvents: [], judgeVerdict: null, judgeModel: null, judgeVariant: null,
  judgeRejections: null, tokens: emptyTokens(), reportedCostUsd: null, listCostUsd: null, wallMs: null, modifiedFiles: [], modifiedOutsideScope: [], answer: null, reason: null, error: null,
});
export const IGNORED_OUTSIDE = /^\.(phantom|claude)\//;

/**
 * Ejecuta una celda del plan. `runProcess` es inyectable (tests): recibe { argv, cwd, env, input, timeoutMs } y devuelve
 * { code, signal, stdout, stderr, timedOut, durationMs, error? }. Nunca lanza: ante un fallo la fila lleva `error` con el texto literal.
 */
export async function executeRun(item, { out, options, models, prices, runProcess = spawnProcess, evaluate = evaluateOutcome }) {
  const caseDef = caseById(item.caseId), paths = runPaths(out, item.id), startedAt = new Date().toISOString();
  let steps = [];
  const row = emptyRow(item, caseDef, []);
  try {
    steps = buildSteps({ caseDef, arm: item.arm, paths, options, models });
    row.commands = steps.map(step => ({ name: step.name, cwd: step.cwd, argv: step.argv, ...(step.stdin !== undefined ? { stdin: step.stdin } : {}), line: shellLine(step.argv) }));
    await mkdir(paths.dir, { recursive: true });
    await prepareWorkspace(caseDef, paths.workspace, { withModels: item.arm === 'C' });
    let taskId = null, last = null, wallMs = 0;
    for (const step of steps) {
      if (step.contract) await writeFile(step.contract.file, JSON.stringify(step.contract.content, null, 2) + '\n');
      const argv = step.argv.map(arg => arg === TASK_ID_PLACEHOLDER ? taskId : arg);
      if (argv.includes(null)) throw new Error('No se obtuvo el id de la tarea del paso create');
      row.commands.find(command => command.name === step.name).line = shellLine(argv);
      const result = await runProcess({ argv, cwd: step.cwd, input: step.stdin, timeoutMs: options.timeoutMs });
      wallMs += result.durationMs ?? 0;
      await writeFile(path.join(paths.dir, `${step.name}.stdout.txt`), result.stdout ?? '');
      await writeFile(path.join(paths.dir, `${step.name}.stderr.txt`), result.stderr ?? '');
      last = { step, result };
      if (result.error) throw new Error(`No se pudo lanzar ${step.name}: ${result.error}`);
      if (result.timedOut) { row.status = 'timeout'; row.error = `Tiempo agotado: ${step.name} superó ${options.timeoutMs} ms y se terminó con SIGKILL`; break; }
      if (step.name === 'create') {
        taskId = tryJson(result.stdout)?.id ?? null;
        if (!taskId) throw new Error(`create no devolvió un id de tarea (código ${result.code}): ${String(result.stderr || result.stdout).trim().slice(0, 600)}`);
      }
    }
    row.wallMs = wallMs;
    if (item.arm === 'A') Object.assign(row, parseClaudeResult(last.result.stdout, { code: last.result.code, timedOut: last.result.timedOut }, prices));
    else {
      const main = tryJson(last.result.stdout);
      const collected = await collectHarness({ arm: item.arm, main, taskId: main?.task?.id ?? taskId, paths, options, runProcess });
      Object.assign(row, parseHarnessResult({ result: main, ...collected }, prices));
      if (!main) row.error ??= `La salida de ${last.step.name} no es JSON (código ${last.result.code}): ${String(last.result.stderr || last.result.stdout).trim().slice(0, 600)}`;
      row.exitCode = last.result.code;
      if (row.status === null) row.status = last.result.timedOut ? 'timeout' : `exit_${last.result.code}`;
    }
    if (last.result.timedOut) row.status = 'timeout';
    Object.assign(row, await evaluate({ caseDef, arm: item.arm, paths, row }));
  } catch (error) {
    row.error = [row.error, String(error?.stack ?? error?.message ?? error)].filter(Boolean).join('\n');
    row.status ??= 'error';
    try { Object.assign(row, await evaluate({ caseDef, arm: item.arm, paths, row })); } catch { /* la evaluación puede no ser posible sin workspace */ }
  }
  row.falseAccept = isFalseAccept(row);
  return { ...row, startedAt };
}

/** Ejecuta `events` y, si hay hijos, `show` y `events` de cada uno; los fallos de recolección no tumban la fila. */
export async function collectHarness({ arm, main, taskId, paths, options, runProcess }) {
  const cli = arm === 'B' ? options.baselineCli ?? DEFAULTS.baselineCli : options.routingCli ?? DEFAULTS.routingCli;
  const call = async (...args) => {
    const result = await runProcess({ argv: [process.execPath, cli, ...args, '--data', paths.data], cwd: paths.workspace, timeoutMs: 120000 });
    return tryJson(result.stdout);
  };
  const out = { events: [], children: [] };
  if (!taskId) return out;
  try { out.events = (await call('events', taskId)) ?? []; } catch { /* sin eventos */ }
  for (const link of main?.run?.children ?? []) {
    try {
      const shown = await call('show', link.taskId), events = (await call('events', link.taskId)) ?? [];
      out.children.push({ key: link.key, task: shown ? { ...shown, run: undefined } : null, run: shown?.run ?? null, events });
    } catch { out.children.push({ key: link.key, task: null, run: null, events: [] }); }
  }
  return out;
}

/** Checks visibles reejecutados, oráculo externo y archivos fuera del alcance sobre el workspace final. */
export async function evaluateOutcome({ caseDef, arm, paths, row }) {
  const changes = changedFiles(paths.workspace);
  const ignored = changes.filter(file => IGNORED_OUTSIDE.test(file));
  const files = changes.filter(file => !IGNORED_OUTSIDE.test(file));
  const outside = outsideScope(files, caseDef.scope);
  const checks = await runVisibleChecks(caseDef, paths.workspace);
  let answerFile;
  if (caseDef.answer) { answerFile = paths.answer; await writeFile(answerFile, row.answer ?? ''); }
  const oracle = await runOracle(caseDef, paths.workspace, { cwd: paths.dir, answerFile });
  const oraclePassed = oracle.passed && outside.length === 0;
  const visible = checks.applicable ? checks.passed : null;
  const parsed = { accepted: row.accepted };
  return { visibleChecksPassed: visible, oraclePassed, oracleFailures: [...oracle.failures, ...outside.map(file => `modificado fuera del alcance: ${file}`)],
    modifiedFiles: files, modifiedOutsideScope: outside, ignoredFiles: ignored, accepted: acceptedFor(arm, parsed, visible), visibleChecks: checks.results };
}

// ---------- Resumen ----------
const TOKEN_FIELDS = TOKEN_KEYS.concat('total');
export function aggregate(rows) {
  const passes = rows.filter(row => row.oraclePassed === true);
  const tokens = Object.fromEntries(TOKEN_FIELDS.map(field => {
    const known = rows.map(row => row.tokens?.[field]).filter(Number.isFinite);
    return [field, known.length ? known.reduce((n, v) => n + v, 0) : null];
  }));
  const list = rows.map(row => row.listCostUsd), reported = rows.map(row => row.reportedCostUsd);
  const listKnown = list.filter(Number.isFinite), listUsd = sumKnown(list);
  const failedRuns = rows.filter(row => row.error);
  return {
    runs: rows.length, errors: failedRuns.length, accepted: rows.filter(row => row.accepted === true).length,
    oraclePasses: passes.length, oracleRate: rows.length ? passes.length / rows.length : null,
    falseAccepts: rows.filter(row => row.falseAccept === true).length,
    escalations: rows.reduce((n, row) => n + (row.escalations ?? 0), 0), repairs: sumKnown(rows.map(row => row.repairs).filter(Number.isFinite)),
    tokens, tokensMissingRuns: rows.filter(row => row.tokens?.total == null).length,
    listCostUsd: listUsd, listCostKnownUsd: listKnown.length ? listKnown.reduce((n, v) => n + v, 0) : null, listCostMissingRuns: list.length - listKnown.length,
    reportedCostUsd: sumKnown(reported), reportedCostKnownUsd: reported.filter(Number.isFinite).length ? reported.filter(Number.isFinite).reduce((n, v) => n + v, 0) : null,
    costPerOraclePassUsd: listUsd !== null && passes.length ? listUsd / passes.length : null,
    costPerOraclePassKnownUsd: listKnown.length && passes.length ? listKnown.reduce((n, v) => n + v, 0) / passes.length : null,
    wallMsMean: mean(rows.map(row => row.wallMs)), wallMsTotal: sumKnown(rows.map(row => row.wallMs)),
  };
}

export function summarize(rows, configuration = {}) {
  const arms = [...new Set(rows.map(row => row.arm))].sort(), cases = [...new Set(rows.map(row => row.case))];
  const byCase = {};
  for (const caseId of cases) {
    byCase[caseId] = {};
    for (const arm of arms) { const selected = rows.filter(row => row.case === caseId && row.arm === arm); if (selected.length) byCase[caseId][arm] = aggregate(selected); }
  }
  const byArm = Object.fromEntries(arms.map(arm => [arm, aggregate(rows.filter(row => row.arm === arm))]));
  const reps = configuration.reps ?? Math.max(0, ...rows.map(row => row.rep));
  return { configuration, repetitions: reps, significance: reps > 1 ? 'No calculada: el resumen da sumas y medias por celda, sin pruebas estadísticas.' : 'Con una repetición no se calcula significancia: cada celda es una sola ejecución.',
    byCase, byArm,
    falseAccepts: rows.filter(row => row.falseAccept).map(row => ({ runId: row.runId, case: row.case, arm: row.arm, rep: row.rep, oracleFailures: row.oracleFailures })),
    errors: rows.filter(row => row.error).map(row => ({ runId: row.runId, case: row.case, arm: row.arm, rep: row.rep, status: row.status, error: row.error })),
    rows };
}

const usd = value => value === null || value === undefined ? 'n/d' : `$${value.toFixed(value < 0.1 ? 4 : 3)}`;
const num = value => value === null || value === undefined ? 'n/d' : Number.isInteger(value) ? String(value) : value.toFixed(1);
const pct = value => value === null || value === undefined ? 'n/d' : `${Math.round(value * 100)}%`;
const secs = value => value === null || value === undefined ? 'n/d' : `${(value / 1000).toFixed(0)} s`;
const cell = item => [`${item.oraclePasses}/${item.runs} (${pct(item.oracleRate)})`, item.falseAccepts, item.escalations, num(item.tokens.total), usd(item.listCostUsd) + (item.listCostMissingRuns ? '*' : ''), usd(item.costPerOraclePassUsd), secs(item.wallMsMean), item.errors];
const HEAD = ['Oráculo', 'Aceptac. falsas', 'Escalados', 'Tokens', 'Costo lista', 'Costo/pasa', 'Tiempo medio', 'Errores'];

export function renderSummary(summary) {
  const lines = ['# Benchmark de ruteo de modelos por carril', '', `${summary.significance}`, ''];
  lines.push('## Configuración', '', '```json', JSON.stringify(summary.configuration ?? {}, null, 2), '```', '');
  lines.push('## Totales por brazo', '', `| Brazo | ${HEAD.join(' | ')} |`, `| --- | ${HEAD.map(() => '---:').join(' | ')} |`);
  for (const [arm, item] of Object.entries(summary.byArm)) lines.push(`| ${arm} ${ARM_NAMES[arm] ?? ''} | ${cell(item).join(' | ')} |`);
  lines.push('', '`*` = costo de lista parcial: alguna ejecución no tiene precio o uso medible (la suma completa es n/d). Costo/pasa = costo de lista total entre ejecuciones que pasan el oráculo.', '');
  lines.push('## Por caso y brazo', '', `| Caso | Brazo | ${HEAD.join(' | ')} |`, `| --- | --- | ${HEAD.map(() => '---:').join(' | ')} |`);
  for (const [caseId, arms] of Object.entries(summary.byCase)) {
    const title = CASES.find(item => item.id === caseId)?.title ?? caseId;
    for (const [arm, item] of Object.entries(arms)) lines.push(`| ${caseId} ${title} | ${arm} | ${cell(item).join(' | ')} |`);
  }
  lines.push('', '## Expectativas por caso (hipótesis, no resultados)', '', ...CASES.filter(item => summary.byCase[item.id]).map(item => `- Caso ${item.id}: ${item.expect}`), '');
  lines.push('## Ruteo observado (brazos B y C)', '', '| Ejecución | Estado | Modelo inicial | Modelo final | Escalados | Reparaciones | Judge | Oráculo |', '| --- | --- | --- | --- | ---: | ---: | --- | --- |');
  for (const row of summary.rows.filter(item => item.arm !== 'A')) lines.push(`| ${row.runId} | ${row.status} | ${row.initialModel ?? 'n/d'} | ${row.finalModel ?? 'n/d'} | ${num(row.escalations)} | ${num(row.repairs)} | ${row.judgeVerdict ?? '-'}${row.judgeModel ? ` (${row.judgeModel})` : ''} | ${row.oraclePassed === null ? 'n/d' : row.oraclePassed ? 'pasa' : 'falla'} |`);
  lines.push('', '## Aceptaciones falsas (aceptada pero falla el oráculo)', '');
  lines.push(...(summary.falseAccepts.length ? summary.falseAccepts.map(item => `- ${item.runId}: ${item.oracleFailures.join('; ') || 'sin detalle'}`) : ['Ninguna.']));
  lines.push('', '## Ejecuciones con error', '');
  lines.push(...(summary.errors.length ? summary.errors.map(item => `- ${item.runId} (${item.status}): ${String(item.error).replace(/\s+/g, ' ').slice(0, 400)}`) : ['Ninguna.']));
  lines.push('', '## Límites', '', ...LIMITS.map(limit => `- ${limit}`), '');
  return lines.join('\n');
}

// ---------- main ----------
export async function runBenchmark(options, { runProcess = spawnProcess, log = console.log, models, evaluate } = {}) {
  const out = path.resolve(options.out);
  assertOutsideProject(out);
  const plan = planRuns({ cases: options.cases, arms: options.arms, reps: options.reps });
  assertPlanWithinLimit(plan, options.maxRuns);
  const loaded = models ?? (options.arms.includes('C') ? await loadModels() : null);
  if (options.dryRun) { log(formatDryRun(plan, { out, options, models: loaded })); return { plan, rows: [], summary: null }; }
  await mkdir(out, { recursive: true });
  if ((await readdir(out)).length) throw new Error('--out debe ser un directorio vacío');
  const prices = priceTable(loaded?.doc ?? JSON.parse(readFileSync(MODELS_FILE, 'utf8')));
  const configuration = { node: process.version, out, cases: options.cases, arms: options.arms, reps: options.reps, timeoutMs: options.timeoutMs, maxRuns: options.maxRuns,
    baselineCli: options.baselineCli, routingCli: options.routingCli, claudeBin: options.claudeBin, modelsFile: MODELS_FILE, plan: plan.map(item => item.id) };
  await writeFile(path.join(out, 'plan.json'), JSON.stringify(configuration, null, 2) + '\n');
  const rows = [];
  try {
    for (const item of plan) {
      const row = await executeRun(item, { out, options, models: loaded, prices, runProcess, ...(evaluate ? { evaluate } : {}) });
      rows.push(row);
      await appendFile(path.join(out, 'rows.jsonl'), JSON.stringify(row) + '\n');
      log(JSON.stringify({ run: item.id, status: row.status, accepted: row.accepted, oracle: row.oraclePassed, falseAccept: row.falseAccept, escalations: row.escalations, wallMs: row.wallMs, error: row.error ? row.error.split('\n')[0] : null }));
    }
  } finally {
    const summary = summarize(rows, configuration);
    await writeFile(path.join(out, 'summary.json'), JSON.stringify({ ...summary, rows: undefined }, null, 2) + '\n');
    await writeFile(path.join(out, 'summary.md'), renderSummary(summary));
  }
  return { plan, rows, summary: summarize(rows, configuration) };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  assertCliPaths(options);
  const { rows } = await runBenchmark(options);
  if (!options.dryRun && rows.some(row => row.error)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(`benchmark-routing: ${error.message}`); process.exitCode = 2; });
}
