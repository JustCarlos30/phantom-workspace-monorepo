import { readFile, writeFile, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { Knowledge } from '../src/knowledge.mjs';
import { Store } from '../src/store.mjs';
import { execute } from '../src/runtime.mjs';

if (!process.argv[2]) throw new Error('Uso: worktree-memory-pilot.mjs RUTA_PILOTO_PREVIO (una ejecución real)');
const home = path.resolve(process.argv[2]), previous = JSON.parse(await readFile(path.join(home, 'summary.json'), 'utf8'));
const original = path.join(home, 'workspace'), root = path.join(home, 'review');
if (previous.results?.length !== 2 || previous.results.some(r => r.status !== 'completed')) throw new Error('Primero deben completarse las dos sesiones del piloto previo');
try { await access(root); throw new Error('El worktree ya existe; reintenta su tarea con la CLI en vez de repetir la preparación'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const data = path.join(home, 'state'), k = new Knowledge(path.join(data, 'knowledge.sqlite'));
let shared;
try {
  const existing = await k.get(original, 'transport-policy');
  shared = await k.edit(original, existing.id, existing.revision, {
    key: existing.key, kind: existing.kind, title: existing.title, body: existing.body, scope: '.', space: 'project', evidence: [],
  }, 'Compartir explícitamente el acuerdo con los worktrees del proyecto');
} finally { k.close(); }
execFileSync('git', ['worktree', 'add', '--orphan', '-b', 'memory-review', root], { cwd: original, stdio: 'pipe' });
await writeFile(path.join(root, 'client.mjs'), 'export async function loadCatalog(fetchImpl) { return []; }\n');
const checker = path.join(home, 'proof-worktree.mjs');
await writeFile(checker, `import assert from 'node:assert/strict';
const {loadCatalog}=await import(${JSON.stringify(pathToFileURL(path.join(root, 'client.mjs')).href)});
let called;
const result=await loadCatalog(async(url,options)=>{called={url,options};return{ok:true,json:async()=>[{id:'one'}]};});
assert.equal(called?.url,'/assets');
assert.equal(new Headers(called.options?.headers).get('X-Project'),'phantom-beta');
assert.deepEqual(result,[{id:'one'}]);
const failure=new Error('offline');await assert.rejects(loadCatalog(async()=>{throw failure}),e=>e===failure);
`);
const store = new Store(path.join(data, 'phantom.sqlite'));
try {
  const task = store.create({ goal: 'Completa loadCatalog conforme a las decisiones compartidas del proyecto.', lane: 'direct', workspace: root, scope: ['client.mjs'],
    checks: [{ name: 'Acuerdo compartido en otro worktree', argv: [process.execPath, checker] }],
    budget: { timeoutMs: 180000, maxTurns: 8, maxTools: 16, maxRepairs: 1 },
  });
  const result = await execute(store, task.id, { model: previous.model, variant: 'medium', artifacts: path.join(data, 'artifacts') });
  const run = result.latestRun ? store.run(result.latestRun) : null;
  const profile = run ? JSON.parse(await readFile(path.join(run.result.artifacts, 'context.json'), 'utf8')) : null;
  const summary = { model: previous.model, root, sharedMemory: { id: shared.id, revision: shared.revision, space: shared.space },
    status: result.status, reason: result.reason, taskId: task.id, runId: run?.id, sessionId: run?.sessionId,
    firstVerificationPassed: run?.evidence[0]?.passed ?? false,
    loadedRules: profile?.knowledge.memory.rules.map(r => ({ id: r.id, revision: r.revision, space: r.space })),
    loadedObservations: profile?.knowledge.memory.observations.map(r => r.key),
    contextBytes: profile?.knowledge.memory.metrics.bytes, usage: run?.usage, artifacts: run?.result.artifacts,
  };
  await writeFile(path.join(home, 'worktree-summary.json'), JSON.stringify(summary, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(summary, null, 2));
  if (result.status !== 'completed') process.exitCode = 1;
} finally { store.close(); }
