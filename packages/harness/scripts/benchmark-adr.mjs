import { appendFile, mkdir, readdir, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CASES, BASE_COMMIT, MAIN_REPO, MODELS_FILE, caseById } from '../evaluations/adr/cases.mjs';
import {
  applyPatch, capturePatch, changedFiles, cleanupRun, git, IGNORED_OUTSIDE, mutantPatches, oracleFile, outsideScope, prepareDeps, prepareModelsFile, prepareWorkspace,
  referencePatch, runOracle, runProcess as spawnProcess, runVisibleChecks,
} from '../evaluations/adr/protocol.mjs';
import {
  ARMS, FIXED_MODEL, FIXED_VARIANT, TASK_ID_PLACEHOLDER, acceptedFor, assertOutsideProject, assertPlanWithinLimit, collectHarness, isFalseAccept, loadModels,
  parseClaudeResult, parseHarnessResult, planRuns, rotate, runPaths, shellLine, shellQuote, summarize, tryJson, BASELINE_CLI, ROUTING_CLI, assertCliPaths,
} from './benchmark-routing.mjs';
import { priceTable } from '../src/pricing.mjs';

// Benchmark de tres brazos con tareas reales del monorepo (diseño §2, §4, §5). Mismos brazos que el benchmark de ruteo:
//   A  Claude Code virgen (`claude -p`, Sonnet), sin harness.
//   B  harness base (CLI del worktree de línea base cd6f520; --baseline-cli o PHANTOM_BENCH_BASELINE_CLI; ver benchmark-routing.mjs), modelo único claude-code/sonnet.
//   C  harness de la rama con ruteo y escalado: `--models <out>/phantom.models.json` en `create` y en `run`; el archivo NO se copia al workspace.
// Reutiliza las funciones puras de scripts/benchmark-routing.mjs (plan, rotación, parseo, agregados) y el proceso de evaluations/routing/protocol.mjs.
// Sin --dry-run ni --validate este script lanza modelos reales. Los tests inyectan `runProcess`.

export { ARMS };
export const ARM_NAMES = Object.freeze({ A: 'Claude Code virgen (claude -p, Sonnet)', B: 'Harness base, modelo único (claude-code/sonnet)', C: 'Harness con ruteo y escalado (--models)' });
export const DEFAULTS = Object.freeze({ reps: 1, timeoutMs: null, maxRuns: 12, claudeBin: 'claude', baselineCli: BASELINE_CLI, routingCli: ROUTING_CLI });
export const MAX_REPS = 20;
export const CASE_IDS = Object.freeze(CASES.map(item => item.id));
export const MODELS_FILE_NAME = 'phantom.models.json';
// Subagentes en el brazo A de las tareas coordinadas. El nombre sale de la lista de herramientas de Claude Code 2.1.x; no se pudo
// comprobar sin una llamada al modelo (ver LIMITS y el informe).
export const SUBAGENT_TOOL = 'Agent';
export const ARM_A_BASE_TOOLS = Object.freeze(['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Bash']);
export const ARM_A_BASE_ALLOWED = Object.freeze(['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Bash(node --test *)', 'Bash(npm test*)', 'Bash(npm run typecheck*)']);

export const LIMITS = Object.freeze([
  'Con una repetición por celda no se calcula significancia ni intervalos: las diferencias entre brazos son anécdotas. No permite concluir que C ahorre un X %, que el escalado se dispare con cierta frecuencia, que coordinated sea más rápido o barato que un solo ejecutor, ni diferencias de pasa/falla o de costo menores de unas 2-3×. Sí sirve para validar la mecánica, el orden de magnitud de costo y tiempo y casos de aceptación falsa o modos de fallo como pruebas de existencia.',
  'El brazo A no tiene alcance impuesto, judge ni verificación propia; corre tests libremente (los hijos de B y C no tienen shell) y en las coordinadas el paralelismo depende de que decida usar subagentes, en el mismo árbol, sin aislamiento ni integración. `CLAUDE.md` (= AGENTS.md) le pide usar el MCP `phantom`, que A no tiene.',
  'C corre sobre la CLI de la rama y B sobre la línea base (worktree en cd6f520): cualquier otro cambio de la rama (ledger, recuperación, precios) también cuenta, y C usa un phantom.models.json con un cambio sin commit (se registra su sha256). `create` no resuelve modelos: el script resuelve model/escalation/judge del contrato de C con `assignModels` (el camino de `card`/`do`), no la CLI.',
  'Tope de gasto por ejecución ($3 un ejecutor, $6 coordinadas): en A se aplica con `--max-budget-usd` de Claude Code. El harness (B y C) no tiene tope en dólares: lo acotan `maxTokens` (no cuenta caché), `timeoutMs` del contrato y el SIGKILL del proceso; la fila marca `overCap` si el costo de lista final supera el tope.',
  'El costo de lista usa la tabla de phantom.models.json (la del operador, no contrastada con precios oficiales). El costo que informa Claude Code (`total_cost_usd`) solo existe de forma fiable en A. El uso del judge que rechazó antes de escalar no queda en `run.judge`: el costo de C se subestima si hubo rechazos.',
  'Los objetivos llevan la especificación (tareas de «especificación a código»), más fáciles que el trabajo real de un ADR; tres de las cuatro tareas salen de documentos que no son ADR. Los alias `sonnet`/`haiku` cambian de versión: compara `modelUsage`. Las cuotas de la suscripción pueden provocar esperas y la caché de prompt puede favorecer al brazo que corre después; en los hijos `@types/node` es el de la raíz (26) y no el de `apps/desktop` (24).',
  'El oráculo oculto lo escribe otro agente: si falta, la fila lo dice (`oráculo ausente`) y no cuenta como pasa ni como falla.',
]);

// ---------- Argumentos ----------
export function parseArgs(argv) {
  const options = { out: null, cases: [...CASE_IDS], arms: [...ARMS], reps: DEFAULTS.reps, dryRun: false, validate: false, keepWorkspaces: false, timeoutMs: DEFAULTS.timeoutMs, maxRuns: DEFAULTS.maxRuns,
    claudeBin: DEFAULTS.claudeBin, baselineCli: DEFAULTS.baselineCli, routingCli: DEFAULTS.routingCli, models: null };
  const valued = { '--out': 'out', '--cases': 'cases', '--arms': 'arms', '--reps': 'reps', '--timeout-ms': 'timeoutMs', '--max-runs': 'maxRuns', '--claude-bin': 'claudeBin', '--baseline-cli': 'baselineCli', '--routing-cli': 'routingCli', '--models': 'models' };
  const switches = { '--dry-run': 'dryRun', '--validate': 'validate', '--keep-workspaces': 'keepWorkspaces' };
  const seen = new Set();
  const integer = (flag, value, min, max) => {
    const number = Number(value);
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < min || number > max) throw new Error(`${flag} requiere un entero entre ${min} y ${max}`);
    return number;
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (Object.hasOwn(switches, flag)) { if (seen.has(flag)) throw new Error(`Flag repetido: ${flag}`); seen.add(flag); options[switches[flag]] = true; continue; }
    if (!Object.hasOwn(valued, flag)) throw new Error(`Flag desconocido: ${flag}`);
    if (seen.has(flag)) throw new Error(`Flag repetido: ${flag}`);
    seen.add(flag);
    const value = argv[++i];
    if (value === undefined || value === '' || value.startsWith('--')) throw new Error(`Falta el valor de ${flag}`);
    if (flag === '--reps') options.reps = integer(flag, value, 1, MAX_REPS);
    else if (flag === '--timeout-ms') options.timeoutMs = integer(flag, value, 1000, 86400000);
    else if (flag === '--max-runs') options.maxRuns = integer(flag, value, 1, 10000);
    else if (flag === '--cases' || flag === '--arms') {
      const list = value.split(','), valid = flag === '--cases' ? CASE_IDS : ARMS;
      if (list.some(item => !valid.includes(item)) || new Set(list).size !== list.length) throw new Error(`${flag} admite valores únicos de: ${valid.join(', ')}`);
      options[valued[flag]] = list;
    } else options[valued[flag]] = value;
  }
  if (options.models) options.models = path.resolve(options.models);
  if (!options.out) throw new Error('--out DIR es obligatorio');
  if (options.dryRun && options.validate) throw new Error('--dry-run y --validate son excluyentes');
  return options;
}

/** Tiempo del proceso: --timeout-ms si se indicó; si no, el de la tarea (1 200 000 un ejecutor, 2 400 000 coordinadas). */
export const timeoutFor = (options, caseDef) => options.timeoutMs ?? caseDef.processTimeoutMs;
export const modelsFileOf = out => path.join(out, MODELS_FILE_NAME);

// ---------- Contratos y comandos ----------
/** Contrato completo (create+run). B fija el judge a Sonnet/medium; C resuelve model/escalation/judge con assignModels del archivo de modelos. */
export function buildContract(caseDef, arm, workspace, models) {
  const judge = caseDef.judge ? { requirements: [...caseDef.judge.requirements], budget: { ...caseDef.judge.budget } } : null;
  const base = {
    goal: caseDef.goal, lane: caseDef.lane, workspace, scope: [...caseDef.scope], checks: structuredClone(caseDef.checks), budget: { ...caseDef.budget },
    ...(caseDef.shell ? { shell: { commands: [...caseDef.shell.commands] } } : {}),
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

/** Cómo se muestra un check en un prompt: el ejecutable de Node como `node`, sin ruta absoluta. */
export const displayCheck = argv => shellLine([path.basename(argv[0]) === path.basename(process.execPath) ? 'node' : argv[0], ...argv.slice(1)]);

/** Prompt en prosa del brazo A: objetivo, subtareas (coordinadas), alcance, requisitos y comandos de check. */
export function armAPrompt(caseDef) {
  const lines = [caseDef.goal, ''];
  if (caseDef.coordination) {
    lines.push('Subtareas (el alcance de cada una es disjunto; puedes repartirlas entre subagentes o hacerlas tú):');
    caseDef.coordination.children.forEach((child, i) => {
      lines.push('', `${i + 1}. ${child.key}`, ...child.goal.split('\n').map(line => `   ${line}`), `   Alcance: ${child.scope.join(', ')}`);
      if (child.checks.length) lines.push(`   Comprobación: ${child.checks.map(item => displayCheck(item.argv)).join(' ; ')}`);
    });
    lines.push('');
  }
  lines.push(`Alcance: solo puedes modificar ${caseDef.scope.join(', ')}. No toques ningún otro archivo (la documentación y los tests existentes son de solo lectura).`);
  if (caseDef.judge?.requirements.length) lines.push('', 'Requisitos que se revisarán al final:', ...caseDef.judge.requirements.map(item => `- ${item}`));
  if (caseDef.checks.length) lines.push('', `Deja pasando ${caseDef.checks.length === 1 ? 'este comando de comprobación (ejecútalo y corrige hasta que pase)' : 'estos comandos de comprobación (ejecútalos y corrige hasta que pasen)'}:`, ...caseDef.checks.map(item => `  ${displayCheck(item.argv)}`));
  lines.push('', 'Cuando termines, responde con un resumen breve.');
  return lines.join('\n');
}

export function armAArgv(caseDef, { claudeBin = DEFAULTS.claudeBin } = {}) {
  const sub = caseDef.coordination ? [SUBAGENT_TOOL] : [];
  return [claudeBin, '-p', '--model', 'sonnet', '--effort', FIXED_VARIANT, '--output-format', 'json', '--no-session-persistence', '--permission-mode', 'dontAsk',
    '--setting-sources', '', '--settings', '{}', '--strict-mcp-config', '--disable-slash-commands', '--max-budget-usd', String(caseDef.spendCapUsd),
    '--tools', [...ARM_A_BASE_TOOLS, ...sub].join(','), '--allowedTools', [...ARM_A_BASE_ALLOWED, ...sub].join(',')];
}

/**
 * Pasos de una ejecución: [{ name, argv, cwd, env, stdin?, contract?: { file, content } }]. `create`+`run` usan TASK_ID_PLACEHOLDER hasta conocer el id.
 * `modelsFile` solo se usa en C: se pasa con --models a create y a run y no se copia al workspace. `--data` y PHANTOM_HOME apuntan al directorio de la ejecución.
 */
export function buildSteps({ caseDef, arm, paths, options = {}, models, modelsFile }) {
  const env = { PHANTOM_HOME: paths.data };
  if (arm === 'A') return [{ name: 'claude', argv: armAArgv(caseDef, options), cwd: paths.workspace, env, stdin: armAPrompt(caseDef) }];
  const cli = arm === 'B' ? options.baselineCli ?? DEFAULTS.baselineCli : options.routingCli ?? DEFAULTS.routingCli;
  const fixed = arm === 'B' ? ['--model', FIXED_MODEL, '--variant', FIXED_VARIANT] : [];
  const withModels = arm === 'C' ? ['--models', modelsFile] : [];
  if (arm === 'C' && !modelsFile) throw new Error('El brazo C requiere el archivo de modelos (--models)');
  const data = ['--data', paths.data], node = process.execPath;
  const contract = buildContract(caseDef, arm, paths.workspace, models);
  return [
    { name: 'create', cwd: paths.workspace, env, argv: [node, cli, 'create', paths.contract, ...data, ...withModels], contract: { file: paths.contract, content: contract } },
    { name: 'run', cwd: paths.workspace, env, argv: [node, cli, 'run', TASK_ID_PLACEHOLDER, ...fixed, ...withModels, ...data, '--json'] },
  ];
}

/** Texto de `--dry-run`: los comandos exactos (y el contrato de cada create) sin ejecutar ni escribir nada. */
export function formatDryRun(plan, { out, options, models }) {
  const modelsFile = modelsFileOf(out);
  const lines = [`# Plan de ${plan.length} ejecuciones (dry-run: no se ejecuta nada)`, '',
    `base: ${MAIN_REPO} @ ${BASE_COMMIT}   salida: ${out}   modelos (C): ${modelsFile} (copia de ${MODELS_FILE}, sin commitear)`, ''];
  for (const item of plan) {
    const caseDef = caseById(item.caseId), paths = runPaths(out, item.id);
    lines.push(`## ${item.index + 1}. ${item.id}  ${caseDef.title}  brazo ${item.arm}: ${ARM_NAMES[item.arm]}  repetición ${item.rep}`);
    lines.push(`clon --shared de ${MAIN_REPO} en ${paths.workspace} (rama bench/${item.id}, sin remoto; node_modules sombra desde ${path.join(out, 'deps')}); PHANTOM_HOME=${paths.data}; tope de proceso ${timeoutFor(options, caseDef)} ms; tope de gasto $${caseDef.spendCapUsd}${item.arm === 'A' ? ' (--max-budget-usd)' : ' (solo informativo: maxTokens y timeout del contrato)'}`);
    for (const step of buildSteps({ caseDef, arm: item.arm, paths, options, models, modelsFile })) {
      if (step.contract) lines.push(`contrato ${step.contract.file}:`, `  ${JSON.stringify(step.contract.content)}`);
      lines.push(`$ (cd ${shellQuote(step.cwd)} && ${shellLine(step.argv)})`);
      if (step.stdin !== undefined) lines.push('  stdin (prompt):', ...step.stdin.split('\n').map(line => `    ${line}`));
    }
    lines.push('');
  }
  return lines.join('\n');
}

// ---------- Ejecución de una celda ----------
const emptyTokens = () => ({ input: null, output: null, reasoning: null, cacheRead: null, cacheWrite: null, total: null });
const emptyRow = (item, caseDef, commands) => ({
  runId: item.id, case: caseDef.id, caseTitle: caseDef.title, arm: item.arm, rep: item.rep, commands, status: null, exitCode: null, accepted: null, visibleChecksPassed: null,
  oracleStatus: null, oraclePassed: null, oracleFailures: [], falseAccept: false, initialModel: null, finalModel: null, roundModels: null, repairs: null, escalations: null, escalationEvents: [],
  judgeVerdict: null, judgeModel: null, judgeVariant: null, judgeRejections: null, tokens: emptyTokens(), reportedCostUsd: null, listCostUsd: null, capUsd: caseDef.spendCapUsd,
  capReached: false, overCap: null, wallMs: null, modifiedFiles: [], modifiedOutsideScope: [], patch: null, answer: null, reason: null, error: null,
});

/** Checks visibles reejecutados, archivos fuera del alcance (respecto al commit base), oráculo oculto y parche del workspace final. */
export async function evaluateOutcome({ caseDef, arm, paths, row, runProcess = spawnProcess, base = BASE_COMMIT }) {
  const changes = changedFiles(paths.workspace, base);
  const ignored = changes.filter(file => IGNORED_OUTSIDE.test(file));
  const files = changes.filter(file => !IGNORED_OUTSIDE.test(file));
  const outside = outsideScope(files, caseDef.scope);
  const checks = await runVisibleChecks(caseDef, paths.workspace, { run: runProcess });
  const oracle = await runOracle(caseDef, paths.workspace, { cwd: paths.dir, run: runProcess });
  const visible = checks.applicable ? checks.passed : null;
  let patch = null;
  try { patch = (await capturePatch(paths.workspace, path.join(paths.dir, 'patch.diff'), base)); } catch (error) { patch = { error: error.message }; }
  // Lo que cae fuera del alcance suspende el oráculo; un oráculo ausente no es ni pasa ni falla.
  const oraclePassed = outside.length ? false : oracle.passed;
  return { visibleChecksPassed: visible, oracleStatus: oracle.status, oraclePassed, oracleFailures: [...oracle.failures, ...outside.map(file => `modificado fuera del alcance: ${file}`)],
    modifiedFiles: files, modifiedOutsideScope: outside, ignoredFiles: ignored, accepted: acceptedFor(arm, { accepted: row.accepted }, visible), visibleChecks: checks.results,
    patch: patch?.file ? { file: path.basename(patch.file), bytes: patch.bytes, files: patch.files } : patch };
}

/**
 * Ejecuta una celda. `runProcess`, `prepare`, `evaluate` y `cleanup` son inyectables (tests); `deps` es la copia de dependencias
 * (null en los tests que no la necesitan). Nunca lanza: ante un fallo la fila lleva `error` con el texto literal.
 */
export async function executeRun(item, { out, options, models, prices, deps = null, runProcess = spawnProcess, prepare = prepareWorkspace, evaluate = evaluateOutcome, cleanup = cleanupRun }) {
  const caseDef = caseById(item.caseId), paths = runPaths(out, item.id), startedAt = new Date().toISOString(), modelsFile = modelsFileOf(out);
  const timeoutMs = timeoutFor(options, caseDef);
  let steps = [];
  const row = emptyRow(item, caseDef, []);
  try {
    steps = buildSteps({ caseDef, arm: item.arm, paths, options, models, modelsFile });
    row.commands = steps.map(step => ({ name: step.name, cwd: step.cwd, argv: step.argv, ...(step.stdin !== undefined ? { stdin: step.stdin } : {}), line: shellLine(step.argv) }));
    await mkdir(paths.dir, { recursive: true });
    await prepare(item.id, paths.workspace, { deps });
    let taskId = null, last = null, wallMs = 0;
    for (const step of steps) {
      if (step.contract) await writeFile(step.contract.file, JSON.stringify(step.contract.content, null, 2) + '\n');
      const argv = step.argv.map(arg => arg === TASK_ID_PLACEHOLDER ? taskId : arg);
      if (argv.includes(null)) throw new Error('No se obtuvo el id de la tarea del paso create');
      row.commands.find(command => command.name === step.name).line = shellLine(argv);
      const result = await runProcess({ argv, cwd: step.cwd, env: step.env, input: step.stdin, timeoutMs });
      wallMs += result.durationMs ?? 0;
      await writeFile(path.join(paths.dir, `${step.name}.stdout.txt`), result.stdout ?? '');
      await writeFile(path.join(paths.dir, `${step.name}.stderr.txt`), result.stderr ?? '');
      last = { step, result };
      if (result.error) throw new Error(`No se pudo lanzar ${step.name}: ${result.error}`);
      if (result.timedOut) { row.status = 'timeout'; row.error = `Tiempo agotado: ${step.name} superó ${timeoutMs} ms y se terminó con SIGKILL`; break; }
      if (step.name === 'create') {
        taskId = tryJson(result.stdout)?.id ?? null;
        if (!taskId) throw new Error(`create no devolvió un id de tarea (código ${result.code}): ${String(result.stderr || result.stdout).trim().slice(0, 600)}`);
      }
    }
    row.wallMs = wallMs;
    if (item.arm === 'A') {
      Object.assign(row, parseClaudeResult(last.result.stdout, { code: last.result.code, timedOut: last.result.timedOut }, prices));
      row.capReached = tryJson(last.result.stdout)?.subtype === 'error_max_budget_usd';
    } else {
      const main = tryJson(last.result.stdout);
      const collected = await collectHarness({ arm: item.arm, main, taskId: main?.task?.id ?? taskId, paths, options, runProcess });
      Object.assign(row, parseHarnessResult({ result: main, ...collected }, prices));
      if (!main) row.error ??= `La salida de ${last.step.name} no es JSON (código ${last.result.code}): ${String(last.result.stderr || last.result.stdout).trim().slice(0, 600)}`;
      row.exitCode = last.result.code;
      if (row.status === null) row.status = last.result.timedOut ? 'timeout' : `exit_${last.result.code}`;
    }
    if (last.result.timedOut) row.status = 'timeout';
    row.overCap = Number.isFinite(row.listCostUsd) ? row.listCostUsd > caseDef.spendCapUsd : null;
    Object.assign(row, await evaluate({ caseDef, arm: item.arm, paths, row, runProcess }));
  } catch (error) {
    row.error = [row.error, String(error?.stack ?? error?.message ?? error)].filter(Boolean).join('\n');
    row.status ??= 'error';
    try { Object.assign(row, await evaluate({ caseDef, arm: item.arm, paths, row, runProcess })); } catch { /* la evaluación puede no ser posible sin workspace */ }
  }
  row.falseAccept = isFalseAccept(row);
  try { await cleanup(paths, { keep: Boolean(options.keepWorkspaces) }); } catch (error) { row.error = [row.error, `limpieza: ${error.message}`].filter(Boolean).join('\n'); }
  return { ...row, startedAt };
}

// ---------- Resumen ----------
const usd = value => value === null || value === undefined ? 'n/d' : `$${value.toFixed(value < 0.1 ? 4 : 3)}`;
const num = value => value === null || value === undefined ? 'n/d' : Number.isInteger(value) ? String(value) : value.toFixed(1);
const pct = value => value === null || value === undefined ? 'n/d' : `${Math.round(value * 100)}%`;
const secs = value => value === null || value === undefined ? 'n/d' : `${(value / 1000).toFixed(0)} s`;
const cell = item => [`${item.oraclePasses}/${item.runs} (${pct(item.oracleRate)})`, item.falseAccepts, item.escalations, num(item.tokens.total), usd(item.listCostUsd) + (item.listCostMissingRuns ? '*' : ''), usd(item.costPerOraclePassUsd), secs(item.wallMsMean), item.errors];
const HEAD = ['Oráculo', 'Aceptac. falsas', 'Escalados', 'Tokens', 'Costo lista', 'Costo/pasa', 'Tiempo medio', 'Errores'];
const modelsText = row => !row.roundModels ? 'n/d' : Array.isArray(row.roundModels) ? row.roundModels.map(m => m.replace('claude-code/', '')).join('>') || 'n/d'
  : Object.entries(row.roundModels).map(([key, list]) => `${key}:${list.map(m => m.replace('claude-code/', '')).join('>') || '-'}`).join(' ');
const oracleText = row => row.oracleStatus === 'absent' ? 'oráculo ausente' : row.oraclePassed === null ? 'n/d' : row.oraclePassed ? 'pasa' : 'falla';

export function renderSummary(summary) {
  const lines = ['# Benchmark de tres brazos con tareas reales del monorepo', '', `${summary.significance}`, ''];
  lines.push('## Configuración', '', '```json', JSON.stringify(summary.configuration ?? {}, null, 2), '```', '');
  lines.push('## Totales por brazo', '', `| Brazo | ${HEAD.join(' | ')} |`, `| --- | ${HEAD.map(() => '---:').join(' | ')} |`);
  for (const [arm, item] of Object.entries(summary.byArm)) lines.push(`| ${arm} ${ARM_NAMES[arm] ?? ''} | ${cell(item).join(' | ')} |`);
  lines.push('', '`*` = costo de lista parcial: alguna ejecución no tiene precio o uso medible. Costo/pasa = costo de lista total entre ejecuciones que pasan el oráculo (con oráculo ausente no hay pases).', '');
  lines.push('## Por tarea y brazo', '', `| Tarea | Brazo | ${HEAD.join(' | ')} |`, `| --- | --- | ${HEAD.map(() => '---:').join(' | ')} |`);
  for (const [caseId, arms] of Object.entries(summary.byCase)) {
    const title = CASES.find(item => item.id === caseId)?.title ?? caseId;
    for (const [arm, item] of Object.entries(arms)) lines.push(`| ${title} | ${arm} | ${cell(item).join(' | ')} |`);
  }
  lines.push('', '## Expectativas por tarea (hipótesis, no resultados)', '', ...CASES.filter(item => summary.byCase[item.id]).map(item => `- ${item.title}: ${item.expect}`), '');
  lines.push('## Detalle por ejecución', '', '| Ejecución | Estado | Costo lista | Tope | Modelos por ronda / hijo | Escalados | Judge | Fuera de alcance | Oráculo | Checks visibles |', '| --- | --- | ---: | --- | --- | ---: | --- | --- | --- | --- |');
  for (const row of summary.rows) {
    const cap = row.capReached ? `$${row.capUsd} alcanzado` : row.overCap ? `$${row.capUsd} superado` : `$${row.capUsd}`;
    lines.push(`| ${row.runId} | ${row.status} | ${usd(row.listCostUsd)} | ${cap} | ${modelsText(row)} | ${num(row.escalations)} | ${row.judgeVerdict ?? '-'}${row.judgeModel ? ` (${row.judgeModel})` : ''} | ${row.modifiedOutsideScope?.length ? row.modifiedOutsideScope.join(', ') : '-'} | ${oracleText(row)} | ${row.visibleChecksPassed === null ? 'n/d' : row.visibleChecksPassed ? 'pasan' : 'fallan'} |`);
  }
  lines.push('', '## Aceptaciones falsas (aceptada pero falla el oráculo)', '');
  lines.push(...(summary.falseAccepts.length ? summary.falseAccepts.map(item => `- ${item.runId}: ${item.oracleFailures.join('; ') || 'sin detalle'}`) : ['Ninguna.']));
  lines.push('', '## Ejecuciones con error', '');
  lines.push(...(summary.errors.length ? summary.errors.map(item => `- ${item.runId} (${item.status}): ${String(item.error).replace(/\s+/g, ' ').slice(0, 400)}`) : ['Ninguna.']));
  lines.push('', '## Límites', '', ...LIMITS.map(limit => `- ${limit}`), '');
  return lines.join('\n');
}

// ---------- main ----------
const PREPARED_ENTRIES = new Set(['deps', MODELS_FILE_NAME, 'validate', 'validate.json']);

export async function runBenchmark(options, { runProcess = spawnProcess, log = console.log, models, prepare, evaluate, cleanup, withDeps = true, modelsSource = MODELS_FILE } = {}) {
  const out = path.resolve(options.out);
  assertOutsideProject(out);
  const plan = planRuns({ cases: options.cases, arms: options.arms, reps: options.reps });
  assertPlanWithinLimit(plan, options.maxRuns);
  modelsSource = options.models ?? modelsSource;
  const loaded = models ?? (options.arms.includes('C') ? await loadModels(modelsSource) : null);
  if (options.dryRun) { log(formatDryRun(plan, { out, options, models: loaded })); return { plan, rows: [], summary: null }; }
  await mkdir(out, { recursive: true });
  if ((await readdir(out)).some(entry => !PREPARED_ENTRIES.has(entry))) throw new Error('--out debe ser un directorio vacío (solo puede contener deps/, validate/ y phantom.models.json de un --validate previo)');
  const copied = await prepareModelsFile(out, modelsSource);
  const deps = withDeps ? await prepareDeps(out) : null;
  const prices = priceTable(JSON.parse(readFileSync(copied.file, 'utf8')));
  const configuration = { node: process.version, out, cases: options.cases, arms: options.arms, reps: options.reps, timeoutMs: options.timeoutMs, maxRuns: options.maxRuns, keepWorkspaces: Boolean(options.keepWorkspaces),
    baselineCli: options.baselineCli, routingCli: options.routingCli, claudeBin: options.claudeBin, base: { repo: MAIN_REPO, commit: BASE_COMMIT }, modelsFile: copied.file, modelsFileSha256: copied.sha256,
    modelsSource, spendCapUsd: Object.fromEntries(CASES.map(item => [item.id, item.spendCapUsd])), plan: plan.map(item => item.id) };
  await writeFile(path.join(out, 'plan.json'), JSON.stringify(configuration, null, 2) + '\n');
  const rows = [];
  try {
    for (const item of plan) {
      const row = await executeRun(item, { out, options, models: loaded, prices, deps, runProcess, ...(prepare ? { prepare } : {}), ...(evaluate ? { evaluate } : {}), ...(cleanup ? { cleanup } : {}) });
      rows.push(row);
      await appendFile(path.join(out, 'rows.jsonl'), JSON.stringify(row) + '\n');
      log(JSON.stringify({ run: item.id, status: row.status, accepted: row.accepted, oracle: row.oracleStatus === 'absent' ? 'ausente' : row.oraclePassed, falseAccept: row.falseAccept, escalations: row.escalations, listCostUsd: row.listCostUsd, wallMs: row.wallMs, error: row.error ? row.error.split('\n')[0] : null }));
    }
  } finally {
    const summary = summarize(rows, configuration);
    await writeFile(path.join(out, 'summary.json'), JSON.stringify({ ...summary, rows: undefined }, null, 2) + '\n');
    await writeFile(path.join(out, 'summary.md'), renderSummary(summary));
  }
  return { plan, rows, summary: summarize(rows, configuration) };
}

// ---------- --validate (sin modelo) ----------
const shown = result => String(result.stderr || result.stdout || '').trim().split('\n').slice(0, 6).join(' | ').slice(0, 500);
const resetBase = (workspace, base = BASE_COMMIT) => { git(workspace, 'reset', '--hard', '--quiet', base); git(workspace, 'clean', '-fdq'); };

/** Comprobación sin modelo de una tarea: alcance, checks visibles en la base, create con las dos CLI, escalera en C, judge por política y base/referencia/mutantes. */
export async function validateCase(caseDef, { out, options, models, deps, runProcess = spawnProcess, prepare = prepareWorkspace, log = () => {} }) {
  const dir = path.join(out, 'validate', caseDef.id), workspace = path.join(dir, 'workspace'), modelsFile = modelsFileOf(out);
  const report = { case: caseDef.id, title: caseDef.title, ok: true, problems: [], scope: null, checks: [], children: [], create: {}, policy: null, reference: null };
  const fail = message => { report.ok = false; report.problems.push(message); log(`  FALLA: ${message}`); };
  await mkdir(dir, { recursive: true });
  await prepare(`validate-${caseDef.id}`, workspace, { deps });

  // 1. Alcance: los archivos existentes deben existir en la base y los nuevos no.
  const allScope = [...new Set([...caseDef.scope, ...(caseDef.coordination?.children ?? []).flatMap(child => child.scope)])];
  const missing = allScope.filter(file => !caseDef.newFiles.includes(file) && !existsSync(path.join(workspace, file)));
  const present = caseDef.newFiles.filter(file => existsSync(path.join(workspace, file)));
  report.scope = { files: allScope.length, missing, newFilesAlreadyPresent: present };
  if (missing.length) fail(`alcance con archivos inexistentes en la base: ${missing.join(', ')}`);
  if (present.length) fail(`archivos declarados como nuevos que ya existen: ${present.join(', ')}`);
  log(`  alcance: ${allScope.length} archivos, ${caseDef.newFiles.length} nuevos${missing.length ? `, FALTAN ${missing.join(', ')}` : ''}`);

  // 2. Checks visibles en la base: deben pasar.
  const checks = await runVisibleChecks(caseDef, workspace, { run: runProcess });
  report.checks = checks.results;
  for (const result of checks.results) {
    log(`  check «${result.name}»: ${result.passed ? 'pasa' : 'FALLA'} en ${(result.durationMs / 1000).toFixed(1)} s (timeoutMs ${caseDef.checks.find(item => item.name === result.name).timeoutMs})`);
    if (!result.passed) fail(`el check visible «${result.name}» no pasa en la base (código ${result.code}${result.timedOut ? ', tiempo agotado' : ''}): ${result.tail ?? ''}`);
  }
  for (const child of caseDef.coordination?.children ?? []) {
    const childChecks = await runVisibleChecks(child, workspace, { run: runProcess });
    report.children.push({ key: child.key, checks: childChecks.results });
    for (const result of childChecks.results) {
      log(`  hijo ${child.key} check «${result.name}»: ${result.passed ? 'pasa' : 'FALLA'} en ${(result.durationMs / 1000).toFixed(1)} s`);
      if (!result.passed) fail(`el check del hijo ${child.key} «${result.name}» no pasa en la base: ${result.tail ?? ''}`);
    }
  }

  // 3. create con las dos CLI y lectura del contrato registrado.
  for (const arm of ['B', 'C']) {
    const data = path.join(dir, `data-${arm}`), contractFile = path.join(dir, `contract-${arm}.json`);
    const cli = arm === 'B' ? options.baselineCli : options.routingCli, withModels = arm === 'C' ? ['--models', modelsFile] : [];
    const contract = buildContract(caseDef, arm, workspace, models);
    await writeFile(contractFile, JSON.stringify(contract, null, 2) + '\n');
    const call = (...args) => runProcess({ argv: [process.execPath, cli, ...args], cwd: workspace, env: { PHANTOM_HOME: data }, timeoutMs: 120000 });
    const created = await call('create', contractFile, '--data', data, ...withModels);
    const task = tryJson(created.stdout);
    const entry = report.create[arm] = { admitted: created.code === 0 && Boolean(task?.id), taskId: task?.id ?? null, warnings: String(created.stderr).split('\n').filter(line => line.includes('aviso')).map(line => line.replace(/^Phantom: aviso: /, '')) };
    if (!entry.admitted) { entry.error = shown(created); fail(`${arm}: create no admite el contrato (${entry.error})`); log(`  create ${arm}: RECHAZADO ${entry.error}`); continue; }
    const registered = tryJson((await call('show', task.id, '--data', data)).stdout)?.contract ?? null;
    entry.registered = Boolean(registered);
    if (arm === 'C') {
      const ladderOf = spec => spec?.escalation?.ladder?.map(rung => `${rung.model}:${rung.variant}`) ?? null;
      entry.ladders = registered?.coordination ? Object.fromEntries(registered.coordination.children.map(child => [child.key, ladderOf(child)])) : { executor: ladderOf(registered) };
      entry.judge = registered?.judge ? `${registered.judge.model}:${registered.judge.variant}` : null;
      const missingLadder = Object.entries(entry.ladders).filter(([, ladder]) => !ladder?.length).map(([key]) => key);
      if (missingLadder.length) fail(`C: el contrato registrado no lleva escalation.ladder en ${missingLadder.join(', ')}`);
      if (caseDef.judge && !entry.judge) fail('C: el contrato registrado no lleva judge.model');
    } else if (registered) entry.judge = registered.judge ? `${registered.judge.model}:${registered.judge.variant}` : null;
    log(`  create ${arm}: admitido ${task.id}${entry.warnings.length ? ` (avisos: ${entry.warnings.length})` : ''}${arm === 'C' ? `; escaleras ${JSON.stringify(entry.ladders)}; judge ${entry.judge}` : `; judge ${entry.judge}`}`);
    for (const warning of entry.warnings) log(`    aviso: ${warning}`);
  }

  // 4. Política: T2 exige judge (create sin judge debe rechazarse con las dos CLI).
  if (caseDef.requiresJudgeByPolicy) {
    report.policy = {};
    for (const arm of ['B', 'C']) {
      const data = path.join(dir, `data-nojudge-${arm}`), file = path.join(dir, `contract-nojudge-${arm}.json`);
      const { judge, ...without } = buildContract(caseDef, arm, workspace, models);
      await writeFile(file, JSON.stringify(without, null, 2) + '\n');
      const cli = arm === 'B' ? options.baselineCli : options.routingCli;
      const result = await runProcess({ argv: [process.execPath, cli, 'create', file, '--data', data, ...(arm === 'C' ? ['--models', modelsFile] : [])], cwd: workspace, env: { PHANTOM_HOME: data }, timeoutMs: 120000 });
      const rejected = result.code !== 0 && /judge obligatorio por política/.test(String(result.stderr) + String(result.stdout));
      report.policy[arm] = { rejectedWithoutJudge: rejected, message: rejected ? shown(result).split('|')[1]?.trim() ?? shown(result) : shown(result) };
      log(`  política (${arm}) sin judge: ${rejected ? 'rechazado: judge obligatorio por política' : 'NO RECHAZADO'}`);
      if (!rejected) fail(`${arm}: un contrato sin judge sobre ${caseDef.scope[0]} debía rechazarse por política`);
    }
  }

  // 5. Base / referencia / mutantes (solo si existen).
  const oracle = existsSync(oracleFile(caseDef)), reference = existsSync(referencePatch(caseDef)), mutants = mutantPatches(caseDef);
  report.reference = { oracle, referencePatch: reference, mutants: mutants.length };
  if (!oracle) log('  oráculo ausente: no se puede comprobar base-falla / referencia-pasa');
  if (oracle) {
    resetBase(workspace);
    const onBase = await runOracle(caseDef, workspace, { cwd: dir, run: runProcess });
    report.reference.base = onBase.status;
    log(`  oráculo en la base: ${onBase.status}${onBase.status === 'fail' ? ' (esperado)' : ''}`);
    if (onBase.status !== 'fail') fail(`el oráculo debía fallar en la base y dio ${onBase.status}`);
    if (reference) {
      resetBase(workspace);
      try { applyPatch(workspace, referencePatch(caseDef)); } catch (error) { fail(`reference.patch no se aplica: ${error.message.split('\n')[0]}`); }
      const onRef = await runOracle(caseDef, workspace, { cwd: dir, run: runProcess });
      const refChecks = await runVisibleChecks(caseDef, workspace, { run: runProcess });
      report.reference.reference = onRef.status; report.reference.referenceChecks = refChecks.passed;
      const outside = outsideScope(changedFiles(workspace), allScope);
      report.reference.outsideScope = outside;
      log(`  referencia: oráculo ${onRef.status}, checks visibles ${refChecks.passed ? 'pasan' : 'FALLAN'}, fuera de alcance ${outside.length ? outside.join(', ') : 'ninguno'}`);
      if (onRef.status !== 'pass') fail(`el oráculo debía pasar con la referencia y dio ${onRef.status}: ${onRef.failures.join('; ')}`);
      if (!refChecks.passed) fail('los checks visibles no pasan con la referencia');
      if (outside.length) fail(`la referencia toca archivos fuera del alcance: ${outside.join(', ')}`);
      report.reference.mutants = [];
      for (const file of mutants) {
        resetBase(workspace);
        try { applyPatch(workspace, file); } catch (error) { fail(`mutante ${path.basename(file)} no se aplica sobre la base (cada mutante es un parche completo contra la base): ${error.message.split('\n')[0]}`); continue; }
        const onMutant = await runOracle(caseDef, workspace, { cwd: dir, run: runProcess });
        report.reference.mutants.push({ mutant: path.basename(file), oracle: onMutant.status });
        log(`  mutante ${path.basename(file)}: oráculo ${onMutant.status}${onMutant.status === 'fail' ? ' (esperado)' : ''}`);
        if (onMutant.status !== 'fail') fail(`el mutante ${path.basename(file)} debía hacer fallar el oráculo y dio ${onMutant.status}`);
      }
    } else log('  reference.patch ausente: sin comprobar referencia ni mutantes');
  }
  return report;
}

export async function runValidate(options, { runProcess = spawnProcess, log = console.log, models, prepare, withDeps = true, modelsSource = MODELS_FILE } = {}) {
  const out = path.resolve(options.out);
  assertOutsideProject(out);
  modelsSource = options.models ?? modelsSource;
  const loaded = models ?? await loadModels(modelsSource);
  await mkdir(out, { recursive: true });
  const copied = await prepareModelsFile(out, modelsSource);
  const deps = withDeps ? await prepareDeps(out) : null;
  log(`# --validate (sin modelo): base ${MAIN_REPO} @ ${BASE_COMMIT}`);
  log(`modelos: ${copied.file} sha256 ${copied.sha256}; dependencias: ${deps ? `${deps.dir}${deps.reused ? ' (reutilizadas)' : ' (copiadas)'}` : 'sin sombra'}`);
  log(`CLI base: ${options.baselineCli}\nCLI rama: ${options.routingCli}\n`);
  const reports = [];
  for (const id of options.cases) {
    const caseDef = caseById(id);
    log(`## ${caseDef.title}`);
    let report;
    try { report = await validateCase(caseDef, { out, options, models: loaded, deps, runProcess, ...(prepare ? { prepare } : {}), log }); }
    catch (error) { report = { case: id, title: caseDef.title, ok: false, problems: [`error inesperado: ${error.message}`] }; log(`  ERROR: ${error.message}`); }
    if (!options.keepWorkspaces) await cleanupRun({ workspace: path.join(out, 'validate', id, 'workspace'), data: path.join(out, 'validate', id, 'none') }).catch(() => {});
    log(`  => ${report.ok ? 'VÁLIDA' : 'NO VÁLIDA'}\n`);
    reports.push(report);
  }
  const result = { modelsFile: copied.file, modelsFileSha256: copied.sha256, base: BASE_COMMIT, ok: reports.every(item => item.ok), reports };
  await writeFile(path.join(out, 'validate.json'), JSON.stringify(result, null, 2) + '\n');
  log(`# Resultado: ${result.ok ? 'todas las tareas son válidas' : 'HAY TAREAS NO VÁLIDAS'} (detalle en ${path.join(out, 'validate.json')})`);
  return result;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  assertCliPaths(options);
  if (options.validate) { const { ok } = await runValidate(options); if (!ok) process.exitCode = 1; return; }
  const { rows } = await runBenchmark(options);
  if (!options.dryRun && rows.some(row => row.error)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(`benchmark-adr: ${error.message}`); process.exitCode = 2; });
}

export { rotate, planRuns, runPaths, assertPlanWithinLimit, BASELINE_CLI, ROUTING_CLI };
