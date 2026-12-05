import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture, fakeBinary } from './helpers.mjs';
import { snapshot } from '../src/workspace.mjs';
import { contract } from '../src/contract.mjs';
import { JUDGE_MAX_TOOLS, runJudge } from '../src/judge.mjs';

const verdict = JSON.stringify({ verdicts: [{ id: 'goal', status: 'met', evidence: 'sum.mjs:1 suma.' }], summary: 'ok' });
const turn = { type: 'turn', message: { id: 'msg_1', model: 'fake', usage: { input_tokens: 3, output_tokens: 2 } } };
const read = file => ({ type: 'tool', tool: 'Read', args: { file_path: file } });
const judgeArgs = (f, spec, steps, extra = {}) => ({ root: f.root, spec, items: [{ id: 'goal', text: spec.goal }], changed: ['sum.mjs'], patch: '+a + b', truncated: false,
  model: 'claude-code/fake', binary: fakeBinary, env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ steps: [turn, ...steps], result: { result: verdict }, ...extra.script }) }, ...extra.args });

test('contrato: judge.budget.maxTools es opcional y no cambia contratos históricos', async t => {
  const f = await fixture(t);
  assert.equal(Object.hasOwn(contract({ ...f.spec, judge: {} }).judge.budget, 'maxTools'), false);
  assert.equal(contract({ ...f.spec, judge: { budget: { maxTools: 3 } } }).judge.budget.maxTools, 3);
  for (const maxTools of [0, -1, 501, 1.5, '3']) assert.throws(() => contract({ ...f.spec, judge: { budget: { maxTools } } }), /judge.maxTools/);
  assert.equal(JUDGE_MAX_TOOLS > 0, true);
});

test('judge con store: tope de herramientas propio y auditoría bajo la tarea sin tocar el run del ejecutor', async t => {
  const f = await fixture(t);
  const task = f.store.create({ ...f.spec, judge: { budget: { maxTurns: 2, timeoutMs: 20000, maxTools: 2 } } });
  const base = await snapshot(f.root), run = f.store.begin(task.id, base, f.root);
  f.store.phase(run.id, 'verifying');
  const before = f.store.run(run.id);
  const result = await runJudge(judgeArgs(f, task.contract, [read('sum.mjs'), read('check.mjs'), read('personal.txt')], { args: { store: f.store, runId: run.id } }));
  assert.equal(result.passed, true);
  const events = f.store.events(task.id).filter(event => event.run_id === run.id);
  const types = events.map(event => event.type);
  assert.equal(types.filter(type => type === 'judge.action.intended').length, 2);
  assert.equal(types.filter(type => type === 'judge.action.observed').length, 2);
  const rejected = events.filter(event => event.type === 'judge.control.rejected');
  assert.equal(rejected.length, 1); assert.match(rejected[0].data.reason, /Presupuesto del judge de tools agotado \(2\)/);
  assert.ok(types.includes('judge.model.requested'));
  assert.deepEqual(events.find(event => event.type === 'judge.gate.closed').data, { turns: 1, tools: 2 });
  // Los eventos del ejecutor no se mezclan: recovery cuenta action.intended/observed sin prefijo.
  assert.equal(types.some(type => ['action.intended', 'action.observed', 'control.rejected'].includes(type)), false);
  // El presupuesto del ejecutor y el documento del run no cambian; finish conserva sus invariantes.
  assert.deepEqual(f.store.run(run.id), before);
  const finished = f.store.finish(run.id, 'blocked', 'Prueba del judge');
  assert.equal(finished.status, 'blocked');
});

test('judge sin store: el tope se aplica igual, por defecto JUDGE_MAX_TOOLS', async t => {
  const f = await fixture(t);
  const statuses = async (budget, count) => {
    const capture = path.join(f.home, `capture-${count}.json`);
    await runJudge(judgeArgs(f, { goal: 'Evaluar', judge: { budget: { maxTurns: 2, timeoutMs: 20000, ...budget } } }, Array.from({ length: count }, () => read('sum.mjs')), { script: { capture } }));
    return JSON.parse(await readFile(capture, 'utf8')).events.filter(event => event.endpoint === '/before').map(event => event.status);
  };
  assert.deepEqual(await statuses({ maxTools: 1 }, 2), [200, 403]);
  const defaults = await statuses({}, JUDGE_MAX_TOOLS + 1);
  assert.deepEqual([defaults.filter(status => status === 200).length, defaults.at(-1)], [JUDGE_MAX_TOOLS, 403]);
});
