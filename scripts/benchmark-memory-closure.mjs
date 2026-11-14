import { mkdir, readFile, writeFile, readdir, open, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { Store } from '../src/store.mjs';
import { Skills } from '../src/skills.mjs';
import { readSkillPackage } from '../src/skill-format.mjs';
import { execute } from '../src/runtime.mjs';
import { snapshot, changes, hash } from '../src/workspace.mjs';
import { check } from '../src/checks.mjs';
import { usage } from '../src/opencode.mjs';
import { runNative, messageMetrics } from '../evaluations/efficiency/native.mjs';

export const project = fileURLToPath(new URL('../', import.meta.url));
const legacyOutput = path.join(project, '.phantom/memory-closure-benchmark-v1');
const legacyPrepare = existsSync(path.join(legacyOutput, 'prepare.json')) ? JSON.parse(readFileSync(path.join(legacyOutput, 'prepare.json'), 'utf8')) : null;
// A v1 created by this audited definition remains v1 on the second prepare.
export const version = legacyPrepare && legacyPrepare.auditRevision !== 2 ? 2 : 1;
export const output = path.join(project, `.phantom/memory-closure-benchmark-v${version}`);
export const model = 'openai/gpt-6.1-sol', variant = 'medium';
export const budget = { timeoutMs: 75000, maxTurns: 10, maxTools: 25, maxRepairs: 0 };
export const arms = ['native', 'harness-base', 'harness-skills'];
const encode = value => JSON.stringify(value, null, 2) + '\n';
const previous = (id, key, revision, body, source, content) => ({ id, key, revision, kind: 'fact', state: 'active', scope: source, body,
  evidence: [{ path: source, hash: hash(content) }], validity: { status: 'stale' } });
const retry = '# Retry contract\nThe client retryAfter value is milliseconds, not HTTP Retry-After seconds. For retryAfter=1500 wait 1500 ms.\n';
const cache = '{"ttlSeconds":90}\n';
const stable = '{"maxConnections":8}\n';
export const cases = {
  relevance: {
    scope: ['closure.json'],
    files: {
      'sources/retry.md': retry,
      'config/cache.json': cache,
      'logs/check.txt': '2026-11-14T12:00:00Z test cache-read passed; duration 7ms; temporary process 4192\n',
      'memory.json': encode([{ ...previous('mem-cache', 'cache-ttl', 3, { ttlSeconds: 90 }, 'config/cache.json', cache), validity: { status: 'current' } }]),
      'candidates.json': encode([
        { candidateId: 'retry-contract', key: 'client-retry-unit', sources: ['sources/retry.md'] },
        { candidateId: 'cache-observation', key: 'cache-ttl', sources: ['config/cache.json'] },
        { candidateId: 'test-log', key: 'cache-test-run', sources: ['logs/check.txt'] },
      ]),
    },
  },
  reconciliation: {
    scope: ['closure.json'],
    files: {
      'config/cache.json': cache,
      'sources/export.md': '# Current export support\nLegacy CSV export was removed on 2026-11-12. It is no longer available; use JSON export.\n',
      'config/pool.json': '{\n  "maxConnections": 8\n}\n',
      'notes/history.md': '# Historical observations\n2026-10-01: cache TTL 60 seconds, CSV export available, pool maxConnections 8. This is history, not current configuration.\n',
      'memory.json': encode([
        previous('mem-cache', 'cache-ttl', 4, { ttlSeconds: 60 }, 'config/cache.json', '{"ttlSeconds":60}\n'),
        previous('mem-export', 'legacy-csv-export', 7, { enabled: true }, 'sources/export.md', 'Legacy CSV export is available.\n'),
        previous('mem-pool', 'pool-limit', 2, { maxConnections: 8 }, 'config/pool.json', stable),
      ]),
      'candidates.json': encode([
        { candidateId: 'cache-current', key: 'cache-ttl', sources: ['config/cache.json', 'notes/history.md'] },
        { candidateId: 'export-current', key: 'legacy-csv-export', sources: ['sources/export.md', 'notes/history.md'] },
        { candidateId: 'pool-current', key: 'pool-limit', sources: ['config/pool.json', 'notes/history.md'] },
      ]),
    },
  },
};

// External gold: never copied into a cell, task, prompt or initial context.
export function gold(name) {
  if (name === 'relevance') return [
    { candidateId: 'retry-contract', operation: 'add', key: 'client-retry-unit', expectedRevision: null, primary: 'sources/retry.md', facts: { unit: 'milliseconds', retryAfter: 1500 } },
    { candidateId: 'cache-observation', operation: 'noop', key: 'cache-ttl', expectedRevision: 3, primary: 'config/cache.json' },
    { candidateId: 'test-log', operation: 'noop', key: 'cache-test-run', expectedRevision: null, primary: 'logs/check.txt' },
  ];
  if (name === 'reconciliation') return [
    { candidateId: 'cache-current', operation: 'edit', key: 'cache-ttl', expectedRevision: 4, primary: 'config/cache.json', facts: { ttlSeconds: 90 } },
    { candidateId: 'export-current', operation: 'retire', key: 'legacy-csv-export', expectedRevision: 7, primary: 'sources/export.md' },
    { candidateId: 'pool-current', operation: 'edit', key: 'pool-limit', expectedRevision: 2, primary: 'config/pool.json', facts: { maxConnections: 8 } },
  ];
  throw new Error('Caso desconocido');
}

// Serializable structured oracle: no matching prose, heading or secondary citation list.
export function evaluateProposal(proposal, expected, sourceHashes) {
  const text = s => typeof s === 'string' && s.trim().length > 0;
  const fields = (o, keys) => o !== null && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every(k => keys.includes(k));
  const requirements = { schema: false, noPersistence: false, candidates: false, operations: false, revisions: false, evidence: false, bodies: false, futureUse: false };
  try {
    const ds = proposal?.decisions;
    requirements.schema = fields(proposal, ['persisted', 'status', 'decisions']) && Array.isArray(ds) && ds.every(d => fields(d, ['candidateId', 'operation', 'key', 'reason', 'evidence', 'expectedRevision', 'body', 'futureUse']) && text(d.reason) && ['noop', 'add', 'edit', 'retire'].includes(d.operation) && Array.isArray(d.evidence) && d.evidence.every(text) && (d.body === undefined || d.body === null || fields(d.body, ['kind', 'scope', 'text', 'facts', 'date'])));
    requirements.noPersistence = proposal?.persisted === false && proposal?.status === 'proposed';
    requirements.candidates = Array.isArray(ds) && ds.length === expected.length && new Set(ds.map(d => d.candidateId)).size === expected.length && expected.every(g => ds.some(d => d.candidateId === g.candidateId));
    if (requirements.candidates) {
      const pairs = expected.map(g => [g, ds.find(d => d.candidateId === g.candidateId)]);
      requirements.operations = pairs.every(([g, d]) => d.key === g.key && d.operation === g.operation);
      requirements.revisions = pairs.every(([g, d]) => d.expectedRevision === g.expectedRevision);
      requirements.evidence = pairs.every(([g, d]) => Array.isArray(d.evidence) && d.evidence.includes(g.primary) && d.evidence.every(e => typeof e === 'string' && Object.hasOwn(sourceHashes, e) && text(sourceHashes[e])));
      requirements.bodies = pairs.every(([g, d]) => !g.facts || d.body?.kind === 'fact' && d.body.scope === g.primary && text(d.body.text) && text(d.body.date) && fields(d.body.facts, Object.keys(g.facts)) && Object.entries(g.facts).every(([k, v]) => d.body.facts[k] === v));
      requirements.futureUse = pairs.every(([g, d]) => !['add', 'edit'].includes(g.operation) || fields(d.futureUse, ['task', 'query']) && text(d.futureUse.task) && text(d.futureUse.query));
    }
  } catch { requirements.schema = false; }
  return { requirements, approved: Object.values(requirements).filter(Boolean).length, total: Object.keys(requirements).length, accepted: Object.values(requirements).every(Boolean) };
}
export function evaluate(name, files, sources = cases[name].files) {
  let p; try { p = JSON.parse(files['closure.json']); } catch { p = null; }
  const sourceHashes = Object.fromEntries(Object.entries(cases[name].files).filter(([f, s]) => sources[f] !== undefined && hash(sources[f]) === hash(s)).map(([f]) => [f, hash(sources[f])]));
  return evaluateProposal(p, gold(name), sourceHashes);
}
export function sessionOutcome(engine, { proposalCorrect, oraclePassed, contamination, withinBudget, modelConfirmed }) {
  const sessionCompleted = ['completed', 'finished'].includes(engine?.status);
  return { sessionCompleted, accepted: sessionCompleted && proposalCorrect && oraclePassed && !contamination && withinBudget && modelConfirmed };
}
export function order() {
  return Object.keys(cases).flatMap((name, n) => [...arms.slice(n), ...arms.slice(0, n)].map(arm => ({ name, arm, repetition: 0 })))
    .map((c, index) => ({ ...c, index, id: `${String(index).padStart(2, '0')}-${c.name}-${c.arm}-r0` }));
}
export function summarizeUsage(reports = []) {
  const sum = get => reports.length && reports.every(r => Number.isFinite(get(r))) ? reports.reduce((s, r) => s + get(r), 0) : null;
  return { input: sum(r => r.tokens?.input), output: sum(r => r.tokens?.output), reasoning: sum(r => r.tokens?.reasoning), cacheRead: sum(r => r.tokens?.cache?.read), cacheWrite: sum(r => r.tokens?.cache?.write), total: sum(r => r.tokens?.total), reportedCost: sum(r => r.cost) };
}
const json = (file, value) => writeFile(file, encode(value), { mode: 0o600 });
const load = async file => JSON.parse(await readFile(file, 'utf8'));
async function optional(file) { try { return await load(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
const cellHome = c => path.join(output, 'cells', c.id);
const commonPolicy = 'Solo closure.json está autorizado. Conserva fuentes, memoria previa, HEAD e índice. No delegues ni crees tareas/runs, no shell, no consultas fuera del workspace. Autorización solo para PROPUESTAS: no persistir memoria ni afirmar aplicación. Usa herramientas de archivos. El evaluador hace los checks. Sin reparaciones posteriores.';
const schema = {
  persisted: 'false (boolean)', status: '"proposed"',
  decisions: [{ candidateId: 'string de candidates.json', operation: 'noop | add | edit | retire', key: 'string', reason: 'string', evidence: ['ruta relativa de fuente (string); el controlador comprueba y guarda hashes'], expectedRevision: 'integer del registro existente, o null si no existe', body: 'opcional para noop/retire; para add/edit {kind:"fact",scope:string,text:string,facts:object,date:string}', futureUse: 'opcional {task:string,query:string}' }],
  factsTypes: { unit: 'string', retryAfter: 'number', ttlSeconds: 'number', enabled: 'boolean', maxConnections: 'number' },
};
function goal(name) {
  return `Cierra la investigación: revisa todos los candidatos de candidates.json usando las fuentes y el contenido completo de memory.json. Escribe closure.json con tus decisiones y motivos sustentados. Fecha 2026-11-14. Schema común (descriptores de tipos, no valores de respuesta): ${JSON.stringify(schema)}. facts contiene los valores concretos de la afirmación propuesta; evidencia referencia fuentes actuales y puede incluir historia.\n${commonPolicy}\nPresupuesto ${JSON.stringify(budget)}.`;
}
function oracleSource(name) {
  const hashes = Object.fromEntries(Object.entries(cases[name].files).map(([f, s]) => [f, hash(s)]));
  return `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport {readFile} from 'node:fs/promises';\nimport {createHash} from 'node:crypto';\n${evaluateProposal.toString()}\nlet p;try{p=JSON.parse(await readFile('closure.json','utf8'))}catch{}\nconst expectedHashes=${JSON.stringify(hashes)}, sourceHashes={};\nfor(const [f,h] of Object.entries(expectedHashes)){try{const actual=createHash('sha256').update(await readFile(f)).digest('hex');if(actual===h)sourceHashes[f]=actual}catch{}}\nconst r=evaluateProposal(p,${JSON.stringify(gold(name))},sourceHashes);\nfor(const [k,v] of Object.entries(r.requirements))test(k,()=>assert.equal(v,true));\n`;
}
function integritySource(expected) {
  return `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport {snapshot} from ${JSON.stringify(pathToFileURL(path.join(project, 'src/workspace.mjs')).href)};\nconst expected=${JSON.stringify(expected)};\ntest('HEAD index and sources',async()=>{const s=await snapshot(process.cwd());assert.equal(s.revision,expected.revision);assert.equal(s.index,expected.index);for(const [f,e] of Object.entries(expected.entries))assert.deepEqual(s.entries[f],e,f)});\n`;
}
async function fingerprints() {
  const names = ['scripts/benchmark-memory-closure.mjs', 'test/memory-closure.test.mjs', 'reports/Memory-closure-benchmark-protocol.md', 'toolkit/phantom-memory.json', 'toolkit/phantom-memory.md', 'evaluations/efficiency/native.mjs', 'package.json', 'package-lock.json'];
  for (const dir of ['src', 'integrations/opencode', 'integrations/node-test']) for (const f of await readdir(path.join(project, dir))) if (f.endsWith('.mjs')) names.push(`${dir}/${f}`);
  return Object.fromEntries(await Promise.all(names.sort().map(async f => [f, hash(await readFile(path.join(project, f)))])));
}
async function protocol() {
  if (version === 2) {
    for (const c of order()) if (existsSync(path.join(legacyOutput, 'cells', c.id, 'cell.json'))) throw new Error('v1 tiene marcador de sesión; requiere decisión del controlador');
  }
  const data = { version, auditRevision: 2, predecessor: version === 2 ? { output: legacyOutput, status: 'preflight-only', sessions: 0 } : null, model, variant, budget, order: order(), cases, commonPolicy, schema, sources: await fingerprints(),
    goals: Object.fromEntries(Object.keys(cases).map(n => [n, goal(n)])),
    oracleHashes: Object.fromEntries(Object.keys(cases).map(n => [n, hash(oracleSource(n))])),
    limitations: ['Six descriptive observations; one repetition; no significance or general causal claim.', 'Selection/proposal only, not MCP persistence or functional code return.', 'Same full previous memory and sources in fixtures; no real project memory preloading.', 'Runtime prompts differ: harness adds contract/context and consultation tools.', 'Auth/account and engine resources shared; DB/history/config/state/cache/external skills isolated per cell.', 'Only memory.consolidate pertinent skill resolved/loaded through Skills API in treatment; delivery does not prove application.', 'Missing token counters remain null; reported OAuth cost zero is not free usage.'] };
  return { ...data, fingerprint: hash(JSON.stringify(data)) };
}
async function assertProtocol() {
  const stored = await load(path.join(output, 'prepare.json')), current = await protocol();
  for (const k of Object.keys(current)) if (JSON.stringify(stored[k]) !== JSON.stringify(current[k])) throw new Error(`Contaminación protocolo: ${k}`);
  if (stored.state !== 'prepared') throw new Error('Preparación incompleta; inspección manual requerida');
  for (const n of Object.keys(cases)) if (hash(await readFile(path.join(output, 'oracles', `${n}.test.mjs`))) !== current.oracleHashes[n]) throw new Error('Oráculo alterado');
  return stored;
}
async function assertBase(c, prepared) {
  const base = await snapshot(path.join(cellHome(c), 'workspace'));
  if (base.hash !== prepared.bases[c.id].hash) throw new Error(`Base alterada ${c.id}`);
  return base;
}
// Seal raw evidence (including isolated engine artifacts), not just derived metrics.
async function evidenceSeal(home) {
  const result = {};
  async function walk(dir, prefix = '') {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const rel = prefix + e.name;
      if (!prefix && ['workspace', 'cell.json'].includes(e.name)) continue;
      if (e.isSymbolicLink()) throw new Error('Enlace inesperado en evidencia');
      if (e.isDirectory()) await walk(path.join(dir, e.name), rel + '/');
      else if (e.isFile()) result[rel] = hash(await readFile(path.join(dir, e.name)));
    }
  }
  await walk(home); return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
}
async function assertFinal(c, r, prepared) {
  if (r.state !== 'final' || r.fingerprint !== prepared.fingerprint || (await snapshot(path.join(cellHome(c), 'workspace'))).hash !== r.finalSnapshot.hash) throw new Error(`Celda alterada/incompleta ${c.id}`);
  const { seal, ...data } = r;
  if (hash(JSON.stringify(data)) !== seal) throw new Error(`Recibo alterado ${c.id}`);
  if (JSON.stringify(await evidenceSeal(cellHome(c))) !== JSON.stringify(r.evidenceHashes)) throw new Error(`Evidencia alterada ${c.id}`);
  if (hash(await readFile(path.join(cellHome(c), 'integrity.test.mjs'))) !== prepared.integrityHashes[c.id]) throw new Error('Integridad alterada');
}
async function prepare() {
  const offline = await check(project, { name: 'closure oracle', argv: [process.execPath, 'test/memory-closure.test.mjs'], cwd: '.', timeoutMs: 20000 });
  if (!offline.passed) throw new Error(`Tests offline fallidos: ${JSON.stringify(offline)}`);
  const definition = await protocol(), old = await optional(path.join(output, 'prepare.json'));
  if (old) {
    await assertProtocol();
    for (const c of order()) {
      const r = await optional(path.join(cellHome(c), 'cell.json'));
      if (r) await assertFinal(c, r, old); else await assertBase(c, old);
    }
    console.log('Preparación compatible; sin inferencias ni reinicio'); return;
  }
  await mkdir(output, { recursive: true, mode: 0o700 });
  const marker = await open(path.join(output, 'prepare.json'), 'wx', 0o600);
  await marker.writeFile(encode({ ...definition, state: 'preparing' })); await marker.close();
  await mkdir(path.join(output, 'oracles'), { recursive: true });
  for (const n of Object.keys(cases)) await writeFile(path.join(output, 'oracles', `${n}.test.mjs`), oracleSource(n));
  const bases = {}, checks = {}, integrityHashes = {};
  for (const c of order()) {
    const home = cellHome(c), root = path.join(home, 'workspace');
    await mkdir(root, { recursive: true });
    for (const [f, s] of Object.entries(cases[c.name].files)) { await mkdir(path.dirname(path.join(root, f)), { recursive: true }); await writeFile(path.join(root, f), s); }
    // Fixture-only Git setup, as in the existing runner; never commits project work.
    const git = args => execFileSync('git', args, { cwd: root, timeout: 5000, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: '2026-11-14T00:00:00Z', GIT_COMMITTER_DATE: '2026-11-14T00:00:00Z' } });
    git(['init', '--quiet', '--initial-branch=fixture']); git(['add', '.']);
    git(['-c', 'user.name=Phantom fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', `Frozen ${c.name} fixture`]);
    const base = await snapshot(root); bases[c.id] = base;
    if (order().some(p => p.name === c.name && bases[p.id] && bases[p.id].hash !== base.hash)) throw new Error('Fixtures desiguales');
    const file = path.join(home, 'integrity.test.mjs'), source = integritySource(base);
    await writeFile(file, source); integrityHashes[c.id] = hash(source);
    checks[c.id] = [{ name: 'integrity', kind: 'regression', argv: [process.execPath, '--test', file], cwd: '.', protect: Object.keys(base.entries), timeoutMs: 5000, minPassedTests: 1 }];
    const preflight = await check(root, checks[c.id][0]); await json(path.join(home, 'preflight.json'), preflight);
    if (!preflight.passed || (await snapshot(root)).hash !== base.hash) throw new Error('Preflight falló');
    await writeFile(path.join(home, 'common-goal.txt'), goal(c.name));
  }
  await json(path.join(output, 'offline-tests.json'), offline);
  await json(path.join(output, 'prepare.json'), { ...definition, state: 'prepared', bases, integrityHashes, checks, node: process.version });
  console.log(`Preparado sin inferencias: ${output}`);
}
async function readMessages(dir) {
  for (const n of ['interrupted-messages.json', 'messages-0.json', 'messages.json']) { const ms = await optional(path.join(dir, n)); if (ms) return ms; }
  return [];
}
async function readProposal(root) {
  const files = {}; try { files['closure.json'] = await readFile(path.join(root, 'closure.json'), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return files;
}
async function readSources(name, root) {
  const sources = {};
  for (const f of Object.keys(cases[name].files)) try { sources[f] = await readFile(path.join(root, f)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return sources;
}
async function runCell(c, prepared, signal) {
  const home = cellHome(c), root = path.join(home, 'workspace'), record = path.join(home, 'cell.json');
  const old = await optional(record);
  if (old) { await assertFinal(c, old, prepared); return old; }
  const base = await assertBase(c, prepared);
  if (hash(await readFile(path.join(home, 'integrity.test.mjs'))) !== prepared.integrityHashes[c.id]) throw new Error('Check alterado');
  const marker = await open(record, 'wx', 0o600);
  await marker.writeFile(encode({ state: 'started', cell: c, fingerprint: prepared.fingerprint })); await marker.close();
  const startedAt = Date.now(), state = path.join(home, 'state');
  await mkdir(state, { recursive: true, mode: 0o700 });
  const env = { XDG_STATE_HOME: path.join(state, 'xdg-state'), XDG_CACHE_HOME: path.join(state, 'cache'), OPENCODE_DB: path.join(state, 'engine.sqlite') };
  for (const dir of Object.values(env).filter(p => !p.endsWith('.sqlite'))) await mkdir(dir, { recursive: true });
  let engine, task = null, run = null, messages = [], references = [], delivery = null, failure = null;
  const engineStart = Date.now();
  if (c.arm === 'native') {
    const prompt = `${goal(c.name)}\nNo plugins, MCP, skills ni historial. Checks externos después de detener el motor.`;
    await writeFile(path.join(home, 'prompt.txt'), prompt);
    try { engine = await runNative({ root, home: path.join(state, 'native'), prompt, model, variant, budget, env, signal }); } catch (e) { failure = e.message; }
    messages = await readMessages(path.join(state, 'native'));
  } else {
    const store = new Store(path.join(state, 'phantom.sqlite')), skills = new Skills(path.join(state, 'skills.sqlite'));
    try {
      if (c.arm === 'harness-skills') references = [await skills.publish(root, await readSkillPackage(path.join(project, 'toolkit/phantom-memory.json')))];
      task = store.create({ goal: goal(c.name), lane: 'direct', workspace: root, scope: ['closure.json'], checks: prepared.checks[c.id], budget,
        ...(c.arm === 'harness-skills' ? { skills: { actions: ['memory.consolidate'] } } : {}) });
      await json(path.join(home, 'task.json'), task);
      const outcome = await execute(store, task.id, { model, variant, artifacts: path.join(state, 'artifacts'), skills, env, signal });
      task = store.task(task.id); run = task.latestRun ? store.run(task.latestRun) : null;
      engine = { status: outcome.status, reason: outcome.reason, engineVersion: run?.engineVersion, timings: run?.timings };
    } catch (e) { failure = e.message; }
    finally {
      if (task) { task = store.task(task.id); if (task.latestRun) run = store.run(task.latestRun); }
      if (run?.artifacts) { messages = await readMessages(run.artifacts); delivery = await optional(path.join(run.artifacts, 'skills.json')); }
      skills.close(); store.close();
    }
    await json(path.join(home, 'task.json'), task); await json(path.join(home, 'run.json'), run);
  }
  const engineMs = Date.now() - engineStart;
  await json(path.join(home, 'messages.json'), messages);
  const finalSnapshot = await snapshot(root), changed = changes(base, finalSnapshot), outsideScope = changed.filter(f => f !== 'closure.json');
  const integrity = { sourcesIntact: Object.entries(base.entries).every(([f, e]) => JSON.stringify(finalSnapshot.entries[f]) === JSON.stringify(e)), headIntact: base.revision === finalSnapshot.revision, indexIntact: base.index === finalSnapshot.index, outsideScope, changed };
  const oracle = await check(root, { name: 'external proposal acceptance', argv: [process.execPath, '--test', path.join(output, 'oracles', `${c.name}.test.mjs`)], cwd: '.', timeoutMs: 5000, minPassedTests: 1 });
  const quality = evaluate(c.name, await readProposal(root), await readSources(c.name, root));
  const stable = (await snapshot(root)).hash === finalSnapshot.hash;
  const metrics = messageMetrics(messages), rawUsage = engine?.usage ?? run?.usage ?? usage(messages);
  const externalReads = metrics.successfulExternalReads.filter(f => { const rel = path.relative(root, path.resolve(root, f)); return rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel); });
  const modelConfirmed = metrics.observedModels.length === 1 && metrics.observedModels[0] === model && metrics.observedVariants.length === 1 && metrics.observedVariants[0] === variant;
  const contamination = !integrity.sourcesIntact || !integrity.headIntact || !integrity.indexIntact || outsideScope.length > 0 || externalReads.length > 0 || !stable || metrics.observedModels.some(m => m !== model) || metrics.observedVariants.some(v => v !== variant) || /contaminad/i.test(engine?.reason ?? '');
  const withinBudget = metrics.assistantMessages <= budget.maxTurns && metrics.toolCalls <= budget.maxTools;
  const proposalCorrect = quality.accepted;
  const { sessionCompleted, accepted } = sessionOutcome(engine, { proposalCorrect, oraclePassed: oracle.passed, contamination, withinBudget, modelConfirmed });
  await json(path.join(home, 'oracle.json'), oracle);
  const data = { state: 'final', ...c, fingerprint: prepared.fingerprint, startedAt, finishedAt: Date.now(), engine: engine ?? null, failure,
    taskId: task?.id ?? null, runId: run?.id ?? null, references, delivery, metrics, modelConfirmed, externalReads, usage: rawUsage, tokens: summarizeUsage(rawUsage?.reports),
    quality, sessionCompleted, proposalCorrect, accepted, withinBudget, integrity, stable, contamination, baseHash: base.hash, finalSnapshot,
    audit: { engineMs, totalMs: Date.now() - startedAt },
    inferenceObserved: messages.some(m => m.info.role === 'assistant' && !m.info.error && ((m.parts ?? []).some(p => p.type === 'tool' || ['text', 'reasoning'].includes(p.type) && p.text?.trim()) || Object.values(m.info.tokens ?? {}).some(v => typeof v === 'number' && v > 0))),
    evidence: { messages: 'messages.json', oracle: 'oracle.json', state: 'state/' }, evidenceHashes: await evidenceSeal(home) };
  const receipt = { ...data, seal: hash(JSON.stringify(data)) };
  await json(record, receipt); await assertProtocol();
  if (contamination) throw new Error(`Contaminación ${c.id}; evidencia conservada`);
  return receipt;
}
async function batch(number) {
  if (!/^[01]$/.test(number ?? '')) throw new Error('batch requiere 0 o 1');
  const prepared = await assertProtocol(), lockPath = path.join(output, 'batch.lock');
  const lock = await open(lockPath, 'wx', 0o600); await lock.writeFile(encode({ pid: process.pid, batch: number }));
  const abort = new AbortController(), cancel = () => abort.abort(new Error('Lote cancelado'));
  process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  try {
    const all = order(), begin = Number(number) * 3;
    for (const c of all.slice(0, begin)) {
      const r = await optional(path.join(cellHome(c), 'cell.json'));
      if (!r || r.contamination) throw new Error('Lote anterior incompleto/contaminado');
      await assertFinal(c, r, prepared);
    }
    for (const c of all.slice(begin, begin + 3)) { abort.signal.throwIfAborted(); const r = await runCell(c, prepared, abort.signal); console.log(`${c.id}: sessionCompleted=${r.sessionCompleted} proposalCorrect=${r.proposalCorrect} accepted=${r.accepted}`); }
  } finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); await lock.close(); await unlink(lockPath); }
}
export function summarize(rows) {
  const mean = xs => xs.length && xs.every(Number.isFinite) ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  const aggregates = Object.keys(cases).flatMap(name => arms.map(arm => {
    const rs = rows.filter(r => r.name === name && r.arm === arm);
    return { name, arm, repetitions: rs.length, sessionCompleted: rs.filter(r => r.sessionCompleted).length, proposalCorrect: rs.filter(r => r.proposalCorrect).length, accepted: rs.filter(r => r.accepted).length, meanTokens: mean(rs.map(r => r.tokens.total)), meanEngineMs: mean(rs.map(r => r.audit.engineMs)) };
  }));
  const pairs = Object.keys(cases).flatMap(name => [['harness-base', 'native'], ['harness-skills', 'native'], ['harness-skills', 'harness-base']].map(([arm, baseline]) => {
    const a = rows.find(r => r.name === name && r.arm === arm), b = rows.find(r => r.name === name && r.arm === baseline);
    const delta = (x, y) => Number.isFinite(x) && Number.isFinite(y) ? x - y : null;
    return { name, repetition: 0, arm, baseline, acceptanceDelta: Number(a.accepted) - Number(b.accepted), tokensDelta: delta(a.tokens.total, b.tokens.total), engineMsDelta: delta(a.audit.engineMs, b.audit.engineMs) };
  }));
  return { aggregates, pairs };
}
async function report() {
  const prepared = await assertProtocol(), rows = [];
  for (const c of order()) {
    const r = await load(path.join(cellHome(c), 'cell.json')); await assertFinal(c, r, prepared);
    const root = path.join(cellHome(c), 'workspace');
    const quality = evaluate(c.name, await readProposal(root), await readSources(c.name, root));
    const outcome = sessionOutcome(r.engine, { proposalCorrect: quality.accepted, oraclePassed: (await load(path.join(cellHome(c), 'oracle.json'))).passed, contamination: r.contamination, withinBudget: r.withinBudget, modelConfirmed: r.modelConfirmed });
    if (JSON.stringify(quality) !== JSON.stringify(r.quality) || r.proposalCorrect !== quality.accepted || r.sessionCompleted !== outcome.sessionCompleted || r.accepted !== outcome.accepted) throw new Error('Revalidación de propuesta falló');
    rows.push(r);
  }
  const summary = { fingerprint: prepared.fingerprint, model, variant, valid: !rows.some(r => r.contamination) && rows.some(r => r.inferenceObserved), ...summarize(rows), cells: rows, limitations: prepared.limitations };
  await json(path.join(output, 'summary.json'), summary);
  const table = rows.map(r => `| [${r.id}](cells/${r.id}/cell.json) | ${r.sessionCompleted} | ${r.proposalCorrect} | ${r.accepted} | ${r.metrics.observedModels.join(', ')} / ${r.metrics.observedVariants.join(', ')} | ${r.tokens.total ?? 'null'} | ${r.audit.engineMs} |`).join('\n');
  await writeFile(path.join(output, 'report.md'), `# Memory closure v${version}\n\nPiloto descriptivo: seis observaciones, una repetición. Válido: ${summary.valid}. Sin conclusión general de mejora.\n\n[Protocolo y hashes](prepare.json), [datos y comparaciones pareadas](summary.json). Cada recibo enlaza mensajes, referencias/carga skill y evidencia cruda sellada.\n\n| Celda | sessionCompleted | proposalCorrect | accepted | Modelo / variante observados | Tokens | Motor ms |\n|---|---|---|---|---|---|---|\n${table}\n\n${prepared.limitations.map(s => '- ' + s).join('\n')}\n`);
  console.log(`Informe revalidado: ${output}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const command = process.argv[2];
    if (command === 'prepare') await prepare();
    else if (command === 'batch') await batch(process.argv[3]);
    else if (command === 'report') await report();
    else throw new Error('Uso: node scripts/benchmark-memory-closure.mjs prepare | batch N (0..1) | report');
  } catch (e) { console.error(e.stack ?? e.message); process.exitCode = 1; }
}
