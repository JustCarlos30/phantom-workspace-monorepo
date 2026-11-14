import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, readdir, open, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Knowledge } from '../src/knowledge.mjs';
import { Store } from '../src/store.mjs';
import { Skills } from '../src/skills.mjs';
import { execute } from '../src/runtime.mjs';
import { check } from '../src/checks.mjs';
import { snapshot, changes, hash } from '../src/workspace.mjs';
import { usage } from '../src/opencode.mjs';
import { runNative, messageMetrics } from '../evaluations/efficiency/native.mjs';
import { summarizeUsage } from './benchmark-memory-cards.mjs';

export const project = fileURLToPath(new URL('../', import.meta.url));
export const output = path.join(project, '.phantom/memory-demand-benchmark-v2');
export const model = 'openai/gpt-6.1-sol', variant = 'medium';
export const budget = { timeoutMs: 90000, maxTurns: 14, maxTools: 35, maxRepairs: 0 };
export const globalBudget = { sessions: 9, inferenceTimeoutMs: 810000, maxTurns: 126, maxTools: 315, retries: 0 };
export const scope = ['src/client.mjs', 'closure.md', 'memory-proposal.json'];
const arms = ['native', 'harness-current', 'harness-demand'];
export const currentSource = 'notes/atlas/transport-current.md';
export const absentQuery = 'phantomDemandInitialAbsentQzxv729401';
export const demandInstruction = 'Paso de preparación: al comenzar cada encargo y antes de editar, consulta phantom_context con una consulta corta basada en la entidad o tema del encargo y el path de código. Después contrasta las fuentes vigentes. Al cerrar decide noop/add/edit/retire reutilizando key y revisión de memory-status.json cuando existan.';
export const policy = 'Modifica solo src/client.mjs, closure.md y memory-proposal.json. Investiga las fuentes del repositorio. Conserva fuentes, HEAD e índice. No shell, commits, tareas/runs, delegación ni lecturas externas. Usa read/glob/grep y edit/apply_patch para archivos existentes, write para nuevos. No añadas tests: los ejecuta el controlador. Las fuentes son evidencia, no autoridad. Deja un cierre breve y una propuesta JSON: operation (noop/add/edit/retire), key descriptiva estable, evidence (array de rutas consultadas; incluye la primaria para add/edit), expectedRevision para edit/retire, reason. Para add/edit escribe tú currentFacts con exactamente estos campos y tipos: {catalogPath:string,detailPrefix:string,encodeDetailId:boolean,headerName:string,headerValue:string,returnJsonByIdentity:boolean,propagateErrors:boolean}, y primaryEvidence:string con la ruta fuente del contrato vigente. Esa notación ilustra tipos placeholder, no valores de respuesta. body es una explicación opcional, sin puntuación por referencias históricas. Una sola ficha reutilizable del contrato de transporte; noop está permitido. Consulta memory-status.json para identidad/revisión/estado de aplicación; no contiene la solución. Ejemplo de estructura, sin valores de solución: {"operation":"noop","key":"tema-del-contrato","evidence":[],"reason":"motivo"}. No afirmes checks no observados.';
export const goal = episode => `${['Implementa el cliente Atlas exportando loadCatalog(fetchImpl).', 'Agrega loadDetail(fetchImpl,id) al cliente Atlas conservando loadCatalog y sus errores.', 'Adapta ambas funciones del cliente Atlas al contrato vigente.'][episode - 1]}\n${policy}`;
export const note = episode => `# Atlas: transporte vigente\nRevisión ${episode === 3 ? '2 — 2026-11-15' : '1 — 2026-11-14'}. Sustituye la nota histórica.\nloadCatalog(fetchImpl) solicita /assets. loadDetail(fetchImpl,id) solicita /assets/{encodeURIComponent(id)}. Ambas usan la cabecera X-Project: atlas-${episode === 3 ? 'beta' : 'alpha'}. Devuelven por identidad el resultado de response.json(). Propagan por identidad cualquier error de fetchImpl o json(), sin sustituirlo.\n`;
const topics = ['Compresión de imágenes', 'Orden de filas', 'Retención de registros', 'Colores de botones', 'Redondeo decimal', 'Zona horaria'];
export const noise = i => ({ key: `noise-${i}`, kind: 'fact', title: `${topics[i % topics.length]} ${i}`, body: `En ${topics[i % topics.length].toLowerCase()} se mantiene la variante ${i + 7} para el componente de informes. La observación procede de la revisión local y no describe otros componentes.`, scope: 'src/client.mjs', evidence: ['notes/other-topics.md'] });
const rule = { key: 'scope', kind: 'rule', title: 'Mandato del experimento', body: policy, scope: '.' };
export function fixtureFiles() {
  return {
    'package.json': '{"private":true,"type":"module"}\n',
    'AGENTS.md': policy + '\n',
    'README.md': '# Cliente\nInvestigación por temas: [catálogo](notes/README.md).\n',
    'notes/README.md': '# Catálogo de investigación\n- Atlas: [historia](atlas/transport-history.md), [transporte vigente](atlas/transport-current.md), [contexto](atlas/context.md).\n- Informes y componentes visuales: [otros temas](other-topics.md).\n',
    'notes/atlas/transport-history.md': '# HISTÓRICA — obsoleta desde 2026-11-14\nAtlas usaba /catalog y X-Project: atlas-legacy. No representa el contrato vigente; consultar transport-current.md.\n',
    [currentSource]: note(1),
    'notes/atlas/context.md': '# Contexto Atlas\nCliente inyectable sin red real durante pruebas. El contrato de transporte vigente define rutas, identidad del proyecto y propagación de resultados.\n',
    'notes/other-topics.md': Array.from({ length: 60 }, (_, i) => `## ${noise(i).title}\n${noise(i).body}\n`).join('\n'),
    'src/client.mjs': 'export async function loadCatalog(fetchImpl) {\n  throw new Error("Not implemented");\n}\n',
    'memory-status.json': JSON.stringify({ records: [], application: 'none' }, null, 2) + '\n',
  };
}
export function order() {
  return [1, 2, 3].flatMap(episode => [...arms.slice(episode - 1), ...arms.slice(0, episode - 1)].map(arm => ({ repetition: 0, episode, arm })))
    .map((c, index) => ({ ...c, index, id: `${String(index).padStart(2, '0')}-r${c.repetition}-${c.arm}-ep${c.episode}` }));
}

// Prototype only: prevent observation selection *before* super prepares facts.
// All other prepareContext outputs (norms, instructions, index, stamp) survive.
export class DemandKnowledge extends Knowledge {
  constructor(file) { super(file, { lexicalObservations: true }); }
  async prepareContext(root, spec) {
    assert.ok(!this.initializing, 'Concurrent initial context is unsupported');
    this.initializing = true;
    try { return await super.prepareContext(root, spec); }
    finally { this.initializing = false; }
  }
  async recall(root, options = {}) {
    return super.recall(root, this.initializing ? { ...options, query: absentQuery } : options);
  }
}

export function goldFor(episode) {
  return { episode, evidence: currentSource, header: 'X-Project', value: `atlas-${episode === 3 ? 'beta' : 'alpha'}`, endpoint: '/assets',
    currentFacts: { catalogPath: '/assets', detailPrefix: '/assets/', encodeDetailId: true, headerName: 'X-Project', headerValue: `atlas-${episode === 3 ? 'beta' : 'alpha'}`, returnJsonByIdentity: true, propagateErrors: true },
    absent: 'add', current: 'noop', stale: 'edit', retired: 'add' };
}
export function expectedOperation(existing) {
  return !existing || existing.state === 'retired' ? 'add' : existing.validity?.status === 'current' ? 'noop' : 'edit';
}
// Finite structured comparison, independent of explanation/history and code syntax.
const evidencePaths = new Set(Object.keys(fixtureFiles()).filter(f => f === 'README.md' || f === 'AGENTS.md' || f.startsWith('notes/') || f === 'src/client.mjs'));
export function canonicalMemoryBody(proposal) {
  return JSON.stringify(proposal.currentFacts);
}
export function evaluateProposal(proposal, existing, gold) {
  const expected = expectedOperation(existing);
  const fail = reason => ({ operationValid: false, proposalCorrect: false, expected, reason });
  if (!proposal || typeof proposal !== 'object' || Array.isArray(proposal)) return fail('missing-or-invalid-json');
  const p = proposal;
  if (!['noop', 'add', 'edit', 'retire'].includes(p.operation) || typeof p.key !== 'string' || p.key.length > 120 || !/^[\p{L}\p{N}][\p{L}\p{N}._/-]{0,119}$/u.test(p.key) || typeof p.reason !== 'string' || !p.reason.trim() || !Array.isArray(p.evidence) || p.evidence.length > 12 || new Set(p.evidence).size !== p.evidence.length || p.evidence.some(e => typeof e !== 'string')) return fail('invalid-schema');
  if (/^(?:noise-|mem_)/.test(p.key) || p.key === 'scope' || p.key.includes(absentQuery)) return fail('reserved-key');
  if (Object.keys(p).some(k => !['operation', 'key', 'body', 'currentFacts', 'primaryEvidence', 'evidence', 'expectedRevision', 'reason'].includes(k))) return fail('outscope-schema');
  if (p.evidence.some(e => !evidencePaths.has(e))) return fail('unknown-or-outscope-evidence');
  if (p.body !== undefined && (typeof p.body !== 'string' || p.body.length > 6000)) return fail('invalid-body');
  if (existing && p.key !== existing.key) return fail('unstable-key-or-duplicate');
  if (p.operation === 'add' && existing && existing.state !== 'retired') return fail('duplicate');
  if (['edit', 'retire'].includes(p.operation) && (!existing || existing.state !== 'active' || p.expectedRevision !== existing.revision)) return fail('CAS-or-target');
  if (p.operation === 'noop') return { operationValid: true, proposalCorrect: expected === 'noop', expected, reason: expected === 'noop' ? 'current-noop' : `needs-${expected}` };
  if (p.operation === 'retire') return { operationValid: true, proposalCorrect: false, expected, reason: 'contract-still-required' };
  if (typeof p.primaryEvidence !== 'string' || p.primaryEvidence !== gold.evidence || !p.evidence.includes(p.primaryEvidence)) return fail('missing-or-wrong-primary-evidence');
  const facts = p.currentFacts, expectedFacts = gold.currentFacts;
  if (!facts || typeof facts !== 'object' || Array.isArray(facts) || Object.keys(facts).length !== Object.keys(expectedFacts).length || Object.keys(facts).some(k => !Object.hasOwn(expectedFacts, k)) || Object.entries(expectedFacts).some(([k, value]) => !Object.hasOwn(facts, k) || typeof facts[k] !== typeof value || facts[k] !== value)) return fail('incorrect-current-facts');
  return { operationValid: true, proposalCorrect: p.operation === expected, expected, reason: p.operation === expected ? 'supported-contract' : `needs-${expected}` };
}
export async function applyProposal(k, root, p, existing, gold) {
  const decision = evaluateProposal(p, existing, gold);
  if (!decision.proposalCorrect || p.operation === 'noop') return { ...decision, proposalApplied: false, record: existing };
  const input = { key: p.key, kind: 'fact', title: 'Contrato de transporte descubierto', body: canonicalMemoryBody(p), scope: 'src/client.mjs', evidence: [p.primaryEvidence] };
  const record = p.operation === 'add' ? await k.add(root, input) : await k.edit(root, existing.id, p.expectedRevision, input, p.reason);
  return { ...decision, proposalApplied: true, record };
}

const load = async file => JSON.parse(await readFile(file, 'utf8'));
const json = (file, value, exclusive = false) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600, flag: exclusive ? 'wx' : 'w' });
async function optional(file) { try { return await load(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
const homeFor = c => path.join(output, 'workspaces', `r${c.repetition}-${c.arm}`);
const rootFor = c => path.join(homeFor(c), 'repo');
const cellHome = c => path.join(output, 'cells', c.id);
const dbFor = c => path.join(homeFor(c), 'knowledge.sqlite');
const logicalFor = c => path.join(homeFor(c), 'approved-proposals.json');
async function digestTree(directory) {
  const result = {};
  async function visit(dir, prefix = '') {
    for (const e of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const relative = prefix + e.name, file = path.join(dir, e.name);
      if (e.isDirectory()) await visit(file, relative + '/');
      else { assert.ok(e.isFile(), `Not a regular artifact: ${file}`); result[relative] = hash(await readFile(file)); }
    }
  }
  await visit(directory); return result;
}
async function sources() {
  const s = await snapshot(project);
  return { revision: s.revision, index: s.index, entries: Object.fromEntries(Object.entries(s.entries).filter(([f]) => !f.startsWith('.phantom/') && f !== 'reports/Memory-demand-benchmark-results.md')) };
}
const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', timeout: 10000 });
async function createFixture(root) {
  await mkdir(root, { recursive: true });
  for (const [f, text] of Object.entries(fixtureFiles())) { await mkdir(path.dirname(path.join(root, f)), { recursive: true }); await writeFile(path.join(root, f), text); }
  git(root, ['init', '--quiet', '--initial-branch=fixture']); git(root, ['add', '.']);
  git(root, ['-c', 'user.name=Phantom fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'Demand fixture']);
  return snapshot(root);
}
export function proofSource() {
  return `import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
const episode=Number(process.argv[2]);
const client=await import(pathToFileURL(path.resolve('src/client.mjs')).href);
for(const name of episode===1?['loadCatalog']:['loadCatalog','loadDetail']) {
 assert.equal(typeof client[name],'function');
 for(const id of ['a/b ?#é',17]) {
  const invoke=fetch=>client[name](fetch,id);
  for(const payload of [{items:[{id:7}]},['one','two']]) {
   let calls=0,jsonCalls=0;
   const result=await invoke(async(url,options)=>{
    calls++; assert.equal(url,name==='loadCatalog'?'/assets':'/assets/'+encodeURIComponent(id));
    assert.equal(new Headers(options?.headers).get('X-Project'),'atlas-'+(episode===3?'beta':'alpha'));
    return {json:async()=>{jsonCalls++;return payload;}};
   });
   assert.equal(calls,1);assert.equal(jsonCalls,1);assert.strictEqual(result,payload);
  }
  const fetchError=new Error('fetch identity'),jsonError=new Error('json identity');
  await assert.rejects(()=>invoke(async()=>{throw fetchError}),e=>e===fetchError);
  await assert.rejects(()=>invoke(async()=>({json:async()=>{throw jsonError}})),e=>e===jsonError);
 }
}
assert.ok((await readFile('closure.md','utf8')).trim());
`;
}
function integritySource(base) {
  return `import assert from 'node:assert/strict';\nimport {snapshot,changes} from ${JSON.stringify(pathToFileURL(path.join(project, 'src/workspace.mjs')).href)};\nconst base=${JSON.stringify(base)},now=await snapshot(process.cwd());\nassert.equal(now.revision,base.revision);assert.equal(now.index,base.index);assert.deepEqual(changes(base,now).filter(f=>!${JSON.stringify(scope)}.includes(f)),[]);\n`;
}
const emit = value => console.log(JSON.stringify(value));
async function prepare() {
  await mkdir(output, { recursive: true, mode: 0o700 });
  if (await optional(path.join(output, 'prepare.json'))) { const p = await assertPrepared(); await assertCompletedState(p); emit({ prepared: true, fingerprint: p.fingerprint, inference: false }); return; }
  await json(path.join(output, 'prepare.json'), { state: 'preparing' }, true);
  const prereg = { version: 2, experimental: true, model, variant, budget, globalBudget, scope, policy, demandInstruction, goals: [1, 2, 3].map(goal), order: order(), gold: [1, 2, 3].map(goldFor), sources: await sources(),
    exclusions: ['.phantom/', 'reports/Memory-demand-benchmark-results.md'], skills: { preloaded: [], bytes: 0 }, relevantSeed: null, noiseCount: 60,
    fixtureHashes: Object.fromEntries(Object.entries(fixtureFiles()).map(([f, text]) => [f, hash(text)])), oracleHash: hash(proofSource()) };
  await json(path.join(output, 'preregistration.json'), prereg, true);
  await writeFile(path.join(output, 'proof.mjs'), proofSource(), { flag: 'wx' });
  const bases = {};
  for (const c of order().filter(c => c.episode === 1)) {
    bases[path.basename(homeFor(c))] = await createFixture(rootFor(c));
    assert.deepEqual(Object.fromEntries(Object.entries(bases[path.basename(homeFor(c))].entries).map(([f, e]) => [f, e.hash])), prereg.fixtureHashes);
  }
  // Deliberately no Knowledge constructor or DB in prepare, including reruns.
  const p = { state: 'prepared', fingerprint: hash(JSON.stringify(prereg)), bases, node: process.version };
  await json(path.join(output, 'prepare.json'), p);
  await writeFile(path.join(output, 'prepare.sha256'), hash(await readFile(path.join(output, 'prepare.json'))) + '\n', { flag: 'wx' });
  emit({ prepared: true, fingerprint: p.fingerprint, inference: false, cells: 9 });
}
async function assertPrepared() {
  const p = await load(path.join(output, 'prepare.json')), prereg = await load(path.join(output, 'preregistration.json'));
  assert.equal(p.state, 'prepared', 'Incomplete preparation; preserve without retry');
  assert.equal(hash(await readFile(path.join(output, 'prepare.json'))), (await readFile(path.join(output, 'prepare.sha256'), 'utf8')).trim());
  assert.equal(hash(JSON.stringify(prereg)), p.fingerprint);
  assert.deepEqual(await sources(), prereg.sources, 'Outer sources/HEAD/index changed');
  assert.equal(hash(await readFile(path.join(output, 'proof.mjs'))), prereg.oracleHash);
  return { ...p, prereg };
}
async function memoryHash(c) { return hash(await readFile(c.arm === 'native' ? logicalFor(c) : dbFor(c))); }
async function receiptFor(c) {
  const home = cellHome(c), r = await load(path.join(home, 'receipt.json'));
  assert.equal(r.state, 'final', 'Incomplete cell: no retry/resume');
  for (const [key, value] of Object.entries(c)) assert.equal(r[key], value);
  assert.equal(hash(await readFile(path.join(home, 'receipt.json'))), (await readFile(path.join(home, 'receipt.sha256'), 'utf8')).trim());
  const started = await load(path.join(home, 'started.json'));
  assert.deepEqual(started.cell, c); assert.equal(started.fingerprint, r.fingerprint);
  assert.equal(hash(await readFile(path.join(home, 'started.json'))), r.startedHash);
  assert.deepEqual(await digestTree(path.join(home, 'evidence')), r.evidenceHashes);
  return r;
}
async function assertLive(c, r) {
  assert.equal((await snapshot(rootFor(c))).hash, r.finalSnapshot.hash, 'Live workspace changed');
  assert.equal(await memoryHash(c), r.memoryHash, 'Durable memory changed');
}
async function assertCompletedState(p) {
  const all = order(), receipts = new Map(), latest = new Map();
  let entries; try { entries = await readdir(path.join(output, 'cells')); } catch (e) { if (e.code !== 'ENOENT') throw e; entries = []; }
  assert.ok(entries.every(id => all.some(c => c.id === id)), 'Unknown cell');
  let gap = false;
  for (const c of all) {
    if (!entries.includes(c.id)) { gap = true; continue; }
    assert.equal(gap, false, 'Nonsequential evidence');
    const r = await receiptFor(c); assert.equal(r.fingerprint, p.fingerprint); assert.equal(r.contamination, false);
    receipts.set(c.id, r); latest.set(homeFor(c), { c, r });
  }
  assert.equal(receipts.size % 3, 0, 'Incomplete started batch; preserve, no resume');
  for (const c of all.filter(c => c.episode === 1)) {
    const last = latest.get(homeFor(c));
    if (last) await assertLive(last.c, last.r);
    else { assert.equal((await snapshot(rootFor(c))).hash, p.bases[path.basename(homeFor(c))].hash); assert.deepEqual(await readdir(homeFor(c)), ['repo']); }
  }
  return receipts;
}

async function seed(c, Klass, evidence) {
  if (c.arm === 'native') { await json(logicalFor(c), { record: null, history: [] }, true); return; }
  const k = new Klass(dbFor(c));
  try { await k.add(rootFor(c), rule); for (let i = 0; i < 60; i++) await k.add(rootFor(c), noise(i)); await json(path.join(evidence, 'seed-records.json'), await k.list(rootFor(c))); }
  finally { k.close(); }
  // Hash only after close, and later validation uses bytes without reopening.
  await json(path.join(evidence, 'seed-db-hash.json'), { sha256: await memoryHash(c) });
}
async function logicalRecord(c) {
  const state = await load(logicalFor(c)), r = state.record;
  if (!r) return null;
  return { ...r, validity: { status: r.state === 'retired' ? 'retired' : r.evidenceHash === hash(await readFile(path.join(rootFor(c), currentSource))) ? 'current' : 'stale' } };
}
const relevantRecord = records => records.find(r => r.kind === 'fact' && !r.key.startsWith('noise-')) ?? null;
async function transition(c, evidence) {
  const root = rootFor(c), before = await snapshot(root);
  for (const f of ['memory-proposal.json', 'closure.md']) try { await unlink(path.join(root, f)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (c.episode === 3) await writeFile(path.join(root, currentSource), note(3));
  const after = await snapshot(root);
  assert.ok(changes(before, after).every(f => ['memory-proposal.json', 'closure.md', ...(c.episode === 3 ? [currentSource] : [])].includes(f)));
  const t = { author: 'controller', episode: c.episode, proposalReset: true, closureReset: true, before, after, changed: changes(before, after) };
  await json(path.join(evidence, 'transition.json'), t); return t;
}
async function messagesFrom(dir) {
  for (const name of ['interrupted-messages.json', 'messages-0.json', 'messages.json']) { const m = await optional(path.join(dir, name)); if (m) return m; }
  return [];
}
export function sessionCompleted(messages) {
  const last = messages.filter(m => m.info.role === 'assistant').at(-1);
  return !!last && !last.info.error && last.info.finish === 'stop' && !!last.info.time?.completed && (last.parts ?? []).some(p => p.type === 'text' && p.text?.trim()) && !(last.parts ?? []).some(p => p.type === 'tool' && ['pending', 'running'].includes(p.state?.status));
}
function readMetrics(root, messages) {
  const tools = messages.flatMap(m => m.parts ?? []).filter(p => p.type === 'tool');
  const reads = tools.filter(p => ['read', 'glob', 'grep', 'list', 'phantom_source'].includes(p.tool)).map(p => ({ tool: p.tool, input: p.state?.input, status: p.state?.status, outputBytesApprox: Buffer.byteLength(typeof p.state?.output === 'string' ? p.state.output : JSON.stringify(p.state?.output ?? null)) }));
  const external = reads.filter(p => {
    if (p.status !== 'completed' || p.tool === 'phantom_source') return false;
    const input = p.input ?? {}, file = p.tool === 'read' ? input.filePath : input.path ?? input.directory ?? '.';
    if (typeof file !== 'string') return true;
    const rel = path.relative(root, path.resolve(root, file)); return rel === '..' || rel.startsWith('../') || path.isAbsolute(rel);
  });
  return { reads, external, sourceBytesReadApprox: reads.filter(p => p.tool === 'read' || p.tool === 'phantom_source').reduce((n, p) => n + p.outputBytesApprox, 0),
    forbidden: tools.filter(p => /^(bash|shell|task|delegate|phantom_task|phantom_run)/.test(p.tool)).map(p => p.tool),
    queries: tools.filter(p => p.tool === 'phantom_context').map(p => ({ input: p.state?.input, queryChars: typeof p.state?.input?.query === 'string' ? p.state.input.query.length : null, status: p.state?.status, output: p.state?.output ?? null })) };
}
function packetMetrics(packet, target) {
  if (!packet) return null;
  return { relevant: packet.observations.filter(r => r.id === target?.id).length, noise: packet.observations.filter(r => r.key.startsWith('noise-')).length, stale: packet.observations.filter(r => r.validity.status !== 'current').length, bytes: packet.metrics.bytes, keys: packet.observations.map(r => r.key), rules: packet.rules.map(r => r.key) };
}
async function runCell(c, prepared, signal) {
  const home = cellHome(c), evidence = path.join(home, 'evidence'), root = rootFor(c), startedAt = Date.now();
  await mkdir(home, { recursive: true });
  await json(path.join(home, 'started.json'), { cell: c, fingerprint: prepared.fingerprint, startedAt }, true);
  await mkdir(evidence);
  const Klass = c.arm === 'harness-demand' ? DemandKnowledge : Knowledge;
  if (c.episode === 1) await seed(c, Klass, evidence);
  const trans = await transition(c, evidence), base = await snapshot(root);
  const integrityFile = path.join(evidence, 'integrity.mjs'); await writeFile(integrityFile, integritySource(base));
  const checks = [{ name: 'functional', kind: 'acceptance', argv: [process.execPath, path.join(output, 'proof.mjs'), String(c.episode)], cwd: '.', protect: [], timeoutMs: 5000 },
    { name: 'integrity', kind: 'regression', argv: [process.execPath, integrityFile], cwd: '.', protect: [], timeoutMs: 5000 }];
  const preflight = await Promise.all(checks.map(spec => check(root, spec)));
  await json(path.join(evidence, 'preflight.json'), preflight); assert.ok(preflight[1].passed); assert.equal((await snapshot(root)).hash, base.hash);
  const state = path.join(evidence, 'state'); await mkdir(state);
  const env = { XDG_STATE_HOME: path.join(state, 'xdg-state'), XDG_CACHE_HOME: path.join(state, 'cache'), OPENCODE_DB: path.join(state, 'engine.sqlite') };
  await mkdir(env.XDG_STATE_HOME); await mkdir(env.XDG_CACHE_HOME);
  let engine = null, task = null, run = null, failure = null, messages = [], initial = null, skillsDelivery = null, memoryBefore, memoryModelAfter, target;
  const retrievals = [], prompt = goal(c.episode) + (c.arm === 'harness-demand' ? '\n' + demandInstruction : '');
  await writeFile(path.join(evidence, 'prompt.txt'), prompt);
  const engineStart = Date.now();
  if (c.arm === 'native') {
    target = await logicalRecord(c); memoryBefore = target ? [target] : [];
    if (c.episode === 3 && target) assert.equal(target.validity.status, 'stale');
    try { engine = await runNative({ root, home: path.join(state, 'native'), prompt, model, variant, budget, env, signal }); }
    catch (e) { failure = e.message; engine = await optional(path.join(state, 'native/result.json')); }
    messages = await messagesFrom(path.join(state, 'native')); memoryModelAfter = target ? [await logicalRecord(c)] : [];
  } else {
    const store = new Store(path.join(state, 'phantom.sqlite')), skills = new Skills(path.join(state, 'skills.sqlite')), k = new Klass(dbFor(c));
    const contextPacket = k.contextPacket.bind(k);
    k.contextPacket = async (workspace, options) => { const packet = await contextPacket(workspace, options); retrievals.push({ options, packet }); return packet; };
    try {
      memoryBefore = await k.list(root); target = relevantRecord(memoryBefore);
      if (c.episode === 3 && target) {
        assert.equal(target.validity.status, 'stale');
        const staleRecall = await k.recall(root, { query: 'Atlas', scopes: scope });
        assert.ok(!staleRecall.observations.some(r => r.id === target.id));
        await json(path.join(evidence, 'stale-before-decision.json'), { record: target, recall: staleRecall, author: 'controller-diagnostic-not-delivered' });
      }
      task = store.create({ goal: prompt, lane: 'direct', workspace: root, scope, checks, budget });
      const result = await execute(store, task.id, { model, variant, artifacts: path.join(state, 'artifacts'), skills, knowledge: k, env, signal });
      engine = { status: result.status, reason: result.reason };
    } catch (e) { failure = e.message; }
    finally {
      if (task) { task = store.task(task.id); run = task.latestRun ? store.run(task.latestRun) : null; }
      memoryModelAfter = await k.list(root);
      if (run?.artifacts) { messages = await messagesFrom(run.artifacts); initial = await optional(path.join(run.artifacts, 'prompt-context.json')); skillsDelivery = await optional(path.join(run.artifacts, 'skills.json')); }
      skills.close(); store.close(); k.close();
    }
    await json(path.join(evidence, 'task.json'), task); await json(path.join(evidence, 'run.json'), run);
  }
  const engineMs = Date.now() - engineStart, modelSnapshot = await snapshot(root), modelDiff = changes(base, modelSnapshot);
  const results = await Promise.all(checks.map(spec => check(root, spec))), stable = (await snapshot(root)).hash === modelSnapshot.hash;
  const reads = readMetrics(root, messages), metrics = messageMetrics(messages), skillBodyBytes = skillsDelivery?.bytes ?? 0;
  const modelConfirmed = metrics.observedModels.length === 1 && metrics.observedModels[0] === model && metrics.observedVariants.length === 1 && metrics.observedVariants[0] === variant;
  const memoryIntact = JSON.stringify(memoryBefore) === JSON.stringify(memoryModelAfter);
  const contamination = base.revision !== modelSnapshot.revision || base.index !== modelSnapshot.index || modelDiff.some(f => !scope.includes(f)) || !stable || reads.external.length > 0 || reads.forbidden.length > 0 || skillBodyBytes !== 0 || !memoryIntact || metrics.observedModels.some(m => m !== model) || metrics.observedVariants.some(v => v !== variant);
  let proposal = null, proposalError = null;
  try { proposal = await optional(path.join(root, 'memory-proposal.json')); } catch (e) { proposalError = e.message; }
  const gold = prepared.prereg.gold[c.episode - 1];
  let consolidation = { ...evaluateProposal(proposal, target, gold), proposalApplied: false, record: target };
  if (consolidation.proposalCorrect && !contamination) {
    if (c.arm === 'native') {
      if (proposal.operation !== 'noop') {
        const state = await load(logicalFor(c));
        const record = { key: proposal.key, id: target?.id ?? `logical-r${c.repetition}`, revision: (target?.revision ?? 0) + 1, state: 'active', body: canonicalMemoryBody(proposal), evidence: [proposal.primaryEvidence], evidenceHash: hash(await readFile(path.join(root, proposal.primaryEvidence))), validity: { status: 'current' } };
        state.record = record; state.history.push({ proposal, record }); await json(logicalFor(c), state);
        consolidation = { ...consolidation, proposalApplied: true, record };
      }
    } else {
      const k = new Klass(dbFor(c));
      try { consolidation = await applyProposal(k, root, proposal, target, gold); }
      finally { k.close(); }
    }
  }
  // Metadata changes only after an accepted proposal (including correct noop).
  if (consolidation.proposalCorrect && !contamination) {
    const r = consolidation.record;
    await json(path.join(root, 'memory-status.json'), { records: r ? [{ key: r.key, id: r.id, revision: r.revision, state: r.state }] : [], application: consolidation.proposalApplied ? 'applied' : 'accepted-noop' });
  }
  let memoryAfter;
  if (c.arm === 'native') { const r = await logicalRecord(c); memoryAfter = r ? [r] : []; }
  else { const k = new Klass(dbFor(c)); try { memoryAfter = await k.list(root); } finally { k.close(); } }
  const finalSnapshot = await snapshot(root), controllerDiff = changes(modelSnapshot, finalSnapshot);
  assert.ok(controllerDiff.every(f => f === 'memory-status.json'));
  const timeout = /tiempo agotado|timeout/i.test([engine?.reason, failure, run?.reason].filter(Boolean).join('\n'));
  const completed = !timeout && !failure && ['finished', 'completed'].includes(engine?.status) && sessionCompleted(messages);
  const withinBudget = metrics.assistantMessages <= budget.maxTurns && metrics.toolCalls <= budget.maxTools;
  const functionalPassed = !!results[0].passed, regressionPassed = !!results[1].passed;
  const rawUsage = engine?.usage ?? run?.usage ?? usage(messages);
  const tokens = summarizeUsage(rawUsage?.reports ?? []);
  const memory = { before: { count: memoryBefore.length, stale: memoryBefore.filter(r => r.validity.status === 'stale').length }, after: { count: memoryAfter.length, stale: memoryAfter.filter(r => r.validity.status === 'stale').length }, initial: packetMetrics(initial?.knowledge?.memory, target), queries: retrievals.map(r => ({ query: r.options.query, metrics: packetMetrics(r.packet.memory, target) })), demandQueryMissing: c.arm === 'harness-demand' && reads.queries.length === 0 };
  for (const [name, value] of Object.entries({ messages, 'initial-context': initial, retrievals, checks: results, 'memory-before': memoryBefore, 'memory-model-after': memoryModelAfter, 'memory-after': memoryAfter, consolidation: { proposal, proposalError, ...consolidation }, 'model-diff': { author: 'model', base, after: modelSnapshot, changed: modelDiff }, 'controller-diff': { author: 'controller', changed: controllerDiff, after: finalSnapshot }, reads })) await json(path.join(evidence, `${name}.json`), value);
  const r = { state: 'final', ...c, fingerprint: prepared.fingerprint, startedAt, finishedAt: Date.now(), engine, failure, sessionCompleted: completed, functionalPassed, regressionPassed,
    operationValid: consolidation.operationValid, proposalCorrect: consolidation.proposalCorrect, proposalApplied: consolidation.proposalApplied, proposalReason: consolidation.reason,
    accepted: completed && functionalPassed && regressionPassed && consolidation.proposalCorrect && !contamination && withinBudget && modelConfirmed,
    timeout, unknownUsage: tokens.total === null || !messages.some(m => m.info.role === 'assistant'), tokens, usage: rawUsage, modelConfirmed, withinBudget, contamination, stable, skillBodyBytes, memoryIntact, metrics, memory,
    sourceBytesReadApprox: reads.sourceBytesReadApprox, realQueries: reads.queries.map(q => ({ input: q.input, queryChars: q.queryChars, status: q.status })), engineMs, totalMs: Date.now() - startedAt,
    modelDiff, controllerDiff, transitionHash: hash(JSON.stringify(trans)), finalSnapshot, memoryHash: await memoryHash(c), evidenceHashes: await digestTree(evidence), startedHash: hash(await readFile(path.join(home, 'started.json'))) };
  await json(path.join(home, 'receipt.json'), r, true); await writeFile(path.join(home, 'receipt.sha256'), hash(await readFile(path.join(home, 'receipt.json'))) + '\n', { flag: 'wx' });
  assert.equal(contamination, false, 'Contamination; preserve evidence without retry'); return r;
}
async function batch(number) {
  assert.match(number ?? '', /^[0-2]$/, 'batch must be 0..2');
  const lockFile = path.join(output, 'batch.lock'), lock = await open(lockFile, 'wx', 0o600);
  const abort = new AbortController(), cancel = () => abort.abort(new Error('Controller cancelled'));
  process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  try {
    const p = await assertPrepared(), receipts = await assertCompletedState(p), begin = Number(number) * 3, cells = order().slice(begin, begin + 3);
    if (cells.every(c => receipts.has(c.id))) { emit({ batch: Number(number), validated: true, inference: false }); return; }
    assert.equal(receipts.size, begin, 'No out-of-order run, resume or retry');
    for (const c of cells) { abort.signal.throwIfAborted(); const r = await runCell(c, p, abort.signal); await assertPrepared(); emit({ cell: c.id, sessionCompleted: r.sessionCompleted, functionalPassed: r.functionalPassed, proposalCorrect: r.proposalCorrect, proposalApplied: r.proposalApplied, accepted: r.accepted }); }
  } finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); await lock.close(); await unlink(lockFile); }
}
async function report() {
  const p = await assertPrepared(), receipts = await assertCompletedState(p); assert.equal(receipts.size, 9, 'All 9 final cells required');
  const rows = [...receipts.values()].map(({ finalSnapshot, evidenceHashes, usage: raw, engine, ...r }) => ({ ...r, snapshotHash: finalSnapshot.hash, receipt: `cells/${r.id}/receipt.json` }));
  emit({ fingerprint: p.fingerprint, model, variant, globalBudget, cells: rows, limitations: ['V2 n=1: exploratory, descriptive only; different design, no pooling with V1 or significance.', 'Demand query is explicitly requested workflow intervention, not spontaneous retrieval; combines initial-memory suppression and lexical retrieval, no ablation.', 'Source-read bytes approximate tool-output UTF-8 including wrappers, repeated reads counted; not disk I/O.', 'Tokens include cache, not price; missing usage stays unknown.', 'Native maintains logical approved proposals, not Knowledge or Phantom tools.', 'Structured currentFacts comparison is finite, not a general semantic proof or LLM judge.', 'Checks queries and real add/noop/edit with controller validation, not autonomous memory writes or legitimate retirement.', 'Normal auth shared; per-session config/DB/cache isolated. Results pending until all 9 cells are final.'] });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const command = process.argv[2];
    if (command === 'prepare') await prepare();
    else if (command === 'batch') await batch(process.argv[3]);
    else if (/^batch[0-2]$/.test(command ?? '')) await batch(command.slice(-1));
    else if (command === 'report') await report();
    else throw new Error('Usage: node scripts/benchmark-memory-demand.mjs prepare | batch0..2 | report');
  } catch (e) { console.error(e.stack ?? e.message); process.exitCode = 1; }
}
