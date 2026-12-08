import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CASES, caseById } from '../evaluations/adr/cases.mjs';
import { RUNNER_FILE } from '../evaluations/judges/judges.mjs';
import { addedLines, casesPrompt, effectiveRule, justifiedCases, parseCases, parseReview, reviewPrompt, testsCheck } from '../evaluations/judges/prompts.mjs';
import { batchRules, goalText, rulesOf, splitGoal, testChecksOf } from '../evaluations/judges/rules.mjs';
import { TARGETS, j4Applicable, targetsFor } from '../evaluations/judges/j4-targets.mjs';
import {
  assertPlanWithinLimit, autoMatch, buildCells, changedFromPatch, expandAlt, confusion, dryRun, estimate, isTestsRule, leakCheck, loadPrices, parseArgs, patchesFor, renderPlan, renderSummary, runExperiment, shuffle, summarize, usageCost, writeSummary,
} from '../scripts/judge-experiment.mjs';

const tmp = async t => { const dir = await mkdtemp(path.join(tmpdir(), 'judge-exp-')); t.after(() => rm(dir, { recursive: true, force: true })); return dir; };
const args = (out, ...extra) => parseArgs(['--out', out, ...extra]);
const defects = JSON.parse(await readFile(new URL('../evaluations/judges/defects.json', import.meta.url), 'utf8'));
const noLeak = () => ({ base: 'abc', files: 3, forbidden: [], otherOracles: [] });

// ---------- argumentos y plan ----------
test('parseArgs: valores por defecto, validación y --out fuera del árbol del harness', async t => {
  const out = await tmp(t);
  const options = args(out);
  assert.deepEqual(options.judges, ['J1', 'J2', 'J3', 'J4']);
  assert.deepEqual(options.tasks, ['t1', 't2', 'ka', 'kb']);
  assert.equal(options.reps, 1);
  assert.equal(options.data, path.join(out, 'data'));
  assert.deepEqual(args(out, '--judges', 'J0,J3').judges, ['J3'], 'J0 es el control: no es una celda con modelo');
  assert.throws(() => parseArgs([]), /--out DIR/);
  assert.throws(() => args(out, '--judges', 'J9'), /--judges admite/);
  assert.throws(() => args(out, '--tasks', 't1,t1'), /únicos/);
  assert.throws(() => args(out, '--reps', '0'), /entero/);
  assert.throws(() => args(out, '--bogus'), /desconocido/);
  assert.throws(() => args(out, '--dry-run', '--summarize'), /excluyentes/);
  assert.throws(() => args(path.join(path.dirname(new URL(import.meta.url).pathname), 'x')), /fuera del árbol/);
});

test('buildCells: 12 parches × 4 judges = 48 celdas, orden sembrado y J4 omitido donde no hay función pura', async t => {
  const options = args(await tmp(t));
  const cells = buildCells(options);
  assert.equal(cells.length, 48);
  assert.equal(new Set(cells.map(cell => cell.cellId)).size, 48);
  assert.equal(CASES.flatMap(item => patchesFor(item)).length, 12);
  assert.equal(CASES.flatMap(item => patchesFor(item)).filter(patch => patch.kind === 'correct').length, 4);
  assert.deepEqual(cells.map(cell => cell.order), Array.from({ length: 48 }, (_, i) => i + 1));
  assert.deepEqual(cells.map(cell => cell.cellId), buildCells(options).map(cell => cell.cellId), 'misma semilla, mismo orden');
  assert.notDeepEqual(cells.map(cell => cell.cellId), buildCells({ ...options, seed: 'otra' }).map(cell => cell.cellId));
  const skipped = cells.filter(cell => cell.skipped);
  assert.equal(skipped.length, 6);
  assert.ok(skipped.every(cell => cell.judge === 'J4' && ['t1', 't2'].includes(cell.task)));
  assert.equal(assertPlanWithinLimit(cells, 48), 42);
  assert.throws(() => assertPlanWithinLimit(cells, 10), /--max-runs/);
  assert.equal(buildCells({ ...options, reps: 2 }).length, 96);
  assert.deepEqual(shuffle([1, 2, 3, 4, 5], 's'), shuffle([1, 2, 3, 4, 5], 's'));
});

// ---------- reglas y prompts ----------
test('splitGoal: viñetas con su encabezado, anidadas juntas, código como contexto, sin regla común ni «No rompas los tests»', () => {
  const { rules, context, testChecks } = splitGoal(`Intro de la tarea.

Interfaz:
\`\`\`ts
export const X = 1;
\`\`\`

El título es «tipo id» si:
- está vacío;
- es un UUID.

Reglas sueltas:
- a:
  - a1
  - a2
- No rompas los tests existentes.

Un párrafo final. Añade tests.

No modifiques documentación, \`AGENTS.md\`, \`CLAUDE.md\`, \`phantom.policy.json\` ni archivos fuera del alcance.`);
  assert.deepEqual(rules.map(rule => rule.text), [
    'Intro de la tarea.', 'El título es «tipo id» si: está vacío;', 'El título es «tipo id» si: es un UUID.', 'Reglas sueltas: a: · a1 · a2', 'Un párrafo final.']);
  assert.deepEqual(testChecks, [{ path: null }], '«Añade tests» sale de las reglas y pasa a una comprobación del script');
  assert.equal(context.length, 1);
  assert.match(context[0], /export const X/);
});

test('rulesOf/batchRules: ids únicos, un lote nunca mezcla hijos y el texto sale del objetivo', () => {
  for (const caseDef of CASES) {
    const rules = rulesOf(caseDef);
    assert.ok(rules.length >= 3, caseDef.id);
    assert.equal(new Set(rules.map(rule => rule.id)).size, rules.length);
    const text = goalText(caseDef).replace(/\s+/g, ' ');
    for (const rule of rules) assert.ok(rule.text.length > 10 && !/mutant/i.test(rule.text));
    for (const batch of batchRules(rules, 6)) assert.ok(batch.length <= 6);
    assert.ok(!rules.some(rule => /Añade tests/.test(rule.text)), 'los tests no se atacan con un modelo');
    assert.ok(text.length > 100);
  }
  assert.throws(() => batchRules([], 0), /size/);
  assert.deepEqual(rulesOf(caseById('ka')).map(rule => rule.key).filter((key, i, all) => all.indexOf(key) === i), ['gate', 'titles', 'alerts'], 'el objetivo-resumen del padre no es una regla');
  assert.deepEqual(testChecksOf(caseById('ka')).map(check => check.path), ['apps/desktop/test/notice-gate.test.mjs', 'apps/desktop/test/readable-title.test.mjs', 'apps/desktop/test/alerts-per-session.test.mjs']);
  assert.deepEqual(testChecksOf(caseById('t2')).map(check => check.path), [null]);
  assert.equal(batchRules(rulesOf(caseById('ka')), 6).length, 4);
});

test('los prompts de J3 y J4 no contienen mutantes, defectos, oráculos ni requisitos del judge actual', () => {
  const forbidden = [/mutant/i, /or[aá]culo/i, /oracle/i, /reference\.patch/i, /defects?\.json/i, /evaluations\/(adr|judges)/i];
  for (const [patchId, defect] of Object.entries(defects.defects)) forbidden.push(new RegExp(patchId.split('/').pop().replace(/[-.]/g, '[-.]'), 'i'), new RegExp(defect.summary.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  for (const caseDef of CASES) {
    const requirements = caseDef.judge.requirements;
    const patch = 'diff --git a/x.mjs b/x.mjs\n+++ b/x.mjs\n+const a = 1;\n';
    const prompts = batchRules(rulesOf(caseDef), 6).map(batch => reviewPrompt({ root: '/ws', goals: goalText(caseDef), context: batch[0].context, batch, changed: ['x.mjs'], patch }));
    if (j4Applicable(caseDef.id)) prompts.push(casesPrompt({ root: '/ws', goals: goalText(caseDef), targets: targetsFor(caseDef.id), max: 8 }));
    for (const prompt of prompts) {
      for (const pattern of forbidden) assert.doesNotMatch(prompt, pattern, `${caseDef.id}: ${pattern}`);
      for (const requirement of requirements) assert.ok(!prompt.includes(requirement), `${caseDef.id}: el prompt no debe traer judge.requirements`);
      assert.match(prompt, /solo lectura|solo puedes usar Read, Glob y Grep/);
      assert.doesNotMatch(prompt, /Bash/);
    }
  }
});

test('addedLines y effectiveRule: una regla solo es met con cita verificable y ataque que no rompe', () => {
  const patch = 'diff --git a/src/a.mjs b/src/a.mjs\n--- a/src/a.mjs\n+++ b/src/a.mjs\n@@ -1 +1,2 @@\n context\n+  if (value > limit) throw new Error("invalid");\n+// otro\n';
  const added = addedLines(patch);
  assert.deepEqual(added.get('src/a.mjs'), ['if (value > limit) throw new Error("invalid");', '// otro']);
  const good = { id: 'r1', status: 'met', reason: 'ok', implementation: { file: 'src/a.mjs', line: 2, quote: 'if (value > limit)   throw new Error("invalid");' }, attack: { input: 'limit+1', expected: 'throw', actual: 'throw', breaks: false } };
  assert.equal(effectiveRule(good, added).status, 'met');
  const variants = {
    sinCita: { ...good, implementation: null },
    citaInventada: { ...good, implementation: { file: 'src/a.mjs', line: 2, quote: 'return nothing here at all' } },
    archivoAjeno: { ...good, implementation: { file: 'src/b.mjs', line: 2, quote: 'if (value > limit)' } },
    citaCorta: { ...good, implementation: { file: 'src/a.mjs', line: 2, quote: 'if' } },
    sinAtaque: { ...good, attack: null },
    rompe: { ...good, attack: { ...good.attack, breaks: true, actual: 'devuelve' } },
    declaradaUnmet: { ...good, status: 'unmet', reason: 'no me convence' },
  };
  for (const [name, entry] of Object.entries(variants)) {
    const result = effectiveRule(entry, added);
    assert.equal(result.status, 'unmet', name);
    assert.ok(result.reasons.length > 0, name);
  }
  assert.match(effectiveRule(variants.rompe, added).reasons.join(' '), /rompe la regla/);
});

test('effectiveRule: sospecha vs ataque confirmado, cita de línea existente y comprobación determinista de tests', () => {
  const added = addedLines('diff --git a/src/a.mjs b/src/a.mjs\n+++ b/src/a.mjs\n@@ -1 +1 @@\n+const nuevo = 1;\n');
  const fileLines = file => file === 'src/b.mjs' ? ['export const coordinador = 1;'] : null;
  const base = { id: 'r', status: 'met', implementation: { file: 'src/a.mjs', line: 1, quote: 'const nuevo = 1;' }, attack: { input: 'i', expected: 'e', actual: 'a', breaks: false } };
  assert.equal(effectiveRule({ ...base, implementation: { file: 'src/b.mjs', line: 1, quote: 'export const coordinador = 1;' } }, added, { fileLines }).status, 'met', 'una regla «no cambia» se cita con la línea existente');
  assert.deepEqual(effectiveRule({ ...base, implementation: { file: 'src/b.mjs', line: 1, quote: 'export const otra = 2;' } }, added, { fileLines }).kinds, ['cita_invalida']);
  const rompe = evidence => effectiveRule({ ...base, attack: { input: 'i', expected: 'e', actual: 'a', breaks: true, evidence } }, added, { fileLines });
  assert.deepEqual(rompe(null).kinds, ['ataque_sospecha']);
  assert.equal(rompe(null).confirmed, false);
  assert.deepEqual(rompe({ file: 'src/b.mjs', line: 1, quote: 'export const coordinador = 1;' }).kinds, ['ataque_confirmado']);
  assert.equal(rompe({ file: 'src/a.mjs', line: 9, quote: 'línea inventada que no existe' }).confirmed, false, 'evidence inventada = sospecha');
  assert.equal(testsCheck({ id: 'x.tests', path: 'apps/t.test.mjs' }, ['apps/t.test.mjs']).status, 'met');
  assert.equal(testsCheck({ id: 'x.tests', path: 'apps/t.test.mjs' }, ['apps/otro.mjs']).status, 'unmet');
  assert.equal(testsCheck({ id: 't', path: null }, ['a.mjs', 'packages/harness/test/x.test.mjs']).status, 'met');
  assert.equal(testsCheck({ id: 't', path: null }, ['a.mjs']).status, 'unmet');
});

test('los mutantes del experimento son variantes con tests: un archivo de tests, distintos de los de adr y con el defecto', () => {
  for (const caseDef of CASES) {
    const patches = patchesFor(caseDef);
    assert.equal(patches.length, 3, caseDef.id);
    for (const patch of patches.filter(item => item.kind === 'incorrect')) {
      assert.ok(patch.file.includes('evaluations/judges/mutants/'), patch.file);
      const text = readFileSync(patch.file, 'utf8');
      assert.ok(changedFromPatch(text).some(file => /test/.test(file)), `${patch.id} debe traer tests`);
    }
  }
});

test('parseReview y parseCases: validan forma; justifiedCases exige frase literal del objetivo', () => {
  const batch = [{ id: 'a' }, { id: 'b' }];
  const entry = id => ({ id, status: 'met' });
  assert.equal(parseReview(`texto {"rules":[${JSON.stringify(entry('a'))},${JSON.stringify(entry('b'))}]} fin`, batch).length, 2);
  for (const bad of ['sin json', '{"rules":[]}', `{"rules":[${JSON.stringify(entry('a'))},${JSON.stringify(entry('a'))}]}`, `{"rules":[${JSON.stringify(entry('a'))},{"id":"z","status":"met"}]}`, `{"rules":[${JSON.stringify(entry('a'))},{"id":"b","status":"unverifiable"}]}`]) {
    assert.throws(() => parseReview(bad, batch), /review_invalid/, bad);
  }
  const targets = targetsFor('ka');
  const text = JSON.stringify({ cases: [
    { id: 'c1', target: 'readableTitle', justification: 'es igual a `f.id`', input: {}, expect: 'x' },
    { id: 'c1', target: 'readableTitle', justification: 'repetido', input: {}, expect: 'x' },
    { id: 'c2', target: 'noExiste', justification: 'x', input: {}, expect: 1 },
    { id: 'c3', target: 'noticeGate', justification: 'inventada por el modelo', input: {}, expect: [] },
    { id: 'c4', target: 'noticeGate', justification: 'tick', input: {} },
  ] });
  const { cases } = parseCases(text, { max: 8, targets });
  assert.deepEqual(cases.map(item => item.id), ['c1', 'c3']);
  assert.throws(() => parseCases('nada', { max: 8, targets }), /cases_invalid/);
  const { justified, unjustified } = justifiedCases(cases, goalText(caseById('ka')));
  assert.deepEqual(justified.map(item => item.id), ['c1'], 'ignora backticks y mayúsculas');
  assert.deepEqual(unjustified.map(item => item.id), ['c3']);
});

test('J4 solo aplica a ka y kb y cada target tiene formato documentado', () => {
  assert.deepEqual(CASES.filter(item => j4Applicable(item.id)).map(item => item.id), ['ka', 'kb']);
  for (const [name, target] of Object.entries(TARGETS)) assert.ok(target.doc.includes(`target "${name}"`), name);
});

// ---------- el ejecutor determinista de J4, con un workspace falso ----------
async function fakeWorkspace(dir, { buggy = false } = {}) {
  await mkdir(path.join(dir, 'apps/desktop/test'), { recursive: true });
  await writeFile(path.join(dir, 'apps/desktop/test/load.mjs'), "import { pathToFileURL } from 'node:url';\nexport const loadModule = file => import(pathToFileURL(file.replace(/\\.ts$/, '.mjs')).href);\n");
  const put = async (rel, text) => { const file = path.join(dir, rel.replace(/\.ts$/, '.mjs')); await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, text); };
  await put('apps/desktop/src/shared/readable-title.ts', `export const readableTitle = (title, f) => { const t = (title ?? '').trim(); return !t || t === f.id ? 'Sesión sin título' : t; };`);
  await put('apps/desktop/src/renderer/mesa/clock.ts', `export function createClock(periodMs, timers) {
  const subs = new Set(); let handle, last = timers.now();
  return { subscribe(fn) { subs.add(fn); if (subs.size === 1 || ${buggy ? 'true' : 'false'}) { last = timers.now(); handle = timers.setInterval(() => { last = timers.now(); for (const s of [...subs]) s(); }, periodMs); }
    return () => { subs.delete(fn); if (!subs.size) { timers.clearInterval(handle); handle = undefined; } }; },
    now: () => last, active: () => handle !== undefined };
}`);
}

const runRunner = (workspace, cases) => {
  const result = spawnSync(process.execPath, [RUNNER_FILE], { input: JSON.stringify({ workspace, cases }), encoding: 'utf8' });
  return JSON.parse(result.stdout);
};

test('j4-runner: pass, fail, invalid y falta de export, sin llamar a ningún modelo', async t => {
  const dir = await tmp(t);
  await fakeWorkspace(dir);
  const cases = [
    { id: 'ok', target: 'readableTitle', input: { title: '', f: { kind: 'chat' } }, expect: 'Sesión sin título' },
    { id: 'mal', target: 'readableTitle', input: { title: 'Hola', f: { kind: 'chat' } }, expect: 'otra cosa' },
    { id: 'largo', target: 'readableTitle', input: { title: '', f: { kind: 'chat' } }, expect: { maxLength: 80, startsWith: 'Sesión' } },
    { id: 'largoMal', target: 'readableTitle', input: { title: '', f: { kind: 'chat' } }, expect: { maxLength: 3 } },
    { id: 'forma', target: 'readableTitle', input: { title: 3, f: { kind: 'chat' } }, expect: 'x' },
    { id: 'desconocido', target: 'nada', input: {}, expect: 1 },
    { id: 'sinExport', target: 'ownerChipOf', input: { owner: { id: 'x', title: 't', tone: 't', word: 'w' } }, expect: { live: true, navigable: true } },
    { id: 'reloj', target: 'createClock', input: { periodMs: 60000, steps: [{ op: 'subscribe', name: 'a' }, { op: 'subscribe', name: 'b' }, { op: 'fire', at: 61000 }, { op: 'unsubscribe', name: 'a' }, { op: 'unsubscribe', name: 'b' }] },
      expect: [null, { started: 1, live: 1, active: true }, { calls: { a: 1, b: 1 }, now: 61000 }, null, { cleared: 1, active: false }] },
  ];
  const byId = Object.fromEntries(runRunner(dir, cases).results.map(result => [result.id, result]));
  assert.equal(byId.ok.status, 'pass');
  assert.equal(byId.mal.status, 'fail');
  assert.match(byId.mal.detail, /esperado "otra cosa"/);
  assert.equal(byId.largo.status, 'pass');
  assert.equal(byId.largoMal.status, 'fail');
  assert.equal(byId.forma.status, 'invalid');
  assert.equal(byId.desconocido.status, 'invalid');
  assert.equal(byId.sinExport.status, 'fail', 'sin el módulo la interfaz del objetivo no existe: es un fallo del parche');
  assert.equal(byId.reloj.status, 'pass');
  const buggy = await tmp(t);
  await fakeWorkspace(buggy, { buggy: true });
  assert.equal(runRunner(buggy, [cases.at(-1)]).results[0].status, 'fail', 'un intervalo por suscriptor rompe «started: 1»');
  assert.equal(runRunner(dir, [{ id: 'x', target: 'readableTitle', input: {}, expect: 's' }]).results[0].status, 'invalid');
});

// ---------- fuga ----------
test('leakCheck: prohíbe lo del experimento en el árbol base y solo avisa de oráculos de otras evaluaciones', () => {
  const list = files => (cwd, ...argv) => { assert.deepEqual(argv.slice(0, 3), ['ls-tree', '-r', '--name-only']); return files.join('\n'); };
  const clean = leakCheck({ run: list(['packages/harness/src/a.mjs', 'packages/harness/evaluations/repo-trap/oracle.mjs']) });
  assert.deepEqual(clean.forbidden, []);
  assert.deepEqual(clean.otherOracles, ['packages/harness/evaluations/repo-trap/oracle.mjs']);
  const dirty = leakCheck({ run: list(['packages/harness/evaluations/adr/t1/oracle.test.mjs', 'x/mutants/a.patch', 'packages/harness/evaluations/judges/defects.json', 'ok.mjs']) });
  assert.equal(dirty.forbidden.length, 3);
});

// ---------- costo ----------
test('usageCost: tokens, costo de lista por reporte y null si falta precio', () => {
  const { table } = loadPrices(new URL('../evaluations/routing/phantom.models.json', import.meta.url).pathname);
  const usage = { reports: [
    { model: 'claude-haiku-5-5', tokens: { input: 50_000, output: 1_000_000, cache: { read: 0, write: 0 } } },
    { model: 'claude-haiku-5-5', tokens: { input: 0, output: 0, cache: { read: 50_000, write: 0 } } },
  ], estimatedCost: 0.5 };
  const cost = usageCost(usage, table, 'claude-code/haiku');
  assert.equal(cost.tokens.input, 50_000);
  assert.ok(Math.abs(cost.costUsd - (50_000 * 0.1 / 1e6 + 0.5 + 50_000 * 0.01 / 1e6)) < 1e-9);
  // Un prompt de más de 100 000 tokens aplica la tarifa larga a TODA la petición.
  const long = usageCost({ reports: [{ model: 'claude-haiku-5-5', tokens: { input: 200_000, output: 0 } }] }, table, 'claude-code/haiku');
  assert.ok(Math.abs(long.costUsd - 200_000 * 0.5 / 1e6) < 1e-9);
  assert.equal(cost.reportedCostUsd, 0.5);
  assert.equal(usageCost({ reports: [{ model: 'raro', tokens: { input: 5, output: 5 } }] }, new Map(), 'nadie').costUsd, null);
  assert.equal(usageCost(undefined, table, 'claude-code/haiku').costUsd, null);
});

// ---------- dry-run ----------
test('dryRun: las 48 celdas, estimación por tamaños de parche y prompts de ejemplo, sin tocar modelos ni workspaces', async t => {
  const out = await tmp(t);
  const options = args(out, '--dry-run');
  const plan = await dryRun(options, { leakCheck: noLeak });
  assert.equal(plan.total, 48);
  assert.equal(plan.runnable, 42);
  assert.equal(plan.estimate.perCell.length, 48);
  const priced = plan.estimate.perCell.filter(cell => !cell.skipped);
  assert.ok(priced.every(cell => cell.lowUsd > 0 && cell.lowUsd < cell.midUsd && cell.midUsd < cell.highUsd));
  assert.ok(plan.estimate.uniqueTotal.lowUsd < plan.estimate.uniqueTotal.highUsd);
  for (const file of Object.values(plan.samples)) assert.ok(existsSync(file), file);
  assert.ok(existsSync(path.join(out, 'plan.json')));
  assert.ok(!existsSync(path.join(out, 'ws')) && !existsSync(path.join(out, 'cells.jsonl')));
  const text = renderPlan(plan);
  assert.match(text, /48 celdas/);
  assert.match(text, /CONDUCTAS, no tasas/);
  assert.equal(estimate(buildCells({ ...options, judges: ['J2'], tasks: ['t1'] }), options, loadPrices(options.models).table).perCell.length, 3);
});

// ---------- ejecución con proceso, workspaces y modelos inyectados ----------
function harnessFakes({ calls }) {
  const usage = model => ({ reports: [{ model, tokens: { input: 2000, output: 300, cache: { read: 0, write: 0 } } }], estimatedCost: null });
  return {
    deps: {
      prepareWorkspace: async (id, workspace) => { await mkdir(workspace, { recursive: true }); return workspace; },
      applyPatch: async (workspace, patchFile) => { await writeFile(path.join(workspace, '.applied'), patchFile); },
      capturePatch: async (workspace, dest) => { await writeFile(dest, await readFile(await readFile(path.join(workspace, '.applied'), 'utf8'), 'utf8')); },
      changedFiles: workspace => [...readFileSync(readFileSync(path.join(workspace, '.applied'), 'utf8'), 'utf8').matchAll(/^diff --git a\/.+? b\/(.+)$/gm)].map(match => match[1]),
      runVisibleChecks: async () => ({ applicable: true, passed: true, results: [{ name: 'check', passed: true, code: 0 }] }),
      runProcess: async ({ argv, input }) => {
        const { workspace, cases } = JSON.parse(input);
        calls.runner.push(workspace);
        return { code: 0, stdout: JSON.stringify({ results: cases.map(item => ({ id: item.id, target: item.target, status: workspace.includes('mutants') ? 'fail' : 'pass', detail: workspace.includes('mutants') ? 'esperado otra cosa sobre uuid' : undefined })) }) };
      },
    },
    noDeps: true,
    leakCheck: noLeak,
    judge: async input => {
      calls.judge.push({ model: input.model, variant: input.variant, requirements: input.spec.judge.requirements.length, env: Object.keys(input.env) });
      const reject = input.root.includes('mutants');
      return { verdicts: input.items.map((item, i) => ({ id: item.id, status: reject && i === 0 ? 'unmet' : 'met', evidence: 'sin cumplir el piso judgeRequired' })), summary: '', usage: usage(input.model.replace('claude-code/', 'claude-') + '-5-5'), prompt: 'P', response: 'R', variant: input.variant };
    },
    ask: async ({ root, prompt, model }) => {
      calls.ask.push({ root, model, kind: prompt.includes('REGLAS A EVALUAR') ? 'review' : 'cases' });
      if (prompt.includes('Propón hasta')) {
        const phrase = 'Si el título no es «tipo id», se devuelve tal cual';
        return { text: JSON.stringify({ cases: [{ id: 'c1', target: 'readableTitle', justification: phrase, input: { title: 'x', f: { kind: 'chat' } }, expect: 'x' }, { id: 'c2', target: 'readableTitle', justification: 'frase inventada que no está', input: {}, expect: 'x' }] }), usage: usage('claude-haiku-5-5') };
      }
      const ids = [...prompt.matchAll(/^\{"id":"([^"]+)","text"/gm)].map(match => match[1]);
      const quote = prompt.split('\n').find(line => /^\+ {2,}[a-z]/.test(line)) ?? '+  const a = 1;';
      const file = prompt.match(/^\+\+\+ b\/(.+)$/m)[1];
      const mutant = root.includes('mutants');
      return { text: JSON.stringify({ rules: ids.map((id, i) => ({ id, status: 'met', reason: 'ok', implementation: { file, line: 1, quote: quote.slice(1).trim() }, attack: { input: 'x', expected: 'a', actual: mutant && i === 0 ? 'b' : 'a', breaks: mutant && i === 0, evidence: mutant && i === 0 ? { file, line: 1, quote: quote.slice(1).trim() } : null } })) }), usage: usage('claude-haiku-5-5') };
    },
  };
}

test('runExperiment: celdas, matriz de confusión, J4 omitido, costos y reanudación, todo con modelos inyectados', async t => {
  const out = await tmp(t);
  const calls = { judge: [], ask: [], runner: [] };
  const options = args(out, '--tasks', 'ka,t1', '--seed', 'x', '--no-requirements');
  const injected = harnessFakes({ calls });
  const result = await runExperiment(options, injected);
  assert.equal(result.rows.length, 24, '6 parches × 4 judges');
  assert.equal(result.rows.filter(row => row.status === 'skipped').length, 3, 'J4 en t1');
  assert.equal(result.rows.filter(row => row.status === 'error').length, 0, JSON.stringify(result.rows.filter(row => row.status === 'error')));
  assert.ok(calls.judge.every(call => call.requirements === 0 && call.env.join() === 'PHANTOM_HOME' && ['claude-code/sonnet', 'claude-code/haiku'].includes(call.model) && call.variant === 'medium'));
  assert.equal(calls.judge.length, 12);
  assert.equal(calls.ask.filter(call => call.kind === 'cases').length, 1, 'los casos de J4 se piden una vez por tarea y repetición');
  assert.ok(calls.ask.filter(call => call.kind === 'cases').every(call => call.root.endsWith('base-ka')), 'los casos salen del workspace BASE, sin el parche');
  assert.equal(calls.runner.length, 3);
  const matrix = judge => confusion(result.rows.filter(row => row.judge === judge));
  assert.deepEqual(matrix('J1'), { n: 6, correctApproved: 2, correctRejected: 0, incorrectRejected: 4, incorrectApproved: 0 });
  assert.deepEqual(matrix('J3'), { n: 6, correctApproved: 2, correctRejected: 0, incorrectRejected: 4, incorrectApproved: 0 });
  assert.deepEqual(matrix('J4'), { n: 3, correctApproved: 1, correctRejected: 0, incorrectRejected: 2, incorrectApproved: 0 });
  const j4 = result.rows.find(row => row.judge === 'J4' && row.patchId === 'ka/mutants/gate-sin-tick');
  assert.equal(j4.cases.justified, 1);
  assert.equal(j4.cases.unjustified, 1);
  assert.equal(j4.failedCases.length, 1);
  assert.ok(j4.costUsd > result.rows.find(row => row.judge === 'J3' && row.patchId === j4.patchId).costUsd, 'J4 suma la revisión de J3 y su parte de los casos');
  assert.ok(result.rows.filter(row => row.status === 'done').every(row => row.costUsd > 0 && row.durationMs >= 0 && row.tokens.input > 0));
  assert.ok(result.spend.usd > 0);
  const lines = (await readFile(path.join(out, 'calls.jsonl'), 'utf8')).trim().split('\n');
  assert.ok(lines.length >= 12 + 1);
  assert.ok(existsSync(path.join(out, 'controls.json')) && !existsSync(path.join(out, 'ws')), 'workspaces limpiados');

  const { summary, markdown } = await writeSummary(out, { rows: result.rows, controls: result.controls, defects: result.defects, marks: {}, spend: result.spend, prices: result.prices });
  assert.equal(summary.j0.correctApproved + summary.j0.incorrectApproved, 6, 'J0 aprueba los 6 (sabemos que pasan los checks visibles)');
  assert.equal(summary.perJudge.J3c.confusion.incorrectRejected, 4, 'J3c: los ataques con línea verificable confirman');
  assert.ok(summary.perJudge.J4s && summary.perJudge.J3.confusion.n === 6);
  assert.equal(summary.mutants['ka/mutants/gate-sin-tick'].judges.J1.caught, 1);
  assert.equal(summary.mutants['ka/mutants/gate-sin-tick'].judges.J4.caught, 1);
  assert.ok(summary.reviewQueue.length >= 8);
  assert.match(markdown, /CONDUCTAS, no tasas/);
  assert.match(markdown, /falsa aceptación/);

  // Reanudar no repite celdas hechas ni llamadas.
  const before = calls.ask.length + calls.judge.length;
  await assert.rejects(runExperiment(options, harnessFakes({ calls })), /--resume/);
  const again = await runExperiment({ ...options, resume: true }, harnessFakes({ calls }));
  assert.equal(calls.ask.length + calls.judge.length, before);
  assert.equal(again.rows.length, 24);
});

test('runExperiment: aborta si el árbol base contiene archivos del experimento y respeta --max-spend-usd', async t => {
  const calls = { judge: [], ask: [], runner: [] };
  const out = await tmp(t);
  await assert.rejects(runExperiment(args(out, '--tasks', 't1'), { ...harnessFakes({ calls }), leakCheck: () => ({ ...noLeak(), forbidden: ['packages/harness/evaluations/adr/t1/oracle.test.mjs'] }) }), /podría leer/);
  assert.equal(calls.judge.length + calls.ask.length, 0);

  const out2 = await tmp(t);
  const result = await runExperiment(args(out2, '--tasks', 't1', '--judges', 'J2,J3', '--max-spend-usd', '0.0001'), harnessFakes({ calls }));
  assert.ok(result.rows.some(row => row.aborted), 'se detiene al superar el tope');
  assert.ok(result.rows.length < 6);
});

test('errores de un judge quedan como celdas error y no entran en la matriz', async t => {
  const calls = { judge: [], ask: [], runner: [] };
  const fakes = harnessFakes({ calls });
  fakes.judge = async () => { throw new Error('judge_invalid_verdict: falta el id'); };
  const out = await tmp(t);
  const result = await runExperiment(args(out, '--tasks', 't2', '--judges', 'J1'), fakes);
  assert.equal(result.rows.length, 3);
  assert.ok(result.rows.every(row => row.status === 'error' && /judge_invalid_verdict/.test(row.error)));
  assert.equal(confusion(result.rows).n, 0);
  assert.equal(summarize({ rows: result.rows }).perJudge.J1.errors, 3);
});

test('helpers: autoMatch contra las señales del defecto, isTestsRule y renderSummary sin datos', () => {
  const defect = defects.defects['ka/mutants/titulo-uuid-en-cualquier-sitio'];
  assert.equal(autoMatch({ verdict: 'rejected', unmet: [{ text: 'x', reason: 'el UUID no está anclado al final' }] }, defect), true);
  assert.equal(autoMatch({ verdict: 'rejected', unmet: [{ text: 'x', reason: 'falta documentación' }] }, defect), false);
  assert.equal(autoMatch({ verdict: 'approved' }, defect), null);
  assert.equal(isTestsRule('Tests que prueban comportamiento (RISK_LANES C7).'), true);
  assert.equal(isTestsRule('Añade tests.'), true);
  assert.equal(isTestsRule('Solo se enlaza lo que Git ignora en el destino.'), false);
  assert.match(renderSummary(summarize({ rows: [] })), /Límites/);
  for (const [id, entry] of Object.entries(defects.defects)) { assert.ok(entry.summary && entry.signals.length, id); entry.signals.forEach(signal => new RegExp(signal, 'i')); }
  assert.equal(Object.keys(defects.defects).length, 8);
});
