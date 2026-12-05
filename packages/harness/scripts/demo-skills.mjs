import { parseArgs } from 'node:util';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../src/store.mjs';
import { Skills } from '../src/skills.mjs';
import { readSkillPackage } from '../src/skill-format.mjs';
import { execute } from '../src/runtime.mjs';
import { toolSequenceProvider } from '../examples/tool-sequence-provider.mjs';

const { values } = parseArgs({ options: { model: { type: 'string' }, variant: { type: 'string' }, 'on-demand': { type: 'boolean' } } });
const project = fileURLToPath(new URL('..', import.meta.url));
await mkdir(path.join(project, '.phantom'), { recursive: true, mode: 0o700 });
const home = await mkdtemp(path.join(project, '.phantom/skills-demo-')), root = path.join(home, 'workspace');
await mkdir(root); execFileSync('git', ['init', '--quiet', root]);
await writeFile(path.join(root, 'change.json'), JSON.stringify({ kind: 'fix', area: 'demo', ticket: 'DEMO-42', summary: 'Conservar el cursor al reintentar una petición.' }, null, 2));
await writeFile(path.join(root, 'commit-message.txt'), 'PENDIENTE\n');
await writeFile(path.join(root, 'personal.txt'), 'Trabajo previo que debe conservarse.\n');
await writeFile(path.join(root, 'check-commit.mjs'), `import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const lines = readFileSync('commit-message.txt', 'utf8').split('\\n');
assert.equal(lines.length, 4); assert.match(lines[0], /^fix\\[demo\\]: .*cursor/i);
assert.equal(lines[1], ''); assert.equal(lines[2], 'Work-Item: DEMO-42'); assert.equal(lines[3], '');
`);
const store = new Store(path.join(home, 'state/phantom.sqlite')), skills = new Skills(path.join(home, 'state/skills.sqlite'));
const general = await skills.publish(null, await readSkillPackage(path.join(project, 'examples/skills/commit-procedure.json')));
const local = await skills.publish(root, await readSkillPackage(path.join(project, 'examples/skills/project-commit.example.json')));
const expected = 'fix[demo]: conserva el cursor al reintentar una petición\n\nWork-Item: DEMO-42\n';
const operations = [
  ...(values['on-demand'] ? [[{ name: 'phantom_skills_resolve', args: { action: 'commit.prepare' } }],
    [general, local].map(s => ({ name: 'phantom_skills_load', args: { ref: s.ref } }))] : []),
  [{ name: 'read', args: { filePath: path.join(root, 'change.json') } }, { name: 'read', args: { filePath: path.join(root, 'commit-message.txt') } }],
  [{ name: 'edit', args: { filePath: path.join(root, 'commit-message.txt'), oldString: 'PENDIENTE\n', newString: expected } }],
];
let mock;
if (!values.model) mock = await toolSequenceProvider((_, turn) => operations[turn] ?? 'Mensaje preparado para la verificación de Phantom.');
const abort = new AbortController(), cancel = () => abort.abort(new Error('Demo cancelada'));
process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
try {
  const task = store.create({ goal: 'Prepara commit-message.txt con el cambio de change.json y las convenciones del proyecto. Conserva los demás archivos.',
    workspace: root, lane: 'direct', scope: ['commit-message.txt'],
    ...(values['on-demand'] ? {} : { skills: { actions: ['commit.prepare'] } }),
    checks: [{ name: 'Convención y ticket de la demo', argv: [process.execPath, 'check-commit.mjs'], protect: ['check-commit.mjs', 'change.json'] }],
    budget: { timeoutMs: 180000, maxTurns: 10, maxTools: 24, maxRepairs: 0 } });
  const result = await execute(store, task.id, { skills, model: values.model ?? 'fixture/fixture-model', variant: values.variant ?? 'medium', provider: mock?.config,
    artifacts: path.join(home, 'state/artifacts'), signal: abort.signal,
    env: { OPENCODE_DB: path.join(home, 'engine.db'), ...(mock ? { OPENCODE_DISABLE_MODELS_FETCH: '1' } : {}) } });
  const run = result.latestRun ? store.run(result.latestRun) : null;
  const summary = { home, mode: values['on-demand'] ? 'model_retrieval' : 'controller_preload', provider: mock ? 'deterministic_fixture' : 'configured_model',
    status: result.status, reason: result.reason, task: task.id, artifacts: run?.result.artifacts,
    references: run?.skills?.references ?? [], turns: run?.turns, tools: run?.tools, usage: run?.usage,
    message: await readFile(path.join(root, 'commit-message.txt'), 'utf8') };
  await writeFile(path.join(home, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(summary, null, 2));
  if (result.status !== 'completed' || mock?.errors.length) process.exitCode = 1;
} finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); await mock?.close(); skills.close(); store.close(); }
