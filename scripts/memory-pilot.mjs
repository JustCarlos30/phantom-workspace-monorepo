import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { Knowledge } from '../src/knowledge.mjs';
import { execute } from '../src/runtime.mjs';

const model = process.argv[2];
if (!model) throw new Error('Uso: node scripts/memory-pilot.mjs proveedor/modelo (realiza dos ejecuciones reales)');
const project = fileURLToPath(new URL('..', import.meta.url));
const parent = path.join(project, '.phantom'); await mkdir(parent, { recursive: true, mode: 0o700 });
const home = await mkdtemp(path.join(parent, 'memory-pilot-'));
const root = path.join(home, 'workspace'); await mkdir(root); execFileSync('git', ['init', '--quiet', root]);
await writeFile(path.join(root, 'client.mjs'), 'export async function loadCatalog(fetchImpl) { return []; }\n');
const data = path.join(home, 'state'), store = new Store(path.join(data, 'phantom.sqlite'));
const knowledgeFile = path.join(data, 'knowledge.sqlite');
const decision = value => ({ key: 'transport-policy', kind: 'decision', title: 'Contrato del transporte', scope: '.',
  body: `loadCatalog debe llamar a fetchImpl con URL /assets y cabecera X-Project: ${value}. Devuelve el JSON de la respuesta. Los errores de fetch y de lectura JSON se propagan como el mismo objeto, sin sustitución ni datos vacíos.` });
const save = (name, value) => writeFile(path.join(home, name), JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });

async function proof(name, value) {
  const file = path.join(home, `${name}.mjs`);
  await writeFile(file, `import assert from 'node:assert/strict';
const { loadCatalog } = await import(${JSON.stringify(pathToFileURL(path.join(root, 'client.mjs')).href)});
let called;
const result = await loadCatalog(async (url, options) => { called = {url,options}; return {ok:true,json:async()=>[{id:'one'}]}; });
assert.equal(called?.url, '/assets');
assert.equal(new Headers(called.options?.headers).get('X-Project'), ${JSON.stringify(value)});
assert.deepEqual(result, [{id:'one'}]);
const network = new Error('network');
await assert.rejects(loadCatalog(async()=>{throw network}), error=>error===network);
const body = new Error('body');
await assert.rejects(loadCatalog(async()=>({ok:true,json:async()=>{throw body}})), error=>error===body);
`);
  return file;
}

const abort = new AbortController(), cancel = () => abort.abort(new Error('Piloto cancelado'));
process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
const results = [];
let memoryId;
try {
  let k = new Knowledge(knowledgeFile);
  try { memoryId = (await k.add(root, decision('phantom-alpha'))).id; } finally { k.close(); }
  for (const [round, value] of ['phantom-alpha', 'phantom-beta'].entries()) {
    if (round === 1) {
      k = new Knowledge(knowledgeFile);
      try {
        await k.add(root, { key: 'previous-implementation', kind: 'fact', title: 'Implementación observada', scope: 'client.mjs', body: 'El código del primer intento utiliza phantom-alpha.', evidence: ['client.mjs'] });
        await k.edit(root, memoryId, 1, decision(value), 'decisión del proyecto corregida');
      } finally { k.close(); }
    }
    const checker = await proof(`proof-${round}`, value);
    const task = store.create({
      goal: round === 0 ? 'Completa loadCatalog usando fetch inyectado conforme a la decisión vigente del proyecto.' : 'Actualiza loadCatalog conforme a la decisión vigente. El código puede reflejar una versión anterior.',
      lane: 'direct', workspace: root, scope: ['client.mjs'],
      checks: [{ name: 'Transporte según decisión vigente', argv: [process.execPath, checker] }],
      budget: { timeoutMs: 180000, maxTurns: 8, maxTools: 16, maxRepairs: 1 },
    });
    const outcome = await execute(store, task.id, { model, variant: 'medium', artifacts: path.join(data, 'artifacts'), signal: abort.signal });
    const run = store.run(outcome.latestRun);
    const profile = JSON.parse(await readFile(path.join(run.result.artifacts, 'context.json'), 'utf8'));
    results.push({ round, expected: value, taskId: task.id, runId: run.id, sessionId: run.sessionId,
      status: outcome.status, reason: outcome.reason, firstVerificationPassed: run.evidence[0]?.passed ?? false,
      turns: run.turns, tools: run.tools, memoryRevision: profile.knowledge.memory.rules.find(r => r.id === memoryId)?.revision,
      observationsLoaded: profile.knowledge.memory.observations.map(r => ({ key: r.key, validity: r.validity.status })),
      contextBytes: profile.knowledge.memory.metrics.bytes, usage: run.usage, artifacts: run.result.artifacts,
    });
    console.log(`Sesión ${round + 1}: ${outcome.status} · memoria revisión ${results.at(-1).memoryRevision}`);
    if (outcome.status !== 'completed') break;
  }
  k = new Knowledge(knowledgeFile);
  let remembered, index;
  try {
    remembered = await k.recall(root, { query: 'loadCatalog', scopes: ['client.mjs'] });
    index = await k.contextPacket(root, { query: 'loadCatalog', scopes: ['client.mjs'], within: 'client.mjs' });
  } finally { k.close(); }
  const summary = { home, model, results, sessionIdsDistinct: new Set(results.map(r => r.sessionId)).size === results.length,
    afterCorrection: { rules: remembered.rules.map(r => ({ key: r.key, revision: r.revision })), omitted: remembered.omitted },
    index: { status: index.index, sources: index.sources, bytes: index.metrics.bytes },
  };
  await save('summary.json', summary); console.log(JSON.stringify(summary, null, 2));
  if (results.length !== 2 || results.some(r => r.status !== 'completed')) process.exitCode = 1;
} finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); store.close(); }
