import { appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CASES, BASE_COMMIT, MAIN_REPO, MODELS_FILE, caseById } from '../evaluations/adr/cases.mjs';
import {
  applyPatch, capturePatch, changedFiles, git, prepareDeps, prepareWorkspace, referencePatch, runProcess as spawnProcess, runVisibleChecks,
} from '../evaluations/adr/protocol.mjs';
import { readdirSync } from 'node:fs';
import { ALL_JUDGE_IDS, DEFECTS_FILE, MUTANTS_DIR, JUDGES, JUDGE_IDS, NARROW_BUDGET, RUNNER_FILE } from '../evaluations/judges/judges.mjs';
import { batchRules, goalText, rulesOf, testChecksOf } from '../evaluations/judges/rules.mjs';
import { addedLines, casesPrompt, effectiveRule, justifiedCases, parseCases, parseReview, reviewPrompt, testsCheck } from '../evaluations/judges/prompts.mjs';
import { j4Applicable, targetsFor } from '../evaluations/judges/j4-targets.mjs';
import { priceTable, listCost } from '../src/pricing.mjs';
import { JUDGE_MAX_TOOLS, judgeItems, judgeLedger, judgePrompt, parseVerdict, runJudge, verificationSummary } from '../src/judge.mjs';
import { claudeModel, runClaudeCode } from '../src/claude-code.mjs';
import { startGate } from '../src/gate.mjs';
import { claudeCodeDialect } from '../integrations/claude-code-dialect.mjs';

// Experimento: ¿un judge barato y estrecho detecta soluciones incorrectas igual que un judge caro?
// Cada celda es (parche × judge × repetición). El judge se llama DIRECTAMENTE sobre un workspace con el parche ya aplicado (sin ejecutor).
// Sin --dry-run ni --summarize este script lanza modelos reales de pago. Los tests inyectan `ask`, `judge` y `runProcess`.

export const HARNESS_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULTS = Object.freeze({ reps: 1, maxRuns: 48, seed: '20261208', batch: 6, maxCases: 8, claudeBin: 'claude', visibleTimeoutMs: 600000 });
export const CHARS_PER_TOKEN = 3.5;
export const SYSTEM_OVERHEAD_TOKENS = 6000;
export const TASK_IDS = Object.freeze(CASES.map(item => item.id));

export const LIMITS = Object.freeze([
  'Doce parches y una repetición dan CONDUCTAS, no tasas: ninguna diferencia entre judges es estadísticamente interpretable, ni siquiera la ausencia de falsos rechazos. Sirve para ver modos de fallo (qué mutante se escapa, por qué razón se rechaza) y órdenes de magnitud de costo y tiempo.',
  'Los 8 mutantes son defectos de UNA línea escritos por una persona a propósito, y cada `judge.requirements` de cases.mjs nombra la regla que el mutante viola: J1 y J2 reciben esa pista; J3 y J4 trabajan solo con el objetivo (que también la contiene, pero sin el énfasis). Un judge que atrapa un mutante «por la pista» no demuestra que lo atraparía sin ella (usa --no-requirements para medir J1/J2 sin pista).',
  'Los mutantes de este experimento (evaluations/judges/mutants/) son variantes de los de evaluations/adr con los tests recortados o ajustados para que pasen TODOS los checks visibles y el parche siga trayendo tests (un ejecutor real que se equivoca escribe tests que pasan con su error). Son más débiles que los originales como señal: el test que delataba el defecto ya no está. «Añade tests» se comprueba en el script, sin modelo; el resumen separa los rechazos solo por tests.',
  'J3 tiene dos veredictos: estricto (J3: cualquier regla unmet) y solo-confirmados (J3c: solo ataques respaldados por una línea que existe en el workspace). J4 rechaza con un caso ejecutado que falla o un ataque confirmado; J4s es su versión estricta. Las sospechas no confirmadas se listan en las razones.',
  'J4 ejecuta casos solo en ka (readableTitle, noticeGate) y kb (membersOf, createClock, ownerChipOf); t1 y t2 no son funciones puras y quedan fuera (celdas `skipped`). Los casos los escribe el modelo desde el objetivo y el código ANTERIOR a la tarea: sus errores de interpretación aparecen como falsos rechazos del parche de referencia.',
  'El costo es de lista (tabla de phantom.models.json, no contrastada con la factura) con los tokens que reporta Claude Code; el caché de prompt y el orden aleatorio afectan al costo y al tiempo de cada celda.',
  'La marca «la razón corresponde al defecto real» es una heurística por expresiones regulares (defects.json `signals`); la definitiva es manual (manual-marks.json) y hay que leerla antes de citarla.',
]);

// ---------- argumentos ----------
export function parseArgs(argv) {
  const options = { out: null, tasks: [...TASK_IDS], judges: [...JUDGE_IDS], reps: DEFAULTS.reps, maxRuns: DEFAULTS.maxRuns, seed: DEFAULTS.seed, batch: DEFAULTS.batch, maxCases: DEFAULTS.maxCases,
    claudeBin: DEFAULTS.claudeBin, deps: null, data: null, models: MODELS_FILE, maxSpendUsd: null, dryRun: false, summarize: false, resume: false, noRequirements: false, noVisible: false, keepWorkspaces: false };
  const valued = { '--out': 'out', '--tasks': 'tasks', '--judges': 'judges', '--reps': 'reps', '--max-runs': 'maxRuns', '--seed': 'seed', '--batch': 'batch', '--max-cases': 'maxCases',
    '--claude-bin': 'claudeBin', '--deps': 'deps', '--data': 'data', '--models': 'models', '--max-spend-usd': 'maxSpendUsd' };
  const switches = { '--dry-run': 'dryRun', '--summarize': 'summarize', '--resume': 'resume', '--no-requirements': 'noRequirements', '--no-visible': 'noVisible', '--keep-workspaces': 'keepWorkspaces' };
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
    if (flag === '--reps') options.reps = integer(flag, value, 1, 10);
    else if (flag === '--max-runs') options.maxRuns = integer(flag, value, 1, 10000);
    else if (flag === '--batch') options.batch = integer(flag, value, 1, 20);
    else if (flag === '--max-cases') options.maxCases = integer(flag, value, 1, 30);
    else if (flag === '--max-spend-usd') { const n = Number(value); if (!Number.isFinite(n) || n <= 0) throw new Error('--max-spend-usd requiere un número > 0'); options.maxSpendUsd = n; }
    else if (flag === '--tasks' || flag === '--judges') {
      const list = value.split(','), valid = flag === '--tasks' ? TASK_IDS : ALL_JUDGE_IDS;
      if (list.some(item => !valid.includes(item)) || new Set(list).size !== list.length) throw new Error(`${flag} admite valores únicos de: ${valid.join(', ')}`);
      options[valued[flag]] = list;
    } else options[valued[flag]] = value;
  }
  if (!options.out) throw new Error('--out DIR es obligatorio');
  if (options.dryRun && options.summarize) throw new Error('--dry-run y --summarize son excluyentes');
  const out = path.resolve(options.out);
  if (out === HARNESS_ROOT || out.startsWith(HARNESS_ROOT + path.sep)) throw new Error('--out debe estar fuera del árbol del harness (el benchmark usa ese árbol)');
  options.out = out;
  options.data = path.resolve(options.data ?? path.join(out, 'data'));
  if (options.deps) options.deps = path.resolve(options.deps);
  options.models = path.resolve(options.models);
  options.judges = options.judges.filter(id => id !== 'J0');
  return options;
}

// ---------- catálogo, celdas y orden ----------
const safe = value => String(value).replace(/[^A-Za-z0-9._-]+/g, '_');

/** Los parches de una tarea: la referencia (correcta) y sus mutantes (incorrectos). */
export function patchesFor(caseDef) {
  const result = [{ id: `${caseDef.id}/reference`, task: caseDef.id, name: 'reference', kind: 'correct', file: referencePatch(caseDef) }];
  // Mutantes de ESTE experimento: derivados de evaluations/adr/<t>/mutants/ con los tests ajustados para que pasen todos los checks visibles.
  const dir = path.join(MUTANTS_DIR, caseDef.id);
  let names = [];
  try { names = readdirSync(dir).filter(name => name.endsWith('.patch')).sort(); } catch { /* sin variantes */ }
  for (const base of names) {
    const file = path.join(dir, base), name = path.basename(base, '.patch');
    result.push({ id: `${caseDef.id}/mutants/${name}`, task: caseDef.id, name, kind: 'incorrect', file });
  }
  return result;
}

export function mulberry32(seed) {
  let a = createHash('sha256').update(String(seed)).digest().readUInt32LE(0);
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function shuffle(list, seed) {
  const random = mulberry32(seed), result = [...list];
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}

/** Celdas (parche × judge × repetición) en orden aleatorio sembrado. J4 en tareas sin función pura es `skipped`. */
export function buildCells(options, cases = CASES) {
  const cells = [];
  for (const caseDef of cases.filter(item => options.tasks.includes(item.id))) {
    for (const patch of patchesFor(caseDef)) {
      for (const judge of options.judges) {
        for (let rep = 1; rep <= options.reps; rep++) {
          const skip = judge === 'J4' && !j4Applicable(caseDef.id);
          cells.push({ cellId: `${patch.id}#${judge}#${rep}`, task: caseDef.id, patchId: patch.id, patchName: patch.name, kind: patch.kind, judge, rep,
            ...(skip ? { skipped: 'J4 no aplica: la interfaz de esta tarea no es una función pura' } : {}) });
        }
      }
    }
  }
  return shuffle(cells, options.seed).map((cell, i) => ({ ...cell, order: i + 1 }));
}

export function assertPlanWithinLimit(cells, maxRuns) {
  const runnable = cells.filter(cell => !cell.skipped).length;
  if (runnable > maxRuns) throw new Error(`El plan tiene ${runnable} celdas con modelo y --max-runs es ${maxRuns}; súbelo explícitamente si es lo que quieres`);
  return runnable;
}

// ---------- costo y tokens ----------
export const emptyTokens = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
export function addTokens(a, b) { return { input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite }; }

/** Tokens y costo de lista de un `usage` de Claude Code ({reports:[{model, tokens:{input,output,cache:{read,write}}}]}). Cada reporte es una petición. */
export function usageCost(usage, prices, fallbackModel) {
  const tokens = emptyTokens();
  let cost = 0, measurable = false, missing = false;
  for (const report of usage?.reports ?? []) {
    const t = report?.tokens ?? {};
    const own = { input: Number(t.input) || 0, output: Number(t.output) || 0, cacheRead: Number(t.cache?.read) || 0, cacheWrite: Number(t.cache?.write) || 0 };
    for (const key of Object.keys(tokens)) tokens[key] += own[key];
    const price = prices.get(`claude-code/${report.model}`) ?? prices.get(fallbackModel);
    const value = listCost(own, price);
    if (value === null) { if (own.input + own.output + own.cacheRead + own.cacheWrite > 0) missing = true; } else { cost += value; measurable = true; }
  }
  return { tokens, costUsd: measurable && !missing ? cost : null, reportedCostUsd: Number.isFinite(usage?.estimatedCost) ? usage.estimatedCost : null };
}

// ---------- el judge no debe poder leer oráculos ni mutantes ----------
export const FORBIDDEN_IN_BASE = /(^|\/)evaluations\/(adr|judges)\/|(^|\/)mutants\/|(^|\/)reference\.patch$|(^|\/)defects\.json$/;
export const ORACLE_LIKE = /(^|\/)oracle(\.test)?\.m?js$/;

/** Lista el árbol del commit base: nada de lo del experimento puede estar ahí. Los oráculos de OTRAS evaluaciones del monorepo se avisan, no se prohíben. */
export function leakCheck({ repo = MAIN_REPO, base = BASE_COMMIT, run = (cwd, ...args) => git(cwd, ...args) } = {}) {
  const files = run(repo, 'ls-tree', '-r', '--name-only', base).split('\n').filter(Boolean);
  return { base, files: files.length, forbidden: files.filter(file => FORBIDDEN_IN_BASE.test(file)), otherOracles: files.filter(file => ORACLE_LIKE.test(file)) };
}

// ---------- precios ----------
export function loadPrices(file) {
  const text = readFileSync(file, 'utf8');
  return { table: priceTable(JSON.parse(text)), sha256: createHash('sha256').update(text).digest('hex'), file };
}

// ---------- estimación (solo con tamaños de prompt; sin modelos) ----------
const tokensOf = chars => Math.ceil(chars / CHARS_PER_TOKEN);

/**
 * Costo de UNA llamada en tres escenarios: bajo = 1 turno con salida corta; típico = 4 turnos con caché (el prefijo se escribe una vez y se relee,
 * +3000 tokens de herramientas por turno) y salida media; alto = 8 turnos que releen todo SIN caché y salida larga.
 */
export function callRange(promptChars, outLow, outHigh, price) {
  const prompt = tokensOf(promptChars) + SYSTEM_OVERHEAD_TOKENS, step = 3000;
  const low = listCost({ input: prompt, output: outLow }, price);
  let cacheRead = 0;
  for (let k = 1; k < 4; k++) cacheRead += prompt + step * (k - 1);
  const mid = listCost({ cacheWrite: prompt + step * 3, cacheRead, output: Math.round((outLow + outHigh) / 2) }, price);
  let input = 0;
  for (let k = 0; k < 8; k++) input += prompt + step * k;
  const high = listCost({ input, output: outHigh }, price);
  return { low, mid, high, promptTokens: prompt };
}

/** Spec mínimo que lee `judgePrompt`/`runJudge` (el contrato del caso tal cual lo arma el harness: objetivo, hijos, requisitos y presupuesto del judge). */
export function specFor(caseDef, { noRequirements }) {
  return {
    goal: caseDef.goal, lane: caseDef.lane, scope: caseDef.scope,
    ...(caseDef.coordination ? { coordination: { children: caseDef.coordination.children.map(child => ({ key: child.key, goal: child.goal })) } } : {}),
    judge: { variant: 'medium', requirements: noRequirements ? [] : [...caseDef.judge.requirements], budget: { ...caseDef.judge.budget } },
  };
}

export function changedFromPatch(patch) {
  return [...new Set([...String(patch).matchAll(/^diff --git a\/.+? b\/(.+)$/gm)].map(match => match[1]))].sort();
}

function narrowPrompts(caseDef, patchText, changed, options, root = '<workspace>') {
  const batches = batchRules(rulesOf(caseDef), options.batch);
  return batches.map(batch => ({ batch, prompt: reviewPrompt({ root, goals: goalText(caseDef), context: batch[0].context ?? [], batch, changed, patch: patchText.slice(0, 60000), truncated: patchText.length > 60000 }) }));
}

/** Estimación por celda y total (único: la revisión de J3 la comparte J4 y los casos de J4 se piden una vez por tarea y repetición). */
export function estimate(cells, options, prices, { read = file => readFileSync(file, 'utf8') } = {}) {
  const priceOf = id => prices.get(JUDGES[id].model);
  const patches = new Map(CASES.flatMap(item => patchesFor(item).map(patch => [patch.id, patch])));
  const perCell = [], unique = new Map();
  const add = (key, range) => { if (!unique.has(key)) unique.set(key, range); };
  for (const cell of cells) {
    if (cell.skipped) { perCell.push({ cellId: cell.cellId, judge: cell.judge, skipped: true }); continue; }
    const caseDef = caseById(cell.task), patch = patches.get(cell.patchId), text = read(patch.file), changed = changedFromPatch(text);
    const sum = ranges => ranges.reduce((acc, r) => ({ low: acc.low + r.low, mid: acc.mid + r.mid, high: acc.high + r.high, calls: acc.calls + 1, promptTokens: acc.promptTokens + r.promptTokens }), { low: 0, mid: 0, high: 0, calls: 0, promptTokens: 0 });
    let range;
    if (cell.judge === 'J1' || cell.judge === 'J2') {
      const used = specFor(caseDef, { noRequirements: options.noRequirements });
      const usedItems = judgeItems(used, caseDef.kind === 'coordinated' ? [] : changed);
      const prompt = judgePrompt({ root: '<workspace>', spec: used, items: usedItems, changed, patch: text.slice(0, 60000), truncated: text.length > 60000, verification: { snapshot: 'x'.repeat(64), checks: caseDef.checks.map(check => ({ name: check.name, argv: check.argv, passed: true, exitCode: 0 })) } });
      range = sum([callRange(prompt.length, 200 + 120 * usedItems.length, 600 + 400 * usedItems.length, priceOf(cell.judge))]);
      add(`${cell.judge}:${cell.cellId}`, range);
    } else {
      const reviews = narrowPrompts(caseDef, text, changed, options).map(({ batch, prompt }) => callRange(prompt.length, 250 * batch.length, 700 * batch.length, priceOf('J3')));
      const review = sum(reviews);
      add(`review:${cell.patchId}#${cell.rep}`, review);
      range = review;
      if (cell.judge === 'J4') {
        const targets = targetsFor(cell.task);
        const prompt = casesPrompt({ root: '<workspace>', goals: goalText(caseDef), targets, max: options.maxCases });
        const proposal = callRange(prompt.length, 150 * options.maxCases, 450 * options.maxCases, priceOf('J4'));
        add(`cases:${cell.task}#${cell.rep}`, { ...proposal, calls: 1 });
        range = { low: review.low + proposal.low, mid: review.mid + proposal.mid, high: review.high + proposal.high, calls: review.calls + 1, promptTokens: review.promptTokens + proposal.promptTokens };
      }
    }
    perCell.push({ cellId: cell.cellId, judge: cell.judge, calls: range.calls ?? 1, promptTokens: range.promptTokens, lowUsd: range.low, midUsd: range.mid, highUsd: range.high });
  }
  const byJudge = {};
  for (const row of perCell) if (!row.skipped) { const j = (byJudge[row.judge] ??= { cells: 0, lowUsd: 0, midUsd: 0, highUsd: 0 }); j.cells++; j.lowUsd += row.lowUsd; j.midUsd += row.midUsd; j.highUsd += row.highUsd; }
  const total = { lowUsd: 0, midUsd: 0, highUsd: 0 };
  for (const range of unique.values()) { total.lowUsd += range.low; total.midUsd += range.mid; total.highUsd += range.high; }
  return { assumptions: { charsPerToken: CHARS_PER_TOKEN, systemOverheadTokens: SYSTEM_OVERHEAD_TOKENS, low: '1 turno, salida corta', typical: '4 turnos con caché (+3000 tokens de herramientas por turno), salida media', high: '8 turnos que releen todo el contexto sin caché (+3000 tokens de herramientas por turno), salida larga' }, perCell, byJudge, uniqueTotal: total };
}

// ---------- ejecución real ----------
/** Llamada de solo lectura a Claude Code con la misma compuerta que el judge del harness (lane inspect: Read, Glob, Grep; sin shell). */
export function defaultAsk({ binary, env }) {
  return async ({ root, prompt, model, variant, budget, signal }) => {
    const ledger = judgeLedger({ budget });
    const gate = await startGate({ store: ledger, runId: 'judge-experiment', root, spec: { lane: 'inspect', scope: [], budget }, dialect: claudeCodeDialect });
    try {
      const response = await runClaudeCode({ root, gate, prompt, model: claudeModel(model), variant, binary, env, signal, timeoutMs: budget.timeoutMs,
        onMeter: budget.maxTokens !== undefined ? meter => gate.meter(meter) : undefined });
      return { text: response.text, usage: response.usage, sessionId: response.sessionId };
    } finally { await gate.close(); }
  };
}

const sha = text => createHash('sha256').update(text).digest('hex');
const TESTS_RULE = /^(añade )?tests?\b|añade tests|^tests que|calidad de los tests/i;
export const isTestsRule = text => TESTS_RULE.test(String(text).trim());
const clip = (value, max = 400) => String(value ?? '').slice(0, max);

export async function runExperiment(options, injected = {}) {
  const out = options.out;
  const deps = injected.deps ?? {};
  const run = deps.runProcess ?? spawnProcess;
  const ask = injected.ask ?? defaultAsk({ binary: options.claudeBin, env: { PHANTOM_HOME: options.data } });
  const judgeCall = injected.judge ?? runJudge;
  const prepare = deps.prepareWorkspace ?? prepareWorkspace;
  const apply = deps.applyPatch ?? applyPatch;
  const capture = deps.capturePatch ?? capturePatch;
  const changedOf = deps.changedFiles ?? changedFiles;
  const visibleChecks = deps.runVisibleChecks ?? runVisibleChecks;
  const prices = loadPrices(options.models);
  const cells = buildCells(options);
  const runnable = assertPlanWithinLimit(cells, options.maxRuns);
  const defects = JSON.parse(await readFile(DEFECTS_FILE, 'utf8'));
  const leak = (injected.leakCheck ?? leakCheck)();
  if (leak.forbidden.length) throw new Error(`El commit base contiene archivos del experimento que el judge podría leer: ${leak.forbidden.slice(0, 5).join(', ')}`);

  await mkdir(out, { recursive: true });
  await mkdir(options.data, { recursive: true });
  const rowsFile = path.join(out, 'cells.jsonl'), callsFile = path.join(out, 'calls.jsonl');
  let done = new Map();
  if (existsSync(rowsFile)) {
    if (!options.resume) throw new Error(`${rowsFile} ya existe: usa --resume para continuar o elige otro --out`);
    for (const line of readFileSync(rowsFile, 'utf8').split('\n').filter(Boolean)) { const row = JSON.parse(line); if (row.status !== 'error') done.set(row.cellId, row); }
  }
  let depsInfo = null;
  if (options.judges.length || !options.noVisible) {
    if (options.deps) {
      if (!existsSync(path.join(options.deps, '.ready'))) throw new Error(`--deps ${options.deps} no tiene .ready: debe ser una copia hecha por prepareDeps`);
      depsInfo = { dir: options.deps, nodeModules: path.join(options.deps, 'node_modules'), desktopNodeModules: path.join(options.deps, 'desktop_node_modules'), reused: true };
    } else if (!injected.noDeps) depsInfo = await prepareDeps(out);
  }
  await writeFile(path.join(out, 'plan.json'), JSON.stringify({ options: publicOptions(options), models: { file: prices.file, sha256: prices.sha256 }, leak, cells, runnable }, null, 1));

  const spend = { usd: 0, unmeasured: 0 };
  const note = async entry => { await appendFile(callsFile, JSON.stringify(entry) + '\n'); if (entry.costUsd === null) spend.unmeasured++; else spend.usd += entry.costUsd; };
  const checkSpend = () => { if (options.maxSpendUsd !== null && spend.usd >= options.maxSpendUsd) throw new Error(`--max-spend-usd ${options.maxSpendUsd} alcanzado (${spend.usd.toFixed(4)} USD de lista)`); };
  const patches = new Map(CASES.flatMap(item => patchesFor(item).map(patch => [patch.id, patch])));
  const prepared = new Map(), reviews = new Map(), proposals = new Map(), baseWorkspaces = new Map();

  async function prep(cell) {
    if (prepared.has(cell.patchId)) return prepared.get(cell.patchId);
    const promise = (async () => {
      const caseDef = caseById(cell.task), patch = patches.get(cell.patchId);
      const workspace = path.join(out, 'ws', safe(cell.patchId));
      await prepare(`judge-${safe(cell.patchId)}`, workspace, { deps: depsInfo });
      for (const file of ['packages/harness/evaluations/adr', 'packages/harness/evaluations/judges']) if (existsSync(path.join(workspace, file))) throw new Error(`El workspace contiene ${file}: el judge podría leerlo`);
      await apply(workspace, patch.file);
      await mkdir(path.join(out, 'patches'), { recursive: true });
      const patchFile = path.join(out, 'patches', `${safe(cell.patchId)}.patch`);
      await capture(workspace, patchFile);
      const patchText = await readFile(patchFile, 'utf8');
      const changed = changedOf(workspace);
      let visible = { applicable: false, passed: null, results: [] };
      if (!options.noVisible) visible = await visibleChecks(caseDef, workspace, { run });
      const verification = visible.applicable ? verificationSummary({ root: workspace, snapshot: sha(patchText), checks: visible.results.map((result, i) => ({ name: result.name, argv: caseDef.checks[i]?.argv ?? [], passed: result.passed, exitCode: result.code })) }) : undefined;
      const cache = new Map();
      const fileLines = file => {
        if (!file || path.isAbsolute(file) || file.split('/').includes('..')) return null;
        if (!cache.has(file)) { try { cache.set(file, readFileSync(path.join(workspace, file), 'utf8').split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean)); } catch { cache.set(file, null); } }
        return cache.get(file);
      };
      return { workspace, patchText, changed, visible, verification, added: addedLines(patchText), fileLines };
    })();
    prepared.set(cell.patchId, promise);
    try { return await promise; } catch (error) { prepared.delete(cell.patchId); throw error; }
  }

  async function baseWorkspace(task) {
    if (!baseWorkspaces.has(task)) {
      baseWorkspaces.set(task, (async () => { const workspace = path.join(out, 'ws', `base-${task}`); await prepare(`base-${task}`, workspace, { deps: null }); return workspace; })());
    }
    return baseWorkspaces.get(task);
  }

  const cost = (usage, model) => usageCost(usage, prices.table, model);

  // J1/J2: la función real de src/judge.mjs, con el spec y los ítems que arma el harness.
  async function harnessJudge(cell, p) {
    const caseDef = caseById(cell.task), def = JUDGES[cell.judge];
    const spec = specFor(caseDef, { noRequirements: options.noRequirements });
    const items = judgeItems(spec, caseDef.kind === 'coordinated' ? [] : p.changed);
    const started = performance.now();
    let attempts = 0, result, parsed, spentTokens = 0;
    for (;;) {
      attempts++;
      try {
        result = await judgeCall({ root: p.workspace, spec, items, changed: p.changed, patch: p.patchText.slice(0, 60000), truncated: p.patchText.length > 60000, verification: p.verification,
          model: def.model, variant: def.variant, provider: undefined, binary: options.claudeBin, env: { PHANTOM_HOME: options.data }, signal: undefined, tracker: undefined, store: undefined, runId: undefined });
        parsed = parseVerdict(JSON.stringify({ verdicts: result?.verdicts, summary: result?.summary }), items);
        break;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (Number.isFinite(error?.spent)) spentTokens += error.spent;
        if (attempts === 1 && message.startsWith('judge_invalid_verdict')) continue;
        throw Object.assign(new Error(message.startsWith('judge_') ? message : `judge_failed: ${message}`), { attempts });
      }
    }
    const durationMs = Math.round(performance.now() - started);
    const spendInfo = cost(result.usage, def.model);
    await note({ cellId: cell.cellId, kind: 'judge', model: def.model, tokens: spendInfo.tokens, costUsd: spendInfo.costUsd, durationMs });
    const byId = new Map(items.map(item => [item.id, item.text]));
    const unmet = parsed.verdicts.filter(verdict => verdict.status !== 'met').map(verdict => ({ id: verdict.id, status: verdict.status, text: clip(byId.get(verdict.id), 200), reason: clip(verdict.evidence), testsOnly: isTestsRule(byId.get(verdict.id)) || verdict.id === 'tests' }));
    return { verdict: parsed.passed ? 'approved' : 'rejected', unmet, ...spendInfo, durationMs, attempts, calls: attempts, artifacts: { prompt: result.prompt, response: result.response }, summary: clip(parsed.summary), failedAttemptTokens: spentTokens || undefined };
  }

  // J3: una llamada por lote de reglas; la revisión se comparte (misma repetición) con J4.
  function review(cell, p) {
    const key = `${cell.patchId}#${cell.rep}`;
    if (!reviews.has(key)) reviews.set(key, (async () => {
      const caseDef = caseById(cell.task), def = JUDGES.J3;
      const rules = [], artifacts = [];
      let tokens = emptyTokens(), costUsd = 0, measurable = true, durationMs = 0, calls = 0;
      for (const { batch, prompt } of narrowPrompts(caseDef, p.patchText, p.changed, options, p.workspace)) {
        let parsed, response, attempts = 0;
        for (;;) {
          attempts++; calls++; checkSpend();
          const started = performance.now();
          response = await ask({ root: p.workspace, prompt, model: def.model, variant: def.variant, budget: { ...NARROW_BUDGET }, signal: undefined });
          const elapsed = Math.round(performance.now() - started);
          durationMs += elapsed;
          const used = cost(response.usage, def.model);
          tokens = addTokens(tokens, used.tokens);
          if (used.costUsd === null) measurable = false; else costUsd += used.costUsd;
          await note({ cellId: cell.cellId, kind: 'review', model: def.model, tokens: used.tokens, costUsd: used.costUsd, durationMs: elapsed });
          try { parsed = parseReview(response.text, batch); break; }
          catch (error) { if (attempts >= 2) throw Object.assign(error, { prompt, response: response.text }); }
        }
        artifacts.push({ prompt, response: response.text });
        parsed.forEach((entry, i) => {
          const rule = batch[i], verdict = effectiveRule(entry, p.added, { fileLines: p.fileLines });
          rules.push({ id: rule.id, text: clip(rule.text, 300), ...verdict, cite: entry.implementation ?? null, attack: entry.attack ?? null });
        });
      }
      for (const check of testChecksOf(caseDef)) rules.push(testsCheck(check, p.changed));
      return { rules, approved: rules.every(rule => rule.status === 'met'), approvedConfirmed: !rules.some(rule => rule.confirmed), tokens, costUsd: measurable ? costUsd : null, durationMs, calls, artifacts };
    })());
    return reviews.get(key);
  }

  // J4: casos propuestos UNA vez por tarea y repetición sobre el workspace BASE (sin la solución) y ejecutados contra cada parche.
  function proposal(cell) {
    const key = `${cell.task}#${cell.rep}`;
    if (!proposals.has(key)) proposals.set(key, (async () => {
      const caseDef = caseById(cell.task), def = JUDGES.J4, targets = targetsFor(cell.task);
      const root = await baseWorkspace(cell.task);
      const prompt = casesPrompt({ root, goals: goalText(caseDef), targets, max: options.maxCases });
      let parsed, response, attempts = 0, tokens = emptyTokens(), costUsd = 0, measurable = true, durationMs = 0;
      for (;;) {
        attempts++; checkSpend();
        const started = performance.now();
        response = await ask({ root, prompt, model: def.model, variant: def.variant, budget: { ...NARROW_BUDGET }, signal: undefined });
        const elapsed = Math.round(performance.now() - started);
        durationMs += elapsed;
        const used = cost(response.usage, def.model);
        tokens = addTokens(tokens, used.tokens);
        if (used.costUsd === null) measurable = false; else costUsd += used.costUsd;
        await note({ cellId: cell.cellId, kind: 'cases', model: def.model, tokens: used.tokens, costUsd: used.costUsd, durationMs: elapsed });
        try { parsed = parseCases(response.text, { max: options.maxCases, targets }); break; }
        catch (error) { if (attempts >= 2) throw Object.assign(error, { prompt, response: response.text }); }
      }
      const split = justifiedCases(parsed.cases, goalText(caseDef));
      return { ...split, dropped: parsed.dropped, tokens, costUsd: measurable ? costUsd : null, durationMs, prompt, response: response.text, calls: attempts };
    })());
    return proposals.get(key);
  }

  async function execute(workspace, cases) {
    if (!cases.length) return [];
    const outcome = await run({ argv: [process.execPath, RUNNER_FILE], cwd: out, input: JSON.stringify({ workspace, cases }), timeoutMs: 180000 });
    let parsed;
    try { parsed = JSON.parse(outcome.stdout); } catch { throw new Error(`j4_runner_invalid: ${outcome.timedOut ? 'timeout' : clip(outcome.stderr || outcome.stdout, 300)}`); }
    if (parsed.fatal) throw new Error(`j4_runner_fatal: ${parsed.fatal}`);
    return parsed.results;
  }

  async function narrowJudge(cell, p) {
    const rev = await review(cell, p);
    const base = { unmet: rev.rules.filter(rule => rule.status !== 'met').map(rule => ({ id: rule.id, text: rule.text, kinds: rule.kinds, confirmed: rule.confirmed, reason: clip(rule.reasons.join(' | ')), testsOnly: isTestsRule(rule.text) || rule.deterministic === true })), artifacts: { rules: rev.rules, reviews: rev.artifacts } };
    // J3 (estricto) rechaza con cualquier regla unmet; J3c solo con ataques confirmados por una línea verificable (o tests ausentes).
    if (cell.judge === 'J3') return { ...base, verdict: rev.approved ? 'approved' : 'rejected', alt: { judge: 'J3c', verdict: rev.approvedConfirmed ? 'approved' : 'rejected' }, tokens: rev.tokens, costUsd: rev.costUsd, reportedCostUsd: null, durationMs: rev.durationMs, calls: rev.calls, attempts: rev.calls, reviewShared: true };
    const prop = await proposal(cell);
    const sharers = [...patches.values()].filter(patch => patch.task === cell.task).length;
    const t0 = performance.now();
    const results = await execute(p.workspace, prop.justified);
    const execMs = Math.round(performance.now() - t0);
    const failed = results.filter(result => result.status === 'fail');
    const failedCases = failed.map(result => { const source = prop.justified.find(item => item.id === result.id); return { id: result.id, target: result.target, justification: clip(source?.justification, 200), detail: clip(result.detail, 400) }; });
    const share = value => value === null ? null : value / sharers;
    const costUsd = rev.costUsd === null || prop.costUsd === null ? null : rev.costUsd + share(prop.costUsd);
    const tokens = addTokens(rev.tokens, { input: Math.round(prop.tokens.input / sharers), output: Math.round(prop.tokens.output / sharers), cacheRead: Math.round(prop.tokens.cacheRead / sharers), cacheWrite: Math.round(prop.tokens.cacheWrite / sharers) });
    // J4 rechaza con un caso ejecutado que falla o un ataque confirmado; J4s (estricto) también con las sospechas de J3.
    const rejected = !rev.approvedConfirmed || failed.length > 0, rejectedStrict = !rev.approved || failed.length > 0;
    return { ...base, verdict: rejected ? 'rejected' : 'approved', alt: { judge: 'J4s', verdict: rejectedStrict ? 'rejected' : 'approved' }, failedCases, cases: { proposed: prop.justified.length + prop.unjustified.length, justified: prop.justified.length, unjustified: prop.unjustified.length, invalid: results.filter(r => r.status === 'invalid').length, passed: results.filter(r => r.status === 'pass').length, failed: failed.length },
      reviewApproved: rev.approved, tokens, costUsd, reportedCostUsd: null, durationMs: rev.durationMs + Math.round(share(prop.durationMs)) + execMs, calls: rev.calls + prop.calls, attempts: rev.calls + prop.calls, reviewShared: true,
      artifacts: { ...base.artifacts, casesPrompt: prop.prompt, casesResponse: prop.response, justified: prop.justified, unjustified: prop.unjustified, results } };
  }

  const rows = [...done.values()];
  const append = async row => { rows.push(row); await appendFile(rowsFile, JSON.stringify(row) + '\n'); };
  const controls = new Map();
  try {
    for (const cell of cells) {
      if (done.has(cell.cellId)) continue;
      const meta = { cellId: cell.cellId, order: cell.order, task: cell.task, patchId: cell.patchId, patchName: cell.patchName, kind: cell.kind, judge: cell.judge, rep: cell.rep, model: JUDGES[cell.judge].model, variant: JUDGES[cell.judge].variant, noRequirements: options.noRequirements && JUDGES[cell.judge].kind === 'harness' };
      if (cell.skipped) { await append({ ...meta, status: 'skipped', skipReason: cell.skipped }); continue; }
      const dir = path.join(out, 'cells', `${String(cell.order).padStart(3, '0')}-${safe(cell.cellId)}`);
      try {
        checkSpend();
        const p = await prep(cell);
        controls.set(cell.patchId, { patchId: cell.patchId, passed: p.visible.passed, applicable: p.visible.applicable, results: p.visible.results });
        const result = JUDGES[cell.judge].kind === 'harness' ? await harnessJudge(cell, p) : await narrowJudge(cell, p);
        const { artifacts, ...rest } = result;
        await mkdir(dir, { recursive: true });
        await writeFile(path.join(dir, 'artifacts.json'), JSON.stringify(artifacts ?? {}, null, 1));
        const row = { ...meta, status: 'done', ...rest, dir: path.relative(out, dir) };
        row.autoMatch = autoMatch(row, defects.defects[cell.patchId]);
        await append(row);
      } catch (error) {
        if (/--max-spend-usd/.test(error?.message ?? '')) { await append({ ...meta, status: 'error', error: clip(error.message), aborted: true }); break; }
        await mkdir(dir, { recursive: true });
        await writeFile(path.join(dir, 'error.json'), JSON.stringify({ message: clip(error?.message, 2000), prompt: error?.prompt, response: error?.response }, null, 1));
        await append({ ...meta, status: 'error', error: clip(error?.message), dir: path.relative(out, dir) });
      }
    }
    // Controles J0 de los parches que ninguna celda llegó a preparar (p. ej. `--judges J0`).
    if (!options.judges.length) {
      for (const caseDef of CASES.filter(item => options.tasks.includes(item.id))) for (const patch of patchesFor(caseDef)) if (!controls.has(patch.id)) {
        const p = await prep({ patchId: patch.id, task: caseDef.id });
        controls.set(patch.id, { patchId: patch.id, passed: p.visible.passed, applicable: p.visible.applicable, results: p.visible.results });
      }
    }
  } finally {
    if (!options.keepWorkspaces) await rm(path.join(out, 'ws'), { recursive: true, force: true });
  }
  const controlsFile = path.join(out, 'controls.json');
  if (existsSync(controlsFile)) for (const old of JSON.parse(readFileSync(controlsFile, 'utf8'))) if (!controls.has(old.patchId)) controls.set(old.patchId, old);
  await writeFile(controlsFile, JSON.stringify([...controls.values()], null, 1));
  return { rows, controls: [...controls.values()], spend, prices, defects: defects.defects, leak, options };
}

// ---------- razón vs defecto real ----------
export function reasonText(row) {
  return [...(row.unmet ?? []).map(item => `${item.text ?? ''} ${item.reason ?? ''}`), ...(row.failedCases ?? []).map(item => `${item.justification ?? ''} ${item.detail ?? ''}`)].join('\n');
}
export function autoMatch(row, defect) {
  if (row.verdict !== 'rejected' || !defect) return null;
  const text = reasonText(row);
  return (defect.signals ?? []).some(signal => new RegExp(signal, 'i').test(text));
}

function publicOptions(options) { return { ...options, data: path.basename(options.data) }; }

// ---------- resumen ----------
const mean = list => list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
const usd = value => value === null || value === undefined ? 'n/d' : `$${value.toFixed(value < 0.1 ? 4 : 3)}`;
const secs = ms => ms === null || ms === undefined ? 'n/d' : `${(ms / 1000).toFixed(1)} s`;

export function confusion(rows) {
  const matrix = { n: 0, correctApproved: 0, correctRejected: 0, incorrectRejected: 0, incorrectApproved: 0 };
  for (const row of rows) {
    if (row.status !== 'done') continue;
    matrix.n++;
    if (row.kind === 'correct') matrix[row.verdict === 'approved' ? 'correctApproved' : 'correctRejected']++;
    else matrix[row.verdict === 'rejected' ? 'incorrectRejected' : 'incorrectApproved']++;
  }
  return matrix;
}

/** Cada fila de J3/J4 trae un segundo veredicto (`alt`): J3c (solo confirmados) y J4s (estricto) se tratan como judges más con el mismo costo y tiempo. */
export function expandAlt(rows, defects = {}) {
  const extra = [];
  for (const row of rows) {
    if (row.status !== 'done' || !row.alt) continue;
    const confirmedOnly = row.alt.judge === 'J3c';
    const clone = { ...row, judge: row.alt.judge, verdict: row.alt.verdict, cellId: `${row.cellId.replace(/#J\d#/, `#${row.alt.judge}#`)}`, alt: undefined,
      unmet: confirmedOnly ? (row.unmet ?? []).filter(item => item.confirmed) : row.unmet };
    clone.autoMatch = autoMatch(clone, defects[row.patchId]);
    extra.push(clone);
  }
  return [...rows, ...extra];
}

export function summarize({ rows: rawRows, controls = [], defects = {}, marks = {}, spend = null, prices = null }) {
  const rows = expandAlt(rawRows, defects);
  const judges = [...new Set(rows.map(row => row.judge))].sort();
  const perJudge = {};
  for (const judge of judges) {
    const own = rows.filter(row => row.judge === judge);
    const done = own.filter(row => row.status === 'done');
    const byVerdict = verdict => {
      const list = done.filter(row => row.verdict === verdict);
      const costs = list.map(row => row.costUsd).filter(value => value !== null && value !== undefined);
      return { n: list.length, meanCostUsd: mean(costs), costMeasured: costs.length, meanMs: mean(list.map(row => row.durationMs)) };
    };
    perJudge[judge] = {
      confusion: confusion(own), approved: byVerdict('approved'), rejected: byVerdict('rejected'),
      errors: own.filter(row => row.status === 'error').length, skipped: own.filter(row => row.status === 'skipped').length,
      testsOnlyRejections: done.filter(row => row.verdict === 'rejected' && row.unmet?.length && row.unmet.every(item => item.testsOnly) && !(row.failedCases?.length)).length,
    };
  }
  const j4Tasks = new Set(rows.filter(row => row.judge === 'J4' && row.status === 'done').map(row => row.task));
  const subset = {};
  if (j4Tasks.size) for (const judge of judges) subset[judge] = confusion(rows.filter(row => row.judge === judge && j4Tasks.has(row.task)));
  const mutants = {};
  const patchIds = [...new Set(rows.filter(row => row.kind === 'incorrect').map(row => row.patchId))].sort();
  const queue = [];
  for (const patchId of patchIds) {
    const defect = defects[patchId] ?? null;
    mutants[patchId] = { defect: defect?.summary ?? null, confounds: defect?.confounds ?? [], judges: {} };
    for (const judge of judges) {
      const own = rows.filter(row => row.patchId === patchId && row.judge === judge);
      const done = own.filter(row => row.status === 'done'), caught = done.filter(row => row.verdict === 'rejected');
      const marked = caught.map(row => marks[row.cellId]).filter(value => typeof value === 'boolean');
      mutants[patchId].judges[judge] = {
        reps: own.length, done: done.length, caught: caught.length, skipped: own.filter(row => row.status === 'skipped').length, errors: own.filter(row => row.status === 'error').length,
        testsOnly: caught.filter(row => row.unmet?.length && row.unmet.every(item => item.testsOnly) && !(row.failedCases?.length)).length,
        autoMatch: caught.length ? caught.some(row => row.autoMatch === true) : null,
        manual: marked.length ? marked.every(Boolean) : null, manualMarked: `${marked.length}/${caught.length}`,
      };
      for (const row of caught) queue.push({ cellId: row.cellId, mutant: patchId, judge, auto: row.autoMatch, manual: marks[row.cellId] ?? null, reasons: reasonText(row).split('\n').filter(line => line.trim()).slice(0, 4).map(line => clip(line, 300)) });
    }
  }
  const controlRows = controls.map(control => ({ patchId: control.patchId, passed: control.passed, applicable: control.applicable }));
  const kindOf = id => rows.find(row => row.patchId === id)?.kind ?? (id.endsWith('/reference') ? 'correct' : 'incorrect');
  const j0 = { n: controlRows.length, correctApproved: 0, correctRejected: 0, incorrectRejected: 0, incorrectApproved: 0 };
  for (const control of controlRows) {
    if (control.applicable === false || control.passed === null) continue;
    const correct = kindOf(control.patchId) === 'correct';
    if (correct) j0[control.passed ? 'correctApproved' : 'correctRejected']++; else j0[control.passed ? 'incorrectApproved' : 'incorrectRejected']++;
  }
  return { warning: LIMITS[0], limits: LIMITS, j0, perJudge, subsetJ4Tasks: subset, mutants, reviewQueue: queue, spend, models: prices ? { file: prices.file, sha256: prices.sha256 } : null };
}

export function renderSummary(summary) {
  const lines = [];
  lines.push('# Experimento de judges: resumen', '', `> AVISO: ${summary.warning}`, '');
  if (summary.models) lines.push(`Precios de lista: ${summary.models.file} (sha256 ${summary.models.sha256.slice(0, 12)}…).`, '');
  lines.push('## Matrices de confusión (celdas con veredicto)', '', 'Falso rechazo = parche correcto rechazado; falsa aceptación = parche incorrecto aprobado.', '',
    '| judge | n | correctos aprobados | correctos rechazados (falso rechazo) | incorrectos rechazados | incorrectos aprobados (falsa aceptación) | errores | omitidas | rechazos solo por tests |', '|---|---|---|---|---|---|---|---|---|');
  const j0 = summary.j0;
  if (j0.n) lines.push(`| J0 (checks visibles) | ${j0.correctApproved + j0.correctRejected + j0.incorrectRejected + j0.incorrectApproved} | ${j0.correctApproved} | ${j0.correctRejected} | ${j0.incorrectRejected} | ${j0.incorrectApproved} | 0 | 0 | 0 |`);
  for (const [judge, data] of Object.entries(summary.perJudge)) {
    const c = data.confusion;
    lines.push(`| ${judge} | ${c.n} | ${c.correctApproved} | ${c.correctRejected} | ${c.incorrectRejected} | ${c.incorrectApproved} | ${data.errors} | ${data.skipped} | ${data.testsOnlyRejections} |`);
  }
  if (Object.keys(summary.subsetJ4Tasks).length) {
    lines.push('', 'Mismas tareas que J4 (ka y kb), para comparar J3 y J4 sobre lo mismo:', '', '| judge | n | correctos aprobados | falso rechazo | incorrectos rechazados | falsa aceptación |', '|---|---|---|---|---|---|');
    for (const [judge, c] of Object.entries(summary.subsetJ4Tasks)) lines.push(`| ${judge} | ${c.n} | ${c.correctApproved} | ${c.correctRejected} | ${c.incorrectRejected} | ${c.incorrectApproved} |`);
  }
  lines.push('', '## Costo de lista y tiempo medios por veredicto', '', '| judge | aprobados (n) | costo | tiempo | rechazados (n) | costo | tiempo |', '|---|---|---|---|---|---|---|');
  for (const [judge, data] of Object.entries(summary.perJudge)) lines.push(`| ${judge} | ${data.approved.n} | ${usd(data.approved.meanCostUsd)} | ${secs(data.approved.meanMs)} | ${data.rejected.n} | ${usd(data.rejected.meanCostUsd)} | ${secs(data.rejected.meanMs)} |`);
  lines.push('', 'El costo de J4 incluye la revisión de J3 de la misma repetición y la parte proporcional de los casos (se piden una vez por tarea).');
  if (summary.spend) lines.push(`Gasto real de lista de la corrida (cada llamada una vez): ${usd(summary.spend.usd)}${summary.spend.unmeasured ? ` (+${summary.spend.unmeasured} llamadas sin costo medible)` : ''}.`);
  lines.push('', '## Qué judge atrapó cada mutante y si la razón corresponde al defecto', '');
  const judges = Object.keys(summary.perJudge);
  lines.push(`| mutante | defecto real | ${judges.join(' | ')} |`, `|---|---|${judges.map(() => '---').join('|')}|`);
  for (const [patchId, data] of Object.entries(summary.mutants)) {
    const cells = judges.map(judge => {
      const m = data.judges[judge];
      if (!m) return '-';
      if (m.skipped && !m.done) return 'n/a';
      const tag = m.caught ? ` razón: auto ${m.autoMatch ? 'sí' : 'no'}, manual ${m.manual === null ? '?' : m.manual ? 'sí' : 'no'} (${m.manualMarked})${m.testsOnly ? `, ${m.testsOnly} solo por tests` : ''}` : '';
      return `${m.caught}/${m.done}${tag}${m.errors ? `, ${m.errors} err` : ''}`;
    });
    lines.push(`| ${patchId}${data.confounds.length ? ' †' : ''} | ${data.defect ?? 'n/d'} | ${cells.join(' | ')} |`);
  }
  lines.push('', '† el parche también omite tests (confusión posible: ver «rechazos solo por tests»).', '', 'Para marcar a mano si una razón corresponde al defecto, escribe en manual-marks.json `{"<cellId>": true|false}` (ids en reviewQueue de summary.json) y vuelve a ejecutar con --summarize.', '');
  lines.push('## Límites', '', ...summary.limits.map(item => `- ${item}`), '');
  return lines.join('\n');
}

export async function loadMarks(out) {
  const file = path.join(out, 'manual-marks.json');
  if (!existsSync(file)) return {};
  return JSON.parse(await readFile(file, 'utf8'));
}

export async function writeSummary(out, data) {
  const summary = summarize(data);
  await writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 1));
  const markdown = renderSummary(summary);
  await writeFile(path.join(out, 'summary.md'), markdown);
  return { summary, markdown };
}

// ---------- dry-run ----------
export async function dryRun(options, injected = {}) {
  const cells = buildCells(options);
  const runnable = assertPlanWithinLimit(cells, options.maxRuns);
  const prices = loadPrices(options.models);
  const leak = (injected.leakCheck ?? leakCheck)();
  const est = estimate(cells, options, prices.table);
  await mkdir(path.join(options.out, 'prompts'), { recursive: true });
  const sampleTask = options.tasks.includes('ka') ? 'ka' : options.tasks[0];
  const caseDef = caseById(sampleTask), patch = patchesFor(caseDef)[0], text = readFileSync(patch.file, 'utf8'), changed = changedFromPatch(text);
  const samples = {};
  const first = narrowPrompts(caseDef, text, changed, options)[0];
  samples.J3 = path.join(options.out, 'prompts', `J3-${sampleTask}-lote1.txt`);
  await writeFile(samples.J3, first.prompt);
  if (j4Applicable(sampleTask)) {
    samples.J4 = path.join(options.out, 'prompts', `J4-${sampleTask}-casos.txt`);
    await writeFile(samples.J4, casesPrompt({ root: '<workspace>', goals: goalText(caseDef), targets: targetsFor(sampleTask), max: options.maxCases }));
  }
  const spec = specFor(caseDef, { noRequirements: options.noRequirements });
  samples.J1 = path.join(options.out, 'prompts', `J1-${sampleTask}.txt`);
  await writeFile(samples.J1, judgePrompt({ root: '<workspace>', spec, items: judgeItems(spec, caseDef.kind === 'coordinated' ? [] : changed), changed, patch: text.slice(0, 60000), truncated: text.length > 60000, verification: undefined }));
  const rules = Object.fromEntries(options.tasks.map(task => { const own = rulesOf(caseById(task)); return [task, { rules: own.length, batches: batchRules(own, options.batch).length }]; }));
  const plan = { dryRun: true, options: publicOptions(options), models: { file: prices.file, sha256: prices.sha256 }, leak, runnable, total: cells.length, rules, estimate: est, samples, cells };
  await writeFile(path.join(options.out, 'plan.json'), JSON.stringify(plan, null, 1));
  return plan;
}

export function renderPlan(plan) {
  const lines = [`DRY-RUN: ${plan.total} celdas (${plan.runnable} con modelo, ${plan.total - plan.runnable} omitidas), semilla ${plan.options.seed}, reps ${plan.options.reps}`, ''];
  lines.push(`Fuga: commit base ${plan.leak.base.slice(0, 10)} (${plan.leak.files} archivos); prohibidos en el árbol base: ${plan.leak.forbidden.length}; oráculos de OTRAS evaluaciones presentes: ${plan.leak.otherOracles.length}${plan.leak.otherOracles.length ? ` (${plan.leak.otherOracles.join(', ')})` : ''}`, '');
  lines.push('Reglas del judge estrecho por tarea (mecánicas desde el objetivo):', ...Object.entries(plan.rules).map(([task, r]) => `  ${task}: ${r.rules} reglas en ${r.batches} lotes`), '');
  lines.push('#  celda                                                        modelo               llamadas  costo lista estimado (bajo / típico / alto)');
  for (const cell of plan.cells) {
    const e = plan.estimate.perCell.find(item => item.cellId === cell.cellId);
    const model = JUDGES[cell.judge].model?.replace('claude-code/', '') ?? '-';
    lines.push(`${String(cell.order).padStart(2)} ${cell.cellId.padEnd(62)} ${(cell.skipped ? 'omitida (no pura)' : `${model} ${JUDGES[cell.judge].variant}`).padEnd(20)} ${String(e?.calls ?? 0).padStart(4)}      ${cell.skipped ? '-' : `${usd(e.lowUsd)} / ${usd(e.midUsd)} / ${usd(e.highUsd)}`}`);
  }
  lines.push('', 'Estimación por judge (suma de celdas, cada una como si corriera sola):');
  for (const [judge, v] of Object.entries(plan.estimate.byJudge)) lines.push(`  ${judge}: ${v.cells} celdas, ${usd(v.lowUsd)} / ${usd(v.midUsd)} / ${usd(v.highUsd)}`);
  lines.push(`Gasto único estimado de la corrida (revisión J3 compartida con J4; casos J4 una vez por tarea y repetición): ${usd(plan.estimate.uniqueTotal.lowUsd)} / ${usd(plan.estimate.uniqueTotal.midUsd)} / ${usd(plan.estimate.uniqueTotal.highUsd)}`);
  lines.push(`Supuestos: ${plan.estimate.assumptions.charsPerToken} caracteres por token, ${plan.estimate.assumptions.systemOverheadTokens} tokens de sistema por turno; bajo = ${plan.estimate.assumptions.low}; típico = ${plan.estimate.assumptions.typical}; alto = ${plan.estimate.assumptions.high}.`);
  lines.push('', 'Prompts de ejemplo escritos en:', ...Object.entries(plan.samples).map(([judge, file]) => `  ${judge}: ${file}`), '', `AVISO: ${LIMITS[0]}`);
  return lines.join('\n');
}

// ---------- CLI ----------
export async function main(argv = process.argv.slice(2), io = { log: console.log }) {
  const options = parseArgs(argv);
  if (options.dryRun) {
    const plan = await dryRun(options);
    io.log(renderPlan(plan));
    return plan;
  }
  if (options.summarize) {
    const rows = readFileSync(path.join(options.out, 'cells.jsonl'), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
    const controls = existsSync(path.join(options.out, 'controls.json')) ? JSON.parse(readFileSync(path.join(options.out, 'controls.json'), 'utf8')) : [];
    const defects = JSON.parse(readFileSync(DEFECTS_FILE, 'utf8')).defects;
    const { markdown, summary } = await writeSummary(options.out, { rows, controls, defects, marks: await loadMarks(options.out), prices: loadPrices(options.models) });
    io.log(markdown);
    return summary;
  }
  const result = await runExperiment(options);
  const { markdown, summary } = await writeSummary(options.out, { rows: result.rows, controls: result.controls, defects: result.defects, marks: await loadMarks(options.out), spend: result.spend, prices: result.prices });
  io.log(markdown);
  return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error?.message ?? error); process.exitCode = 1; });
}
