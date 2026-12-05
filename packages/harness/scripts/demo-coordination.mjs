import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { execute } from '../src/runtime.mjs';
import { snapshot, changes } from '../src/workspace.mjs';
import { coordinationProvider } from '../examples/coordinated-provider.mjs';
import { packageInfo } from '../src/package-info.mjs';

const { positionals, values } = parseArgs({ allowPositionals: true, options: { dependent: { type: 'boolean' } } });
if (positionals.length > 1) throw new Error('Uso: demo-coordination.mjs [proveedor/modelo] [--dependent]');
const model = positionals[0], project = fileURLToPath(new URL('..', import.meta.url));
await mkdir(path.join(project, '.phantom'), { recursive: true, mode: 0o700 });
const home = await mkdtemp(path.join(project, '.phantom/coordination-')), root = path.join(home, 'workspace');
await mkdir(root);
const files = {
  'api.mjs': 'export function readValue() { return { value: 0 }; }\n',
  'client.mjs': 'export function valueOf(payload) { return payload.missing; }\n',
  'api.test.mjs': "import test from 'node:test'; import assert from 'node:assert/strict'; import {readValue} from './api.mjs';\ntest('valor público acordado',()=>assert.deepEqual(readValue(),{value:42}));\ntest('objeto nuevo por llamada',()=>assert.notEqual(readValue(),readValue()));\n",
  'client.test.mjs': "import test from 'node:test'; import assert from 'node:assert/strict'; import {valueOf} from './client.mjs';\ntest('conserva cero y negativos',()=>{assert.equal(valueOf({value:0}),0);assert.equal(valueOf({value:-7}),-7)});\ntest('no modifica el payload',()=>assert.equal(valueOf(Object.freeze({value:42})),42));\n",
  'integration.test.mjs': "import test from 'node:test'; import assert from 'node:assert/strict'; import {readFileSync} from 'node:fs'; import {readValue} from './api.mjs'; import {valueOf} from './client.mjs';\ntest('API y cliente respetan la interfaz conjunta',()=>assert.equal(valueOf(readValue()),42));\ntest('conserva el trabajo previo',()=>assert.equal(readFileSync('personal.txt','utf8'),'Trabajo previo de Carlos\\n'));\n",
  'personal.txt': 'Original\n',
};
for (const [name, text] of Object.entries(files)) await writeFile(path.join(root, name), text);
const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, stdio: 'pipe' });
git('init', '--quiet'); git('add', '.'); git('-c', 'user.name=Phantom fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'Coordination fixture');
await writeFile(path.join(root, 'personal.txt'), 'Trabajo previo de Carlos\n');
const spec = JSON.parse(await readFile(new URL('../examples/coordinated.json', import.meta.url), 'utf8')); spec.workspace = root;
if (values.dependent) spec.coordination.children[1].dependencies = ['api'];
const store = new Store(path.join(home, 'state/phantom.sqlite')), mock = model ? null : await coordinationProvider();
const abort = new AbortController(), cancel = () => abort.abort(new Error('Demo cancelada'));
process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
try {
  const base = await snapshot(root), task = store.create(spec);
  const result = await execute(store, task.id, { model: model ?? 'fixture/fixture-model', variant: 'medium', provider: mock?.config,
    artifacts: path.join(home, 'state/artifacts'), signal: abort.signal, env: model ? {} : { OPENCODE_DISABLE_MODELS_FETCH: '1' } });
  const run = result.latestRun ? store.run(result.latestRun) : null, final = await snapshot(root), reports = run?.usage?.reports ?? [];
  const summary = { version: (await packageInfo()).version, home, model: model ?? 'fixture/fixture-model', variant: 'medium',
    method: model ? 'Piloto de dos hijos con un modelo real; no es una comparación de ahorro ni de calidad general.' : 'OpenCode real y proveedor determinista; los contadores de tokens del fixture son sintéticos.',
    dependencies: Boolean(values.dependent), taskId: task.id, runId: run?.id, status: result.status, reason: result.reason,
    totalMs: run?.timings?.totalMs, turns: run?.turns, tools: run?.tools,
    tokensReported: reports.length && reports.every(r => Number.isFinite(r.tokens?.total)) ? reports.reduce((sum, r) => sum + r.tokens.total, 0) : null,
    changed: changes(base, final), indexPreserved: base.index === final.index, headPreserved: base.revision === final.revision,
    personalPreserved: await readFile(path.join(root, 'personal.txt'), 'utf8') === 'Trabajo previo de Carlos\n',
    children: (run?.children ?? []).map(link => { const child = store.task(link.taskId), attempt = child.latestRun && store.run(child.latestRun); return { ...link, status: child.status, runId: child.latestRun, turns: attempt?.turns, tools: attempt?.tools, evidence: attempt?.evidence, usage: attempt?.usage }; }),
    evidence: run?.evidence, artifacts: run?.result?.artifacts,
  };
  await writeFile(path.join(home, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: result.status, reason: result.reason, children: summary.children.map(c => ({ key: c.key, status: c.status })), totalMs: summary.totalMs, turns: summary.turns, tools: summary.tools, tokensReported: summary.tokensReported, evidence: path.join(home, 'summary.json') }, null, 2));
  if (result.status !== 'completed') process.exitCode = 1;
} finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); await mock?.close(); store.close(); }
