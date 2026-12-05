import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../src/store.mjs';
import { execute } from '../src/runtime.mjs';
import { scriptedProvider } from '../examples/scripted-provider.mjs';

const project = fileURLToPath(new URL('..', import.meta.url));
await mkdir(path.join(project, '.phantom'), { recursive: true, mode: 0o700 });
const home = await mkdtemp(path.join(project, '.phantom/demo-'));
const root = path.join(home, 'workspace'); await mkdir(root);
execFileSync('git', ['init', '--quiet', root]);
await writeFile(path.join(root, 'sum.mjs'), 'export const sum = (a, b) => a - b;\n');
await writeFile(path.join(root, 'check.mjs'), "import assert from 'node:assert/strict';\nimport { sum } from './sum.mjs';\nassert.equal(sum(2,3),5);\n");
await writeFile(path.join(root, 'personal.txt'), 'Trabajo previo de Carlos\n');
const store = new Store(path.join(home, 'state/phantom.sqlite'));
const mock = await scriptedProvider(root);
const abort = new AbortController();
const cancel = () => abort.abort(new Error('Demo cancelada'));
process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
try {
  console.log('Demo local: OpenCode real + proveedor determinista de pruebas.');
  const task = store.create({
    goal: 'Corregir sum y preservar el trabajo previo', lane: 'direct', workspace: root, scope: ['sum.mjs'],
    checks: [{ name: '2 + 3 = 5', argv: [process.execPath, 'check.mjs'], protect: ['check.mjs'] }],
  });
  const result = await execute(store, task.id, {
    model: 'fixture/fixture-model', provider: mock.config, artifacts: path.join(home, 'state/artifacts'), signal: abort.signal,
    env: { OPENCODE_DB: path.join(home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' },
  });
  const run = store.run(result.latestRun);
  console.log(`\n${result.status}: ${result.contract.goal}\n${result.reason}`);
  console.log(`Tarea: ${result.id}\nParche: ${run.evidence.at(-1)?.patch ?? 'no disponible'}\nEvidencia: ${run.result.artifacts}`);
  console.log(`\nConsultar:\nnode bin/phantom.mjs show ${result.id} --data ${path.join(home, 'state')}`);
  if (result.status !== 'completed') process.exitCode = 1;
} finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); await mock.close(); store.close(); }
