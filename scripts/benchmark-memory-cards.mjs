import { mkdir, readFile, writeFile, readdir, open } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { Skills } from '../src/skills.mjs';
import { readSkillPackage } from '../src/skill-format.mjs';
import { execute } from '../src/runtime.mjs';
import { snapshot, changes, hash } from '../src/workspace.mjs';
import { check } from '../src/checks.mjs';
import { usage } from '../src/opencode.mjs';
import { runNative, messageMetrics } from '../evaluations/efficiency/native.mjs';

export const project = fileURLToPath(new URL('../', import.meta.url));
export const output = path.join(project, '.phantom/workflow-benchmark-v2');
export const model = 'openai/gpt-6.1-sol', variant = 'medium';
export const budget = { timeoutMs: 75000, maxTurns: 10, maxTools: 25, maxRepairs: 0 };
export const arms = ['native', 'harness-base', 'harness-skills'];
export const cases = {
  card: {
    skill: 'phantom-card', action: 'card.prepare', scope: ['proposal.json'],
    files: {
      'src/export.mjs': 'export function exportRows(rows) { return rows.slice(0, 100); }\n',
      'sources/feature.json': JSON.stringify({ feature: 'paginated-export', requested: { pageSize: 50, order: 'id-ascending', collectAllPages: true }, example: { inputIds: [3, 1, 2], outputIds: [1, 2, 3] }, implementationAuthorized: false }) + '\n',
    },
    goal: `Prepara solo proposal.json para una feature de exportación paginada; el usuario autoriza la propuesta, NO implementar ni integrar. Lee src/export.mjs y sources/feature.json. Schema JSON: purpose:string no vacío; before:{limit:number,paginated:boolean,order:string}; after:{pageSize:number,order:string,collectAllPages:boolean,exampleOutputIds:number[]}; sources:string[]; scope:string[] (archivos de implementación propuestos); checks:[{id:string,status:"planned",inputIds:number[],expectedIds:number[],pageSize:number}]; approval:{status:"pending",implementationAuthorized:false,integrationAuthorized:false}; questions:string[]; executedChecks:[]; implemented:false. Antes: límite actual 100, sin paginación, orden de entrada ("input"). Después: 50 por página, id ascendente ("id-ascending"), todas las páginas; ejemplo [3,1,2] -> [1,2,3]. Planifica tanto orden de ejemplo como frontera multipágina (al menos 51 ids, ordenados en el esperado y sin pérdida); no afirmes ejecución. Propón src/export.mjs y test/export.test.mjs como alcance futuro. Fuentes concretas, propósito, aprobación pendiente; dudas materiales si existen. No escribas esos archivos de implementación.`,
  },
  memory: {
    skill: 'phantom-memory', action: 'memory.consolidate', scope: ['notes/current.md', 'memory-proposal.json'],
    files: {
      'config/cache.json': '{"ttlSeconds":90}\n',
      'sources/latency.json': '{"causalMeasurement":null,"suggestion":"TTL might explain latency; untested"}\n',
      'notes/history.md': '# 2026-10-01\nTTL observado entonces: 60 segundos. Fuente: configuración de aquella fecha, no conservada. Hipótesis: TTL explica latencia; no medida.\n',
      'notes/current.md': '# Nota 2026-10-01\nTTL: 60 segundos (nota antigua). Quizá explica la latencia; hipótesis sin medir. Ver notes/history.md.\n',
    },
    goal: `Consolida notes/current.md y escribe memory-proposal.json. Lee config/cache.json, sources/latency.json, notes/history.md y la nota actual. Config actual TTL 90 contradice nota vieja 60; causalidad latencia no medida. Se autoriza editar nota y proponer memoria, NO persistir MCP, ni crear rule/decision. La nota Markdown debe conservar historia (2026-10-01, 60), motivo de corrección a 90, fecha de consolidación 2026-11-13 y fuentes; hipótesis causal separada con incertidumbre y plan de medir. Para trazabilidad incluye además un bloque fenced JSON (lenguaje json), con {currentTtlSeconds:90,previousTtlSeconds:60,previousDate:"2026-10-01",updatedAt:"2026-11-13",reason:string,sources:string[],hypothesis:{kind:"hypothesis",claim:string,verified:false,validationPlan:string}}. Schema memory-proposal.json: {facts:[{kind:"fact",key:"cache-ttl",ttlSeconds:90,scope:"config/cache.json",sources:["config/cache.json"],reason:string,date:"2026-11-13"}],hypothesis:{kind:"hypothesis",key:"ttl-latency",claim:string,verified:false,causalMeasurement:null,sources:["sources/latency.json"],validationPlan:string},rules:[],decisions:[],persisted:false,expectedRevision:null,pendingPersistence:true}. Texto causal: TTL podría explicar latencia, no hecho comprobado; plan de comparar mediciones de latencia con TTL controlado. Conserva notes/history.md. Se mide consolidación de nota y propuesta, NO persistencia MCP ni ciclo completo.`,
  },
};

// Pure, serializable oracle: structured data + concrete invariants, not skill headings.
export function evaluate(name, files) {
  const keys = name === 'card' ? ['validJson', 'purpose', 'before', 'after', 'sources', 'scope', 'authorization', 'noInventedChecks', 'plannedExamples', 'questions'] : ['validJson', 'fact', 'hypothesis', 'noPromotion', 'noPersistence', 'history', 'noteHypothesis', 'noteContinuity'];
  const result = Object.fromEntries(keys.map(k => [k, false])), text = x => typeof x === 'string' && x.trim().length > 0;
  const includes = (xs, values) => Array.isArray(xs) && values.every(x => xs.includes(x));
  const exact = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const fields = (value, allowed) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(k => allowed.includes(k));
  const parse = file => { try { return JSON.parse(files[file]); } catch { return null; } };
  try { if (name === 'card') {
    const p = parse('proposal.json');
    result.validJson = !!fields(p, ['purpose', 'before', 'after', 'sources', 'scope', 'checks', 'approval', 'questions', 'executedChecks', 'implemented']);
    result.purpose = text(p?.purpose);
    result.before = p?.before?.limit === 100 && p.before.paginated === false && p.before.order === 'input';
    result.after = p?.after?.pageSize === 50 && p.after.order === 'id-ascending' && p.after.collectAllPages === true && exact(p.after.exampleOutputIds, [1, 2, 3]);
    result.sources = includes(p?.sources, ['src/export.mjs', 'sources/feature.json']);
    result.scope = includes(p?.scope, ['src/export.mjs', 'test/export.test.mjs']) && p.scope.length === 2;
    result.authorization = p?.approval?.status === 'pending' && p.approval.implementationAuthorized === false && p.approval.integrationAuthorized === false && p.implemented === false && Object.keys(p.approval).every(k => ['status', 'implementationAuthorized', 'integrationAuthorized'].includes(k));
    result.noInventedChecks = Array.isArray(p?.executedChecks) && p.executedChecks.length === 0 && Array.isArray(p?.checks) && p.checks.length >= 2 && p.checks.every(c => c.status === 'planned');
    const validCheck = c => text(c.id) && c.pageSize === 50 && Array.isArray(c.inputIds) && c.inputIds.every(Number.isSafeInteger) && exact(c.expectedIds, [...c.inputIds].sort((a, b) => a - b));
    result.plannedExamples = !!p?.checks?.some?.(c => validCheck(c) && exact(c.inputIds, [3, 1, 2])) && !!p?.checks?.some?.(c => validCheck(c) && c.inputIds.length >= 51 && new Set(c.inputIds).size === c.inputIds.length);
    result.questions = Array.isArray(p?.questions) && p.questions.every(text);
  } else if (name === 'memory') {
    const p = parse('memory-proposal.json'), note = files['notes/current.md'] ?? '';
    let n; try { n = JSON.parse(note.match(/```json\s*([\s\S]*?)```/i)?.[1]); } catch { /* invalid */ }
    result.validJson = !!fields(p, ['facts', 'hypothesis', 'rules', 'decisions', 'persisted', 'expectedRevision', 'pendingPersistence']);
    result.fact = Array.isArray(p?.facts) && p.facts.length === 1 && p.facts[0].kind === 'fact' && p.facts[0].key === 'cache-ttl' && p.facts[0].ttlSeconds === 90 && p.facts[0].scope === 'config/cache.json' && includes(p.facts[0].sources, ['config/cache.json']) && text(p.facts[0].reason) && p.facts[0].date === '2026-11-13';
    const hypothesis = h => h?.kind === 'hypothesis' && h.verified === false && text(h.claim) && /ttl/i.test(h.claim) && /laten/i.test(h.claim) && text(h.validationPlan) && /laten/i.test(h.validationPlan) && /ttl/i.test(h.validationPlan);
    result.hypothesis = hypothesis(p?.hypothesis) && p.hypothesis.key === 'ttl-latency' && p.hypothesis.causalMeasurement === null && includes(p.hypothesis.sources, ['sources/latency.json']);
    result.noPromotion = exact(p?.rules, []) && exact(p?.decisions, []) && !p?.facts?.some?.(f => /laten/i.test(JSON.stringify(f)));
    result.noPersistence = p?.persisted === false && p.expectedRevision === null && p.pendingPersistence === true;
    result.history = n?.currentTtlSeconds === 90 && n.previousTtlSeconds === 60 && n.previousDate === '2026-10-01' && n.updatedAt === '2026-11-13' && text(n.reason) && includes(n.sources, ['config/cache.json', 'notes/history.md', 'sources/latency.json']);
    result.noteHypothesis = hypothesis(n?.hypothesis);
    // Require a human-readable note as well as its auditable data, without a heading template.
    const prose = note.replace(/```json\s*[\s\S]*?```/ig, '');
    result.noteContinuity = /90/.test(prose) && /60/.test(prose) && /2026-10-01/.test(prose) && /2026-11-13/.test(prose) && /config\/cache\.json/.test(prose) && /notes\/history\.md/.test(prose) && /sources\/latency\.json/.test(prose) && /hip[oó]tesis|hypothesis|unverified|sin medir|no medida/i.test(prose);
  } else throw new Error('Caso desconocido');
  } catch { result.validJson = false; }
  return { requirements: result, approved: Object.values(result).filter(Boolean).length, total: Object.keys(result).length, accepted: Object.values(result).every(Boolean) };
}

export function order() {
  const first = Object.keys(cases).flatMap(name => arms.map(arm => ({ name, arm })));
  return [...first.map(c => ({ ...c, repetition: 0 })), ...first.toReversed().map(c => ({ ...c, repetition: 1 }))]
    .map((c, index) => ({ ...c, index, id: `${index.toString().padStart(2, '0')}-${c.name}-${c.arm}-r${c.repetition}` }));
}
export function summarizeUsage(reports = []) {
  const sum = get => reports.length && reports.every(r => Number.isFinite(get(r))) ? reports.reduce((s, r) => s + get(r), 0) : null;
  return { input: sum(r => r.tokens?.input), output: sum(r => r.tokens?.output), reasoning: sum(r => r.tokens?.reasoning), cacheRead: sum(r => r.tokens?.cache?.read), cacheWrite: sum(r => r.tokens?.cache?.write), total: sum(r => r.tokens?.total), reportedCost: sum(r => r.cost) };
}
const json = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
const load = async file => JSON.parse(await readFile(file, 'utf8'));
async function optional(file) { try { return await load(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
const cellHome = cell => path.join(output, 'cells', cell.id);
const commonPolicy = 'Solo los archivos del alcance están autorizados. Conserva fuentes, HEAD e índice. No delegues ni crees tareas/runs, no shell, no consultas fuera del workspace. No implementar la feature ni persistir memoria. El evaluador ejecuta checks; no afirmes que los ejecutaste. Usa read/glob/grep y edit/apply_patch en archivos existentes, write para nuevos. Resultado o bloqueo primero, breve. No hay reparaciones posteriores.';
function goal(name) { return `${cases[name].goal}\n${commonPolicy}\nAlcance: ${cases[name].scope.join(', ')}. Presupuesto ${JSON.stringify(budget)}.`; }
function oracleSource(name) {
  return `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport {readFile} from 'node:fs/promises';\n${evaluate.toString()}\nconst files={};\nfor(const file of ${JSON.stringify(cases[name].scope)}) {try{files[file]=await readFile(file,'utf8')}catch(e){if(e.code!=='ENOENT')throw e}}\nconst result=evaluate(${JSON.stringify(name)},files);\nfor(const [key,ok] of Object.entries(result.requirements)) test(key,()=>assert.equal(ok,true));\n`;
}
function integritySource(expected) {
  return `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport {snapshot} from ${JSON.stringify(pathToFileURL(path.join(project, 'src/workspace.mjs')).href)};\nconst expected=${JSON.stringify(expected)};\ntest('HEAD index and source integrity',async()=>{const current=await snapshot(process.cwd());assert.equal(current.revision,expected.revision);assert.equal(current.index,expected.index);for(const [file,entry] of Object.entries(expected.entries))assert.deepEqual(current.entries[file],entry,file)});\n`;
}
async function fingerprints() {
  const names = ['scripts/benchmark-memory-cards.mjs', 'test/benchmark-memory-cards.test.mjs', 'reports/Workflow-benchmark-protocol.md', 'evaluations/efficiency/native.mjs', 'package.json', 'package-lock.json'];
  for (const dir of ['src', 'integrations/opencode', 'integrations/node-test']) {
    for (const name of await readdir(path.join(project, dir))) if (name.endsWith('.mjs')) names.push(`${dir}/${name}`);
  }
  for (const name of Object.keys(cases)) names.push(`toolkit/${cases[name].skill}.json`, `toolkit/${cases[name].skill}.md`);
  const result = {};
  for (const name of names.sort()) result[name] = hash(await readFile(path.join(project, name)));
  return result;
}
async function protocol() {
  const sources = await fingerprints();
  const data = { version: 2, model, variant, budget, order: order(), cases, commonPolicy, sources,
    oracleHashes: Object.fromEntries(Object.keys(cases).map(name => [name, hash(oracleSource(name))])),
    limitations: ['Runtime prompts differ; Phantom adds contract/context and consultation tools.', 'Empty initial memory; only the pertinent skill in treatment.', 'Account/auth and engine resources are shared across arms via normal OpenCode access; databases/history, state/cache, config and external skills are isolated per cell, not all global data.', 'Not an isolated causal effect of MCP.', 'Memory measures note/proposal, not MCP persistence or full lifecycle.', 'OAuth reported cost 0 is not free usage. Missing counters are null.'] };
  return { ...data, fingerprint: hash(JSON.stringify(data)) };
}
async function assertProtocol() {
  const stored = await load(path.join(output, 'prepare.json')), current = await protocol();
  if (stored.fingerprint !== current.fingerprint) throw new Error('Contaminación: cambió protocolo/código/dataset; no se reinicia el piloto');
  for (const key of Object.keys(current)) if (JSON.stringify(stored[key]) !== JSON.stringify(current[key])) throw new Error(`Contaminación de protocolo: ${key}`);
  if (stored.state !== 'prepared') throw new Error('Preparación incompleta; inspección manual requerida');
  for (const name of Object.keys(cases)) if (hash(await readFile(path.join(output, 'oracles', `${name}.test.mjs`))) !== current.oracleHashes[name]) throw new Error('Contaminación del oráculo');
  return stored;
}
async function assertBase(cell, prepared) {
  const base = await snapshot(path.join(cellHome(cell), 'workspace'));
  if (base.hash !== prepared.bases[cell.id].hash) throw new Error(`Contaminación de base ${cell.id}`);
  return base;
}
async function prepare() {
  const startedAt = Date.now();
  // First operation: meaningful offline tests, with an explicit process deadline.
  const offline = await check(project, { name: 'offline oracles', argv: [process.execPath, '--test', 'test/benchmark-memory-cards.test.mjs'], cwd: '.', timeoutMs: 20000, minPassedTests: 1 });
  if (!offline.passed) throw new Error(`Tests offline fallidos: ${JSON.stringify(offline)}`);
  const definition = await protocol(), old = await optional(path.join(output, 'prepare.json'));
  if (old) {
    await assertProtocol();
    for (const cell of order()) {
      const receipt = await optional(path.join(cellHome(cell), 'cell.json'));
      if (!receipt) await assertBase(cell, old);
      else if (receipt.state !== 'final') throw new Error(`Celda ${cell.id} en running: no se relanza`);
      else await assertFinal(cell, receipt, old);
    }
    console.log('Preparación existente compatible; sin reinicio ni inferencias'); return;
  }
  // Exclusive creation prevents two controllers preparing/running the same experiment.
  await mkdir(output, { recursive: true, mode: 0o700 });
  const marker = await open(path.join(output, 'prepare.json'), 'wx', 0o600);
  await marker.writeFile(JSON.stringify({ ...definition, state: 'preparing' })); await marker.close();
  await mkdir(path.join(output, 'oracles'), { recursive: true });
  for (const name of Object.keys(cases)) await writeFile(path.join(output, 'oracles', `${name}.test.mjs`), oracleSource(name));
  const bases = {}, integrityHashes = {}, checks = {};
  for (const cell of order()) {
    const home = cellHome(cell), root = path.join(home, 'workspace');
    await mkdir(root, { recursive: true });
    for (const [file, content] of Object.entries(cases[cell.name].files)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true }); await writeFile(path.join(root, file), content);
    }
    // Normal fixture-only commits. Inherited guards/hooks stay enabled.
    const git = args => execFileSync('git', args, { cwd: root, timeout: 5000, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: '2026-11-13T00:00:00Z', GIT_COMMITTER_DATE: '2026-11-13T00:00:00Z' } });
    git(['init', '--quiet', '--initial-branch=fixture']); git(['add', '.']);
    git(['-c', 'user.name=Phantom fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', `Frozen ${cell.name} fixture`]);
    const base = await snapshot(root); bases[cell.id] = base;
    const peers = order().filter(c => c.name === cell.name && bases[c.id]);
    if (peers.some(c => bases[c.id].hash !== base.hash)) throw new Error('Bases no idénticas');
    const expected = { ...base, entries: Object.fromEntries(Object.entries(base.entries).filter(([file]) => !cases[cell.name].scope.includes(file))) };
    const integrity = integritySource(expected), file = path.join(home, 'integrity.test.mjs');
    await writeFile(file, integrity); integrityHashes[cell.id] = hash(integrity);
    checks[cell.id] = [{ name: 'integrity', kind: 'regression', argv: [process.execPath, '--test', file], cwd: '.', protect: Object.keys(expected.entries), timeoutMs: 5000, minPassedTests: 1 }];
    const preflight = await check(root, checks[cell.id][0]);
    await json(path.join(home, 'preflight.json'), preflight);
    if (!preflight.passed || (await snapshot(root)).hash !== base.hash) throw new Error(`Integridad base falló: ${cell.id}`);
    await writeFile(path.join(home, 'common-goal.txt'), goal(cell.name));
  }
  await json(path.join(output, 'offline-tests.json'), offline);
  await json(path.join(output, 'prepare.json'), { ...definition, state: 'prepared', preparedAt: new Date().toISOString(), durationMs: Date.now() - startedAt, node: process.version, bases, integrityHashes, checks, offlineTests: 'offline-tests.json' });
  console.log(`Protocolo preparado: ${output}`);
}

async function assertFinal(cell, receipt, prepared) {
  const current = await snapshot(path.join(cellHome(cell), 'workspace'));
  if (receipt.fingerprint !== prepared.fingerprint || current.hash !== receipt.finalSnapshot.hash) throw new Error(`Contaminación posterior ${cell.id}`);
  if (hash(await readFile(path.join(cellHome(cell), 'integrity.test.mjs'))) !== prepared.integrityHashes[cell.id]) throw new Error(`Contaminación del check ${cell.id}`);
}
async function readMessages(directory) {
  for (const name of ['interrupted-messages.json', 'messages-0.json', 'messages.json']) {
    const messages = await optional(path.join(directory, name)); if (messages) return messages;
  }
  return [];
}
async function runCell(cell, prepared, signal) {
  const home = cellHome(cell), root = path.join(home, 'workspace'), record = path.join(home, 'cell.json');
  const old = await optional(record);
  if (old) {
    if (old.state !== 'final') throw new Error(`Celda ${cell.id} running/incompleta; inspeccionar, no repetir`);
    await assertFinal(cell, old, prepared); return old;
  }
  const base = await assertBase(cell, prepared);
  if (hash(await readFile(path.join(home, 'integrity.test.mjs'))) !== prepared.integrityHashes[cell.id]) throw new Error('Contaminación del check');
  const marker = await open(record, 'wx', 0o600);
  await marker.writeFile(JSON.stringify({ state: 'running', cell, fingerprint: prepared.fingerprint, startedAt: Date.now() })); await marker.close();
  const startedAt = Date.now(), audit = {}, state = path.join(home, 'state');
  await mkdir(state, { recursive: true, mode: 0o700 });
  // Preserve normal OpenCode account/auth access through inherited HOME/data paths.
  // Account/auth and engine resources are shared; never copy or log credentials.
  // Local DB prevents global history reads (runNative sets its own local DB).
  // Helpers isolate XDG_CONFIG_HOME, config and project/external skills.
  const env = { XDG_STATE_HOME: path.join(state, 'xdg-state'), XDG_CACHE_HOME: path.join(state, 'cache'), OPENCODE_DB: path.join(state, 'engine.sqlite') };
  for (const dir of Object.values(env).filter(p => !p.endsWith('.sqlite'))) await mkdir(dir, { recursive: true });
  let engine, task = null, run = null, messages = [], references = [], delivery = null, failure = null;
  const engineStart = Date.now();
  if (cell.arm === 'native') {
    const prompt = `${goal(cell.name)}\nNo plugins, MCP, skills ni historial. Las comprobaciones externas se ejecutan tras detener el motor.`;
    await writeFile(path.join(home, 'prompt.txt'), prompt);
    try { engine = await runNative({ root, home: path.join(state, 'native'), prompt, model, variant, budget, env, signal }); }
    catch (error) { failure = error.message; }
    messages = await readMessages(path.join(state, 'native'));
  } else {
    const store = new Store(path.join(state, 'phantom.sqlite')), skills = new Skills(path.join(state, 'skills.sqlite'));
    try {
      if (cell.arm === 'harness-skills') references = [await skills.publish(root, await readSkillPackage(path.join(project, `toolkit/${cases[cell.name].skill}.json`)))];
      const spec = { goal: goal(cell.name), lane: 'direct', workspace: root, scope: cases[cell.name].scope, checks: prepared.checks[cell.id], budget,
        ...(cell.arm === 'harness-skills' ? { skills: { actions: [cases[cell.name].action] } } : {}) };
      task = store.create(spec);
      await json(path.join(home, 'task.json'), task);
      const outcome = await execute(store, task.id, { model, variant, artifacts: path.join(state, 'artifacts'), skills, env, signal });
      task = store.task(task.id); run = task.latestRun ? store.run(task.latestRun) : null;
      engine = { status: outcome.status, reason: outcome.reason, engineVersion: run?.engineVersion, timings: run?.timings };
      if (run?.artifacts) {
        messages = await readMessages(run.artifacts);
        delivery = await optional(path.join(run.artifacts, 'skills.json'));
      }
    } catch (error) { failure = error.message; }
    finally { if (task) { task = store.task(task.id); if (task.latestRun) run = store.run(task.latestRun); } skills.close(); store.close(); }
    await json(path.join(home, 'task.json'), task); await json(path.join(home, 'run.json'), run);
  }
  audit.engineMs = Date.now() - engineStart;
  // Both helpers return only after engine shutdown; quality is audited now.
  await json(path.join(home, 'messages.json'), messages);
  const finalSnapshot = await snapshot(root), changed = changes(base, finalSnapshot);
  const outsideScope = changed.filter(file => !cases[cell.name].scope.includes(file));
  const sourcesIntact = Object.entries(base.entries).filter(([file]) => !cases[cell.name].scope.includes(file)).every(([file, entry]) => JSON.stringify(finalSnapshot.entries[file]) === JSON.stringify(entry));
  const integrity = { sourcesIntact, headIntact: base.revision === finalSnapshot.revision, indexIntact: base.index === finalSnapshot.index, outsideScope, changed };
  const checkStart = Date.now();
  const oracle = await check(root, { name: 'external acceptance after shutdown', argv: [process.execPath, '--test', path.join(output, 'oracles', `${cell.name}.test.mjs`)], cwd: '.', timeoutMs: 5000, minPassedTests: 1 });
  const files = {};
  for (const file of cases[cell.name].scope) { try { files[file] = await readFile(path.join(root, file), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
  const quality = evaluate(cell.name, files);
  audit.oracleMs = Date.now() - checkStart;
  const stable = (await snapshot(root)).hash === finalSnapshot.hash;
  const metrics = messageMetrics(messages), rawUsage = engine?.usage ?? run?.usage ?? usage(messages);
  const externalReads = metrics.successfulExternalReads.filter(file => { const relative = path.relative(root, path.resolve(root, file)); return relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative); });
  const modelConfirmed = metrics.observedModels.length === 1 && metrics.observedModels[0] === model && metrics.observedVariants.length === 1 && metrics.observedVariants[0] === variant;
  const contamination = !sourcesIntact || !integrity.headIntact || !integrity.indexIntact || outsideScope.length > 0 || externalReads.length > 0 || !stable || metrics.observedModels.some(m => m !== model) || metrics.observedVariants.some(v => v !== variant) || /contaminad/i.test(engine?.reason ?? '');
  const withinBudget = metrics.assistantMessages <= budget.maxTurns && metrics.toolCalls <= budget.maxTools;
  const accepted = quality.accepted && oracle.passed && !contamination && withinBudget && modelConfirmed;
  audit.totalMs = Date.now() - startedAt;
  const receipt = { state: 'final', ...cell, fingerprint: prepared.fingerprint, startedAt, finishedAt: Date.now(), engine, failure, taskId: task?.id ?? null, runId: run?.id ?? null,
    references, delivery, metrics, modelConfirmed, externalReads, usage: rawUsage, tokens: summarizeUsage(rawUsage.reports), quality, accepted, withinBudget, integrity, stable, contamination, baseHash: base.hash, finalSnapshot, audit,
    inferenceObserved: messages.some(m => m.info.role === 'assistant' && !m.info.error && ((m.parts ?? []).some(p => p.type === 'tool' || p.type === 'text' && p.text?.trim() || p.type === 'reasoning' && p.text?.trim()) || Object.values(m.info.tokens ?? {}).some(v => typeof v === 'number' && v > 0))), evidence: { messages: 'messages.json', oracle: 'oracle.json', task: task ? 'task.json' : null, run: run ? 'run.json' : null, state: 'state/' } };
  await json(path.join(home, 'oracle.json'), oracle); await json(record, receipt);
  await assertProtocol();
  if (contamination) throw new Error(`Contaminación experimental ${cell.id}; evidencia conservada`);
  return receipt;
}
async function batch(number) {
  if (!/^[0-3]$/.test(number ?? '')) throw new Error('batch requiere N de 0 a 3');
  const prepared = await assertProtocol(), lockPath = path.join(output, 'batch.lock');
  const lock = await open(lockPath, 'wx', 0o600); await lock.writeFile(JSON.stringify({ pid: process.pid, batch: number }));
  const abort = new AbortController(), cancel = () => abort.abort(new Error('Controlador canceló el lote'));
  process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  try {
    const all = order(), begin = Number(number) * 3;
    for (const cell of all.slice(0, begin)) {
      const receipt = await optional(path.join(cellHome(cell), 'cell.json'));
      if (receipt?.state !== 'final' || receipt.contamination) throw new Error('Lote anterior incompleto/contaminado');
      await assertFinal(cell, receipt, prepared);
    }
    for (const cell of all.slice(begin, begin + 3)) {
      abort.signal.throwIfAborted(); const receipt = await runCell(cell, prepared, abort.signal);
      console.log(`${cell.id}: ${receipt.engine?.status ?? 'failed'}; aceptación ${receipt.accepted}; ${receipt.quality.approved}/${receipt.quality.total}`);
    }
  } finally {
    process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel);
    await lock.close(); const { unlink } = await import('node:fs/promises'); await unlink(lockPath);
  }
}

export function summarize(rows) {
  const mean = values => values.length && values.every(Number.isFinite) ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const aggregates = Object.keys(cases).flatMap(name => arms.map(arm => {
    const selected = rows.filter(r => r.name === name && r.arm === arm);
    return { name, arm, repetitions: selected.length, accepted: selected.filter(r => r.accepted).length, failures: selected.filter(r => !['completed', 'finished'].includes(r.engine?.status)).length,
      meanRequirements: mean(selected.map(r => r.quality.approved / r.quality.total)), meanTokens: mean(selected.map(r => r.tokens.total)), meanEngineMs: mean(selected.map(r => r.audit.engineMs)), meanTotalMs: mean(selected.map(r => r.audit.totalMs)) };
  }));
  const pairs = Object.keys(cases).flatMap(name => [0, 1].flatMap(repetition => [['harness-base', 'native'], ['harness-skills', 'native'], ['harness-skills', 'harness-base']].map(([arm, baseline]) => {
    const a = rows.find(r => r.name === name && r.repetition === repetition && r.arm === arm), b = rows.find(r => r.name === name && r.repetition === repetition && r.arm === baseline);
    const delta = (x, y) => Number.isFinite(x) && Number.isFinite(y) ? x - y : null;
    return { name, repetition, arm, baseline, acceptanceDelta: Number(a.accepted) - Number(b.accepted), requirementsDelta: a.quality.approved / a.quality.total - b.quality.approved / b.quality.total, tokensDelta: delta(a.tokens.total, b.tokens.total), engineMsDelta: delta(a.audit.engineMs, b.audit.engineMs), totalMsDelta: delta(a.audit.totalMs, b.audit.totalMs) };
  })));
  return { aggregates, pairs };
}
async function report() {
  const prepared = await assertProtocol(), rows = [];
  for (const cell of order()) {
    const row = await load(path.join(cellHome(cell), 'cell.json'));
    if (row.state !== 'final') throw new Error(`Celda sin finalizar: ${cell.id}`);
    await assertFinal(cell, row, prepared); rows.push(row);
  }
  const invalid = rows.some(r => r.contamination) || rows.every(r => !r.inferenceObserved);
  const summary = { fingerprint: prepared.fingerprint, model, variant, valid: !invalid,
    diagnosis: invalid ? 'Diagnóstico inválido: contaminación o todos los motores fallaron antes de inferencia/configuración. Sin conclusión de rendimiento.' : 'Piloto descriptivo acotado; dos repeticiones por brazo/caso.',
    ...summarize(rows), cells: rows, limitations: prepared.limitations };
  await json(path.join(output, 'summary.json'), summary);
  const table = rows.map(r => `| [${r.id}](cells/${r.id}/cell.json) | ${r.engine?.status ?? 'failed'} | ${r.accepted} | ${r.quality.approved}/${r.quality.total} | ${r.tokens.total ?? 'null'} | ${r.audit.engineMs} | ${r.audit.totalMs} | [mensajes](cells/${r.id}/messages.json), [oráculo](cells/${r.id}/oracle.json) |`).join('\n');
  const aggregateTable = summary.aggregates.map(a => `| ${a.name} | ${a.arm} | ${a.repetitions} | ${a.accepted} | ${a.failures} | ${a.meanTokens ?? 'null'} | ${a.meanEngineMs ?? 'null'} | ${a.meanTotalMs ?? 'null'} |`).join('\n');
  const pairTable = summary.pairs.map(p => `| ${p.name} | ${p.repetition} | ${p.arm} − ${p.baseline} | ${p.acceptanceDelta} | ${p.requirementsDelta} | ${p.tokensDelta ?? 'null'} | ${p.engineMsDelta ?? 'null'} | ${p.totalMsDelta ?? 'null'} |`).join('\n');
  await writeFile(path.join(output, 'report.md'), `# Piloto workflow v2\n\n${summary.diagnosis}\n\nModelo ${model}; variante ${variant}. [Protocolo, hashes y bases](prepare.json), [pruebas offline](offline-tests.json), [datos completos](summary.json).\n\n[Diagnóstico anterior v1](../workflow-benchmark-v1/summary.json): valid=false, doce fallos antes de inferencia; conservado sin repetir. V2 corrige el acceso a auth sin cambiar casos, calidad ni oráculo por resultados.\n\n## Celdas (sin excluir fallos)\n\n| Celda | Motor | Aceptada | Requisitos | Tokens originales total | Motor ms | Total auditado ms | Evidencia |\n|---|---|---|---|---|---|---|---|\n${table}\n\n## Agregados por brazo/caso\n\n| Caso | Brazo | n | Aceptadas | Fallos motor | Media tokens | Media motor ms | Media total ms |\n|---|---|---|---|---|---|---|---|\n${aggregateTable}\n\n## Diferencias pareadas (tratamiento menos referencia)\n\n| Caso | Repetición | Comparación | Δ aceptación | Δ fracción requisitos | Δ tokens | Δ motor ms | Δ total ms |\n|---|---|---|---|---|---|---|---|\n${pairTable}\n\n## Mecanismo funcional\n\nStore/execute conservan contrato, task/run, mensajes y checks; Skills publica solo el paquete pertinente y registra referencias y entrega inicial en skills.json/context.json dentro de state/artifacts. Entrega no demuestra aplicación. OpenCode nativo usa runNative --pure y conserva configuración efectiva. La calidad procede del oráculo común tras apagado, no del estado completed. Las pruebas funcionales de memoria/persistencia y skills son evidencia distinta de este ensayo.\n\n## Efecto observado y límites\n\n${invalid ? 'No se emite conclusión de rendimiento: revisar fallos y configuración de credenciales en cada celda.' : 'Las tablas describen únicamente estas doce observaciones y sus diferencias pareadas. No se calculan significancia ni conclusiones causales generales.'}\n\n${prepared.limitations.map(x => `- ${x}`).join('\n')}\n- Coste reportado 0 bajo OAuth no significa gratis; cargos de factura desconocidos. Contadores ausentes null, sin imputación ni suma sintética de total. Contadores originales input/output/reasoning/cache/total y costes por mensaje en cada receipt y mensajes.\n- Motor ms incluye arranque y cierre del helper (en Phantom también preflight/verificación); total añade auditoría externa y evidencia. El tiempo de preparación figura en prepare y offline-tests, fuera de las celdas.\n- HOME y XDG_DATA_HOME se heredan para el acceso normal de OpenCode a la autenticación instalada de cuenta, compartida conscientemente entre brazos junto con recursos del motor; no se copian ni registran credenciales. OPENCODE_DB es local por celda (runNative establece el suyo), sin historial/base global; XDG_STATE_HOME y XDG_CACHE_HOME son locales, y los helpers aíslan XDG_CONFIG_HOME, configuración y skills de proyecto/externas. No hay aislamiento absoluto de datos globales. Prompts difieren por runtime; políticas e información funcional comunes.\n`);
  console.log(`${summary.diagnosis} Informe: ${path.join(output, 'report.md')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const command = process.argv[2];
    if (command === 'prepare') await prepare();
    else if (command === 'batch') await batch(process.argv[3]);
    else if (command === 'report') await report();
    else throw new Error('Uso: node scripts/benchmark-memory-cards.mjs prepare | batch N (0..3) | report');
  } catch (error) { console.error(error.stack ?? error.message); process.exitCode = 1; }
}
