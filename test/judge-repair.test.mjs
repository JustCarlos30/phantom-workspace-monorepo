import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fixture, fakeFix } from './helpers.mjs';
import { execute } from '../src/runtime.mjs';
import { judgeItems } from '../src/judge.mjs';

const turn = id => ({ type: 'turn', message: { id, model: 'fake', usage: { input_tokens: 3, output_tokens: 2 } } });
const met = args => ({ verdicts: args.items.map(({ id }) => ({ id, status: 'met', evidence: 'sum.mjs:1 cumple' })), summary: 'ok' });
const unmet = (args, evidence = 'EVIDENCIA-FALLO') => ({ verdicts: args.items.map(({ id }) => ({ id, status: id === 'req:1' ? 'unmet' : 'met', evidence })), summary: 'no' });

async function run(t, { maxRepairs, judgeBudget, verdicts }) {
  const f = await fixture(t);
  const task = f.store.create({ ...f.spec, budget: { ...f.spec.budget, maxTurns: 8, maxRepairs },
    judge: { requirements: ['Suma ambos números'], ...(judgeBudget ? { budget: judgeBudget } : {}) } });
  const rounds = [0, 1, 2].map(i => ({ capture: path.join(f.home, `capture-${i}.json`), steps: [turn(`msg_${i}`), ...(i === 0 ? [fakeFix] : [])] }));
  const calls = [];
  const result = await execute(f.store, task.id, { model: 'claude-code/fake', knowledge: false, skills: false, artifacts: path.join(f.home, 'artifacts'),
    binary: [process.execPath, path.join(import.meta.dirname, 'fake-claude.mjs')],
    env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ counter: path.join(f.home, 'counter'), rounds, result: { result: 'Listo' } }) },
    judge: async args => { calls.push(args); const next = verdicts[Math.min(calls.length - 1, verdicts.length - 1)]; return typeof next === 'function' ? next(args) : next; } });
  const prompts = [];
  for (let i = 0; i < 3; i++) prompts.push(await readFile(rounds[i].capture, 'utf8').then(text => JSON.parse(text).prompt, () => null));
  return { f, result, calls, prompts };
}

test('judgeItems añade el ítem tests solo si el parche toca archivos de test', () => {
  const spec = { goal: 'G' };
  assert.equal(judgeItems(spec, ['src/a.mjs', 'README.md']).some(item => item.id === 'tests'), false);
  assert.equal(judgeItems(spec).some(item => item.id === 'tests'), false);
  for (const file of ['test/a.test.mjs', 'src/b.spec.ts', 'tests/c.mjs']) assert.equal(judgeItems(spec, [file]).filter(item => item.id === 'tests').length, 1);
});

test('el judge recibe el ítem tests cuando el parche incluye un test', async t => {
  const f = await fixture(t);
  const seen = [];
  const task = f.store.create({ ...f.spec, scope: ['sum.mjs', 'sum.test.mjs'], judge: {} });
  const script = { steps: [turn('m'), fakeFix, { type: 'tool', tool: 'Write', args: { file_path: 'sum.test.mjs', content: '// test\n' } }], result: { result: 'Listo' } };
  const result = await execute(f.store, task.id, { model: 'claude-code/fake', knowledge: false, skills: false, artifacts: path.join(f.home, 'artifacts'),
    binary: [process.execPath, path.join(import.meta.dirname, 'fake-claude.mjs')], env: { FAKE_CLAUDE_SCRIPT: JSON.stringify(script) },
    judge: async args => { seen.push(args.items.map(item => item.id)); return met(args); } });
  assert.equal(result.status, 'completed', result.reason);
  assert.deepEqual(seen, [['goal', 'tests']]);
});

test('veredicto unmet con margen: otra ronda con los ítems fallidos y su evidencia, luego completa', { timeout: 90000 }, async t => {
  const { f, result, calls, prompts } = await run(t, { maxRepairs: 2, verdicts: [args => unmet(args), met] });
  assert.equal(result.status, 'completed', result.reason);
  assert.equal(calls.length, 2);
  assert.ok(prompts[1].includes('req:1') && prompts[1].includes('EVIDENCIA-FALLO'));
  assert.equal(prompts[1].includes('"id":"goal"'), false, 'solo se entregan los ítems fallidos');
  assert.equal(f.store.run(result.latestRun).judge.passed, true);
});

test('veredicto unverifiable también repara', { timeout: 90000 }, async t => {
  const unverifiable = args => ({ verdicts: args.items.map(({ id }) => ({ id, status: 'unverifiable', evidence: 'sin pruebas' })), summary: '' });
  const { result, calls } = await run(t, { maxRepairs: 1, verdicts: [unverifiable, met] });
  assert.equal(result.status, 'completed', result.reason);
  assert.equal(calls.length, 2);
});

test('sin margen de reparación bloquea con judge_rejected', { timeout: 90000 }, async t => {
  const { result, calls } = await run(t, { maxRepairs: 0, verdicts: [args => unmet(args)] });
  assert.equal(result.status, 'blocked');
  assert.match(result.reason, /judge_rejected:.*req:1/);
  assert.equal(calls.length, 1);
});

test('margen agotado tras reparar bloquea con judge_rejected', { timeout: 90000 }, async t => {
  const { result, calls } = await run(t, { maxRepairs: 1, verdicts: [args => unmet(args)] });
  assert.equal(result.status, 'blocked');
  assert.match(result.reason, /judge_rejected/);
  assert.equal(calls.length, 2);
});

test('veredicto totalmente met no repara ni reinvoca', { timeout: 90000 }, async t => {
  const { result, calls, prompts } = await run(t, { maxRepairs: 2, verdicts: [met] });
  assert.equal(result.status, 'completed', result.reason);
  assert.equal(calls.length, 1);
  assert.equal(prompts[1], null);
});

test('veredicto inválido se reintenta una vez y puede completar', { timeout: 90000 }, async t => {
  const invalid = () => { throw new Error('judge_invalid_verdict: falta el id: goal'); };
  const { result, calls } = await run(t, { maxRepairs: 0, verdicts: [invalid, met] });
  assert.equal(result.status, 'completed', result.reason);
  assert.equal(calls.length, 2);
});

test('dos veredictos inválidos bloquean con judge_invalid_verdict tras un solo reintento', { timeout: 90000 }, async t => {
  const invalid = () => { throw new Error('judge_invalid_verdict: JSON inválido'); };
  const { result, calls } = await run(t, { maxRepairs: 0, verdicts: [invalid] });
  assert.equal(result.status, 'blocked');
  assert.match(result.reason, /judge_invalid_verdict/);
  assert.equal(calls.length, 2);
});

test('el reintento no se hace si el intento inválido agotó el presupuesto de tokens del judge', { timeout: 90000 }, async t => {
  const invalid = () => { throw Object.assign(new Error('judge_invalid_verdict: x'), { spent: 500 }); };
  const { result, calls } = await run(t, { maxRepairs: 0, judgeBudget: { timeoutMs: 60000, maxTurns: 2, maxTokens: 100 }, verdicts: [invalid, met] });
  assert.equal(result.status, 'blocked');
  assert.match(result.reason, /judge_invalid_verdict/);
  assert.equal(calls.length, 1);
});

test('el reintento recibe un presupuesto que no excede el original', { timeout: 90000 }, async t => {
  const invalid = () => { throw Object.assign(new Error('judge_invalid_verdict: x'), { spent: 30 }); };
  const { result, calls } = await run(t, { maxRepairs: 0, judgeBudget: { timeoutMs: 60000, maxTurns: 2, maxTokens: 100 }, verdicts: [invalid, met] });
  assert.equal(result.status, 'completed', result.reason);
  const [first, second] = calls.map(call => call.spec.judge.budget);
  assert.ok(second.timeoutMs <= first.timeoutMs);
  assert.ok(second.maxTokens <= first.maxTokens - 30);
});
