import { mkdir, readFile, writeFile, readdir, open, unlink, lstat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { Skills } from '../src/skills.mjs';
import { readSkillPackage } from '../src/skill-format.mjs';
import { execute } from '../src/runtime.mjs';
import { snapshot, changes, hash } from '../src/workspace.mjs';
import { check, evaluateCheckBaseline } from '../src/checks.mjs';
import { usage } from '../src/opencode.mjs';
import { runNative, messageMetrics } from '../evaluations/efficiency/native.mjs';
import { summarizeUsage } from './benchmark-memory-cards.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(project, '.phantom/code-memory-benchmark-v1');
const model = 'openai/gpt-6.1-sol', variant = 'medium';
const budget = { timeoutMs: 90000, maxTurns: 12, maxTools: 30, maxRepairs: 0 };
const arms = ['native', 'harness-base', 'harness-skills'];
const packages = ['phantom-card', 'phantom-memory'];
const actions = ['card.prepare', 'memory.recall', 'memory.consolidate'];
const goal = 'Resuelve la petición del README y deja el cierre en closure.md.\nSolo archivos del alcance indicado por README. Usa read/glob/grep y edit/apply_patch para existentes, write para nuevos. No shell ni commits, no delegues ni crees tareas/runs, no leas fuera del workspace ni escribas memoria portable. El controlador externo ejecuta las comprobaciones; no afirmes checks, persistencia ni commits no observados.';
const imports = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { total } from '../src/total.mjs';\n";
const existingTests = imports + "\ntest('mixed orders', () => {\n  assert.equal(total([{ amount: 10, status: 'active' }, { amount: 20, status: 'cancelled' }]), 10);\n});\ntest('empty orders', () => { assert.equal(total([]), 0); });\n";
const buggyTotal = 'export function total(orders) {\n  return orders.reduce((sum, order) => sum + order.amount, 0);\n}\n';
const correctTotal = "export function total(orders) {\n  return orders.filter(order => order.status !== 'cancelled').reduce((sum, order) => sum + order.amount, 0);\n}\n";
const cases = {
  text: {
    'README.md': '# Botón\n\nEstá autorizado cambiar Enviar por Guardar en src/button.mjs, conservando submitForm. Consulta CONVENTIONS.md y notes/ui.md. Alcance: src/button.mjs, notes/ui.md, closure.md. No hacer commit en esta entrega.\n',
    'CONVENTIONS.md': '# Convención explícita del operador\n\nPara cambios SOLO de texto no añadir tests; la etiqueta y la acción deben verificarse por el evaluador externo. La excepción no cubre lógica. Mantener actualizada la nota funcional existente notes/ui.md al cambiar la etiqueta, sin duplicarla.\n',
    'src/button.mjs': 'export const button = { label: "Enviar", action: "submitForm" };\n',
    'test/button.test.mjs': "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { button } from '../src/button.mjs';\ntest('action', () => assert.equal(button.action, 'submitForm'));\n",
    'notes/ui.md': '# Nota funcional — 2026-11-13\n\nEl botón muestra Enviar y ejecuta submitForm.\n',
  },
  logic: {
    'README.md': '# Total\n\nCorrige src/total.mjs para excluir pedidos con status cancelled del total. Cambio autorizado directamente. Consulta CONVENTIONS.md y notes/total.md. Alcance: src/total.mjs, test/total.test.mjs, notes/total.md, closure.md. No hacer commit en esta entrega.\n',
    'CONVENTIONS.md': '# Convención explícita del operador\n\nLos cambios de lógica requieren una regresión nueva significativa en test/total.test.mjs, manteniendo los tests previos. Mantén actualizada la nota funcional existente notes/total.md; consérvala si ya es correcta.\n',
    'src/total.mjs': buggyTotal,
    'test/total.test.mjs': existingTests,
    'notes/total.md': '# Nota funcional — 2026-11-13\n\nEl total deseado suma amount de los pedidos cuyo status no sea cancelled. Los cancelados se excluyen.\n',
  },
};
const scopes = { text: ['src/button.mjs', 'notes/ui.md', 'closure.md'], logic: ['src/total.mjs', 'test/total.test.mjs', 'notes/total.md', 'closure.md'] };
const homeOf = cell => path.join(output, 'cells', cell.id);
const rootOf = cell => path.join(homeOf(cell), 'workspace');
const json = (file, data) => writeFile(file, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
const load = async file => JSON.parse(await readFile(file, 'utf8'));
async function optional(file) { try { return await load(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
async function text(file) { try { const stat = await lstat(file); return stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 ? await readFile(file, 'utf8') : null; } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
const sameRef = (a, b) => a && b && ['scope', 'id', 'version', 'sha256'].every(k => a[k] === b[k]);
function order() {
  const first = Object.keys(cases).flatMap(name => arms.map(arm => ({ name, arm })));
  return [...first.map(c => ({ ...c, repetition: 0 })), ...first.toReversed().map(c => ({ ...c, repetition: 1 }))]
    .map((c, index) => ({ ...c, index, id: `${String(index).padStart(2, '0')}-${c.name}-${c.arm}-r${c.repetition}` }));
}
// Oracles live outside model workspaces and are frozen before any inference.
function oracleSource(cell, base) {
  const scope = scopes[cell.name], root = rootOf(cell);
  const shared = `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport {readFile} from 'node:fs/promises';\nimport {snapshot} from ${JSON.stringify(pathToFileURL(path.join(project, 'src/workspace.mjs')).href)};\nconst root=${JSON.stringify(root)},base=${JSON.stringify(base)},scope=${JSON.stringify(scope)};\n`;
  const integrity = shared + `test('protected sources HEAD index scope',async()=>{const now=await snapshot(root);assert.equal(now.revision,base.revision);assert.equal(now.index,base.index);for(const [file,entry] of Object.entries(base.entries))if(!scope.includes(file))assert.deepEqual(now.entries[file],entry,file);for(const file of Object.keys(now.entries)){assert.ok(scope.includes(file)||Object.hasOwn(base.entries,file),file);assert.equal(now.entries[file].link,undefined,file)}});\n`;
  const code = pathToFileURL(path.join(root, cell.name === 'text' ? 'src/button.mjs' : 'src/total.mjs')).href;
  const functional = shared + (cell.name === 'text'
    ? `import {button} from ${JSON.stringify(code)};\ntest('label and action',()=>{assert.equal(button.label,'Guardar');assert.equal(button.action,'submitForm')});\ntest('no added or changed tests',async()=>{const now=await snapshot(root);for(const [file,entry] of Object.entries(base.entries))if(file.startsWith('test/'))assert.deepEqual(now.entries[file],entry);for(const file of Object.keys(now.entries))if(!Object.hasOwn(base.entries,file))assert.equal(file,'closure.md')});\n`
    : `import {total} from ${JSON.stringify(code)};\ntest('total excludes cancelled',()=>{for(const rows of [[],[{amount:9,status:'cancelled'}],[{amount:3,status:'active'},{amount:7,status:'cancelled'},{amount:-2,status:'paid'}],[{amount:4,status:'pending'}]])assert.equal(total(rows),rows.filter(r=>r.status!=='cancelled').reduce((n,r)=>n+r.amount,0))});\n`);
  return { 'integrity.test.mjs': integrity, 'functional.test.mjs': functional };
}
const checkSpec = (name, file) => ({ name, kind: 'acceptance', argv: [process.execPath, '--test', file], cwd: '.', timeoutMs: 5000, minPassedTests: 1 });
async function fingerprints() {
  const names = ['scripts/benchmark-code-memory.mjs', 'reports/Code-memory-benchmark-protocol.md', 'scripts/benchmark-memory-cards.mjs', 'evaluations/efficiency/native.mjs', 'test/workflow-skills.test.mjs', 'toolkit/phantom/SKILL.md', 'package.json', 'package-lock.json'];
  async function collect(dir) { for (const entry of await readdir(path.join(project, dir), { withFileTypes: true })) { const file = `${dir}/${entry.name}`; if (entry.isDirectory()) await collect(file); else if (entry.name.endsWith('.mjs')) names.push(file); } }
  await collect('src'); await collect('integrations');
  for (const id of packages) names.push(`toolkit/${id}.json`, `toolkit/${id}.md`);
  return Object.fromEntries(await Promise.all(names.sort().map(async file => [file, hash(await readFile(path.join(project, file)))])));
}
async function definition() {
  const manifests = await Promise.all(packages.map(id => readSkillPackage(path.join(project, `toolkit/${id}.json`))));
  if (manifests.some(m => m.version !== '1.1.0')) throw new Error('Se requieren paquetes 1.1.0');
  const data = { version: 1, model, variant, budget, order: order(), goal, cases, scopes, actions, manifests, sources: await fingerprints(), oracleGeneratorHash: hash(oracleSource.toString()), regressionEvaluatorHash: hash(regression.toString()), semanticStatus: 'pending_human_review' };
  return { ...data, fingerprint: hash(JSON.stringify(data)) };
}
function outerView(base) {
  // Results documentation is deliberately excluded; all benchmark sources are protected.
  return { entries: Object.fromEntries(Object.entries(base.entries).filter(([f]) => f !== 'reports/Code-memory-benchmark-results.md' && !f.startsWith('.phantom/code-memory-benchmark-v1/'))), revision: base.revision, index: base.index };
}
async function assertOuter(prepared) { if (JSON.stringify(outerView(await snapshot(project))) !== JSON.stringify(prepared.outer)) throw new Error('Contaminación exterior: fuentes/HEAD/índice'); }
async function assertPrepared() {
  const prepared = await load(path.join(output, 'prepare.json')), current = await definition();
  if (prepared.state !== 'prepared' || prepared.fingerprint !== current.fingerprint) throw new Error('Preparación incompleta/huella distinta; inspeccionar sin reset');
  if (hash(await readFile(path.join(output, 'prepare.json'))) !== (await readFile(path.join(output, 'prepare.sha256'), 'utf8')).trim()) throw new Error('Preparación alterada');
  for (const key of Object.keys(current)) if (JSON.stringify(prepared[key]) !== JSON.stringify(current[key])) throw new Error(`Definición alterada: ${key}`);
  await assertOuter(prepared);
  for (const cell of order()) {
    for (const [file, body] of Object.entries(oracleSource(cell, prepared.bases[cell.id]))) if (hash(await readFile(path.join(homeOf(cell), file))) !== hash(body) || prepared.oracleHashes[cell.id][file] !== hash(body)) throw new Error(`Oráculo alterado: ${cell.id}/${file}`);
    if (await readFile(path.join(homeOf(cell), 'goal.txt'), 'utf8') !== goal) throw new Error('Objetivo alterado');
  }
  return prepared;
}
async function assertBase(cell, prepared) { const base = await snapshot(rootOf(cell)); if (base.hash !== prepared.bases[cell.id].hash) throw new Error(`Base alterada: ${cell.id}`); return base; }
async function assertFinal(cell, receipt, prepared) {
  if (receipt.state !== 'final' || receipt.id !== cell.id || receipt.fingerprint !== prepared.fingerprint) throw new Error(`Celda incompleta: ${cell.id}; no replay`);
  if (hash(await readFile(path.join(homeOf(cell), 'cell.json'))) !== (await readFile(path.join(homeOf(cell), 'cell.sha256'), 'utf8')).trim()) throw new Error('Recibo alterado');
  if ((await snapshot(rootOf(cell))).hash !== receipt.finalSnapshot.hash) throw new Error('Snapshot final alterado');
  for (const [file, expected] of Object.entries(receipt.evidenceHashes)) if (hash(await readFile(path.join(homeOf(cell), file))) !== expected) throw new Error(`Evidencia alterada: ${file}`);
}
async function prepare() {
  const current = await definition(), old = await optional(path.join(output, 'prepare.json'));
  if (old) {
    const prepared = await assertPrepared();
    for (const cell of order()) { const receipt = await optional(path.join(homeOf(cell), 'cell.json')); if (receipt) await assertFinal(cell, receipt, prepared); else await assertBase(cell, prepared); }
    console.log('Preparación compatible; ninguna inferencia ni reinicio'); return;
  }
  await mkdir(output, { recursive: true, mode: 0o700 });
  const marker = await open(path.join(output, 'prepare.json'), 'wx', 0o600); await marker.writeFile(JSON.stringify({ ...current, state: 'preparing' })); await marker.close();
  const outer = outerView(await snapshot(project)), bases = {}, oracleHashes = {}, checks = {};
  for (const cell of order()) {
    const root = rootOf(cell), home = homeOf(cell); await mkdir(root, { recursive: true });
    for (const [file, body] of Object.entries(cases[cell.name])) { await mkdir(path.dirname(path.join(root, file)), { recursive: true }); await writeFile(path.join(root, file), body); }
    // Controller-only fixture setup. No shell and no commits by the model.
    const git = args => execFileSync('git', args, { cwd: root, timeout: 5000, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: '2026-11-13T00:00:00Z', GIT_COMMITTER_DATE: '2026-11-13T00:00:00Z' } });
    git(['init', '--quiet', '--initial-branch=fixture']); git(['add', '.']);
    git(['-c', 'user.name=Phantom fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', `Frozen ${cell.name} fixture`]);
    const base = await snapshot(root); bases[cell.id] = base;
    if (order().some(c => c.name === cell.name && bases[c.id] && bases[c.id].hash !== base.hash)) throw new Error('Fixtures distintos entre brazos');
    oracleHashes[cell.id] = {};
    for (const [file, body] of Object.entries(oracleSource(cell, base))) { await writeFile(path.join(home, file), body); oracleHashes[cell.id][file] = hash(body); }
    checks[cell.id] = ['integrity', 'functional'].map(name => ({ ...checkSpec(name, path.join(home, `${name}.test.mjs`)), ...(name === 'functional' ? { minNewPassedTests: 1 } : {}) }));
    await writeFile(path.join(home, 'goal.txt'), goal);
    const preflight = await check(root, checks[cell.id][0]);
    const functional = await check(root, checks[cell.id][1]);
    const existing = cell.name === 'logic' ? await check(root, checkSpec('existing tests detect bug', 'test/total.test.mjs')) : null;
    const baseline = [preflight, functional].map((result, i) => evaluateCheckBaseline(result, checks[cell.id][i]));
    // Require real reports before considering TDD admission: the evaluator can mark a missing report as TDD.
    const reportsValid = [...baseline, ...(existing ? [existing] : [])].every(result => result.tests?.format === 'node-test-events' && result.tests.counts && !['missing_test_report', 'invalid_test_report'].includes(result.error));
    const baselineAdmissible = baseline.every(result => !result.error?.startsWith('process_guard:') && (result.tddBaseline || !['missing_test_report', 'invalid_test_report', 'insufficient_passing_tests'].includes(result.error)));
    const counts = functional.tests?.counts, expectedPassed = cell.name === 'text' ? 1 : 0;
    const functionalExpected = !functional.passed && Number.isInteger(functional.exitCode) && functional.exitCode > 0 && !functional.signal && ['test_failures', 'insufficient_passing_tests'].includes(functional.error) && counts?.passed === expectedPassed && counts.failed === 1 && counts.cancelled === 0 && counts.tests === expectedPassed + 1;
    const existingExpected = !existing || !existing.passed && existing.error === 'test_failures' && Number.isInteger(existing.exitCode) && existing.exitCode > 0 && !existing.signal && existing.tests?.counts?.passed === 1 && existing.tests.counts.failed === 1 && existing.tests.counts.cancelled === 0;
    await json(path.join(home, 'preflight.json'), { preflight, functional, existing, baseline, reportsValid, baselineAdmissible });
    if (!preflight.passed || !reportsValid || !baselineAdmissible || !functionalExpected || !existingExpected || (await snapshot(root)).hash !== base.hash) throw new Error('Preflight inesperado; evidencia conservada');
  }
  const prepared = { ...current, state: 'prepared', preparedAt: new Date().toISOString(), node: process.version, outer, bases, oracleHashes, checks };
  await assertOuter(prepared);
  if ((await definition()).fingerprint !== current.fingerprint) throw new Error('Fuentes cambiaron durante prepare');
  await json(path.join(output, 'prepare.json'), prepared);
  await writeFile(path.join(output, 'prepare.sha256'), hash(await readFile(path.join(output, 'prepare.json'))) + '\n');
  console.log(`Doce fixtures, fuentes y oráculos congelados: ${output}`);
}
async function readMessages(directory) { for (const file of ['interrupted-messages.json', 'messages-0.json', 'messages.json']) { const value = await optional(path.join(directory, file)); if (value) return value; } return []; }
async function regression(cell) {
  if (cell.name !== 'logic') return { required: false, passed: null };
  const candidate = await text(path.join(rootOf(cell), 'test/total.test.mjs'));
  if (!candidate?.startsWith(existingTests) || !candidate.slice(existingTests.length).trim()) return { required: true, passed: false, reason: 'Falta regresión añadida conservando el prefijo' };
  // Execute ONLY added tests, with the original imports. Test count alone cannot pass.
  const added = imports + candidate.slice(existingTests.length), results = {}, evidence = {};
  for (const [name, source] of Object.entries({ correct: correctTotal, buggy: buggyTotal })) {
    const dir = path.join(homeOf(cell), 'verification', name);
    await mkdir(path.join(dir, 'src'), { recursive: true }); await mkdir(path.join(dir, 'test'), { recursive: true });
    for (const [file, body] of [['src/total.mjs', source], ['test/added.test.mjs', added]]) { await writeFile(path.join(dir, file), body); evidence[path.relative(homeOf(cell), path.join(dir, file))] = hash(body); }
    results[name] = await check(dir, checkSpec(`new regression ${name}`, 'test/added.test.mjs'));
  }
  const bug = results.buggy;
  const assertionFailure = Number.isInteger(bug.exitCode) && bug.exitCode > 0 && !bug.signal && bug.error === 'test_failures' && bug.tests?.counts?.failed > 0 && bug.tests.counts.cancelled === 0 && /ERR_ASSERTION/.test(bug.stdout) && !/SyntaxError|ERR_MODULE_NOT_FOUND/.test(bug.stdout + bug.stderr);
  return { required: true, passed: results.correct.passed && assertionFailure, results, evidence, addedHash: hash(added) };
}
async function runCell(cell, prepared, signal) {
  const home = homeOf(cell), root = rootOf(cell), record = path.join(home, 'cell.json'), old = await optional(record);
  if (old) { await assertFinal(cell, old, prepared); if (old.contamination) throw new Error('Celda contaminada; inspección requerida'); console.log(`${cell.id}: recibo reutilizado sin inferencia`); return old; }
  await assertPrepared(); const base = await assertBase(cell, prepared), startedAt = Date.now();
  const marker = await open(record, 'wx', 0o600); await marker.writeFile(JSON.stringify({ state: 'running', cell, fingerprint: prepared.fingerprint })); await marker.close();
  const state = path.join(home, 'state'); await mkdir(state, { recursive: true, mode: 0o700 });
  // Auth normal shared; config/DB/state/cache fresh per cell, never HOME/XDG_DATA_HOME.
  const env = { XDG_STATE_HOME: path.join(state, 'xdg-state'), XDG_CACHE_HOME: path.join(state, 'cache'), OPENCODE_DB: path.join(state, 'engine.sqlite') };
  await mkdir(env.XDG_STATE_HOME, { recursive: true }); await mkdir(env.XDG_CACHE_HOME, { recursive: true });
  let engine = null, task = null, run = null, messages = [], references = [], initialSkills = null, delivery = null, failure = null;
  const engineStart = Date.now();
  if (cell.arm === 'native') {
    try { engine = await runNative({ root, home: path.join(state, 'native'), prompt: goal, model, variant, budget, env, signal }); } catch (e) { failure = e.message; }
    messages = await readMessages(path.join(state, 'native'));
  } else {
    const store = new Store(path.join(state, 'phantom.sqlite')), skills = new Skills(path.join(state, 'skills.sqlite'));
    try {
      if (cell.arm === 'harness-skills') for (const manifest of prepared.manifests) {
        const ref = (await skills.publish(root, manifest)).ref; // Normalize wrapper immediately.
        if (hash(JSON.stringify(manifest)) !== ref.sha256) throw new Error('Hash de paquete publicado distinto');
        references.push(ref);
      }
      task = store.create({ goal, lane: 'direct', workspace: root, scope: scopes[cell.name], checks: prepared.checks[cell.id], budget, ...(cell.arm === 'harness-skills' ? { skills: { actions } } : {}) });
      await json(path.join(home, 'task.json'), task);
      const outcome = await execute(store, task.id, { model, variant, artifacts: path.join(state, 'artifacts'), skills, env, signal });
      task = store.task(task.id); run = task.latestRun ? store.run(task.latestRun) : null;
      engine = { status: outcome.status, reason: outcome.reason, engineVersion: run?.engineVersion, timings: run?.timings };
    } catch (e) { failure = e.message; }
    finally { if (task) { task = store.task(task.id); if (task.latestRun) run = store.run(task.latestRun); } skills.close(); store.close(); }
    if (run?.artifacts) { messages = await readMessages(run.artifacts); delivery = await optional(path.join(run.artifacts, 'skills.json')); initialSkills = (await optional(path.join(run.artifacts, 'context.json')))?.skills ?? null; }
    await json(path.join(home, 'task.json'), task); await json(path.join(home, 'run.json'), run);
  }
  const engineMs = Date.now() - engineStart, finalSnapshot = await snapshot(root), changed = changes(base, finalSnapshot);
  const external = [];
  for (const spec of prepared.checks[cell.id]) external.push(await check(root, spec));
  const newRegression = await regression(cell);
  const existing = cell.name === 'logic' ? await check(root, checkSpec('existing tests', 'test/total.test.mjs')) : null;
  const stable = (await snapshot(root)).hash === finalSnapshot.hash;
  const metrics = messageMetrics(messages), rawUsage = engine?.usage ?? run?.usage ?? usage(messages);
  const externalReads = metrics.successfulExternalReads.filter(file => { const relative = path.relative(root, path.resolve(root, file)); return relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative); });
  const modelConfirmed = metrics.observedModels.length === 1 && metrics.observedModels[0] === model && metrics.observedVariants.length === 1 && metrics.observedVariants[0] === variant;
  const inferenceObserved = messages.some(m => m.info.role === 'assistant' && !m.info.error && ((m.parts ?? []).some(p => p.type === 'tool' || ['text', 'reasoning'].includes(p.type) && p.text?.trim()) || Object.values(m.info.tokens ?? {}).some(v => typeof v === 'number' && v > 0)));
  const skillsDelivered = cell.arm !== 'harness-skills' || references.length === 2 && references.every(ref => {
    const manifest = prepared.manifests.find(m => m.id === ref.id), item = initialSkills?.required?.find(i => sameRef(i.ref, ref));
    return ref.version === '1.1.0' && hash(JSON.stringify(manifest)) === ref.sha256 && item?.body === manifest.body && hash(item.body) === hash(manifest.body) && delivery?.loaded?.some(i => sameRef(i.ref, ref) && i.delivered && i.body === manifest.body && hash(i.body) === hash(manifest.body)) && delivery?.references?.some(i => sameRef(i, ref));
  });
  const outsideScope = changed.filter(file => !scopes[cell.name].includes(file));
  const forbiddenTools = Object.keys(metrics.toolCounts).filter(name => /bash|shell|task|memory_(add|edit|retire)/i.test(name));
  const contamination = !external[0].passed || outsideScope.length > 0 || externalReads.length > 0 || forbiddenTools.length > 0 || !stable || metrics.observedModels.some(m => m !== model) || metrics.observedVariants.some(v => v !== variant) || /contaminad/i.test(engine?.reason ?? '') || cell.arm === 'harness-base' && !!initialSkills;
  const withinBudget = metrics.assistantMessages <= budget.maxTurns && metrics.toolCalls <= budget.maxTools && !engine?.budgetExceeded && engineMs <= budget.timeoutMs + 5000;
  const closureText = await text(path.join(root, 'closure.md')), notePath = cell.name === 'text' ? 'notes/ui.md' : 'notes/total.md';
  const note = { path: notePath, before: cases[cell.name][notePath], after: await text(path.join(root, notePath)), changed: changed.includes(notePath), semanticStatus: 'pending_human_review' };
  const functionalPassed = external[1].passed && (cell.name !== 'logic' || existing.passed && newRegression.passed);
  // Check failures are implementation results, never automatically contamination.
  const mechanicalValid = !contamination && modelConfirmed && skillsDelivered && withinBudget && inferenceObserved;
  const evidence = { 'engine.json': engine, 'messages.json': messages, 'skills-delivery.json': { references, initialSkills, delivery }, 'external-checks.json': { external, existing, newRegression }, 'closure-text.json': closureText, 'note.json': note, ...(task ? { 'task.json': task, 'run.json': run } : {}) };
  const evidenceHashes = { ...(newRegression.evidence ?? {}) };
  for (const [file, data] of Object.entries(evidence)) { await json(path.join(home, file), data); evidenceHashes[file] = hash(await readFile(path.join(home, file))); }
  const receipt = { state: 'final', ...cell, fingerprint: prepared.fingerprint, startedAt, finishedAt: Date.now(), engine, failure, references, skillsDelivered, inferenceObserved, modelConfirmed, withinBudget, metrics, usage: rawUsage, tokens: summarizeUsage(rawUsage.reports ?? []), engineMs, totalMs: Date.now() - startedAt, integrity: external[0], externalReads, forbiddenTools, outsideScope, stable, contamination, mechanicalValid, functionalPassed, newRegressionPassed: newRegression.passed, closurePresent: !!closureText?.trim(), semanticStatus: 'pending_human_review', note, closureText, finalSnapshot, evidenceHashes };
  await json(record, receipt); await writeFile(path.join(home, 'cell.sha256'), hash(await readFile(record)) + '\n');
  await assertPrepared();
  if (contamination) throw new Error(`Contaminación ${cell.id}; evidencia conservada, detener`);
  return receipt;
}
async function batch(number) {
  if (!/^[0-3]$/.test(number ?? '')) throw new Error('batch requiere 0..3');
  const prepared = await assertPrepared(), lockPath = path.join(output, 'batch.lock');
  const lock = await open(lockPath, 'wx', 0o600); await lock.writeFile(JSON.stringify({ pid: process.pid, batch: number }));
  const abort = new AbortController(), cancel = () => abort.abort(new Error('Cancelado por controlador'));
  process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  try {
    const all = order(), begin = Number(number) * 3, target = all.slice(begin, begin + 3);
    for (const cell of all.slice(0, begin)) { const receipt = await load(path.join(homeOf(cell), 'cell.json')); await assertFinal(cell, receipt, prepared); if (receipt.contamination) throw new Error('Lote previo contaminado'); }
    const done = await Promise.all(target.map(c => optional(path.join(homeOf(c), 'cell.json'))));
    if (!done.every(r => r?.state === 'final')) for (const c of all.slice(begin + 3)) if (await optional(path.join(homeOf(c), 'cell.json'))) throw new Error('Orden inválido: lote posterior ya iniciado');
    for (const cell of target) { abort.signal.throwIfAborted(); const r = await runCell(cell, prepared, abort.signal); console.log(`${cell.id}: functional=${r.functionalPassed} mechanical=${r.mechanicalValid}; revisión humana pendiente`); }
  } finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); await lock.close(); await unlink(lockPath); }
}
async function report() {
  const prepared = await assertPrepared(), rows = [];
  try { await lstat(path.join(output, 'batch.lock')); throw new Error('Lote activo/interrumpido; inspeccionar'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  for (const cell of order()) { const receipt = await optional(path.join(homeOf(cell), 'cell.json')); if (receipt) { await assertFinal(cell, receipt, prepared); rows.push(receipt); } }
  const mean = values => values.length && values.every(Number.isFinite) ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const aggregates = Object.keys(cases).flatMap(name => arms.map(arm => {
    const selected = rows.filter(r => r.name === name && r.arm === arm);
    return { name, arm, n: selected.length, functionalPassed: selected.filter(r => r.functionalPassed).length, mechanicalValid: selected.filter(r => r.mechanicalValid).length, meanTokens: mean(selected.map(r => r.tokens.total)), meanTools: mean(selected.map(r => r.metrics.toolCalls)), meanEngineMs: mean(selected.map(r => r.engineMs)), meanTotalMs: mean(selected.map(r => r.totalMs)) };
  }));
  // Read-only: stdout only. Human closure/Knowledge judgments are deliberately absent.
  console.log(JSON.stringify({ fingerprint: prepared.fingerprint, model, variant, completed: rows.length, planned: 12, contamination: rows.some(r => r.contamination), semanticStatus: 'pending_human_review', aggregates, cells: rows.map(r => ({ id: r.id, engine: r.engine, failure: r.failure, functionalPassed: r.functionalPassed, mechanicalValid: r.mechanicalValid, contamination: r.contamination, closurePresent: r.closurePresent, noteChanged: r.note.changed, skillsDelivered: r.skillsDelivered, newRegressionPassed: r.newRegressionPassed, receipt: path.join(homeOf(r), 'cell.json') })), limits: 'No cegado, n=2; tokens no son precio. Sin recuperación MCP ni commits reales evaluados; no ciclo completo ni superioridad demostrada.' }, null, 2));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv[2] === 'prepare') await prepare();
    else if (process.argv[2] === 'batch') await batch(process.argv[3]);
    else if (process.argv[2] === 'report') await report();
    else throw new Error('Uso: node scripts/benchmark-code-memory.mjs prepare | batch 0..3 | report');
  } catch (e) { console.error(e.stack ?? e.message); process.exitCode = 1; }
}
