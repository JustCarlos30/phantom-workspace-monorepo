import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from '../helpers.mjs';
import { execute } from '../../src/runtime.mjs';
import { scriptedProvider } from '../../examples/scripted-provider.mjs';

const met = ({ items }) => ({ verdicts: items.map(({ id }) => ({ id, status: 'met', evidence: 'sum.mjs:1 suma ambos números.' })), summary: 'Cumple.' });

test('OpenCode real completa direct con judge y acredita objetivo y requisitos', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await scriptedProvider(f.root, 'fix');
  t.after(mock.close);
  const spec = { ...f.spec, judge: { requirements: ['Suma ambos números', 'Conserva la exportación'] } };
  const task = await execute(f.store, f.store.create(spec).id, {
    model: 'fixture/fixture-model', variant: 'low', provider: mock.config,
    artifacts: path.join(f.home, 'artifacts'),
    env: { OPENCODE_DB: path.join(f.home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' },
    judge: async args => met(args),
  });
  const run = f.store.run(task.latestRun);
  assert.equal(task.status, 'completed', task.reason);
  assert.equal(run.judge.passed, true);
  assert.deepEqual(run.judge.verdicts.map(({ id }) => id), ['goal', 'req:1', 'req:2']);
});

test('OpenCode real bloquea direct cuando judge rechaza un requisito', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await scriptedProvider(f.root, 'fix');
  t.after(mock.close);
  const spec = { ...f.spec, judge: { requirements: ['Requisito pendiente'] } };
  const task = await execute(f.store, f.store.create(spec).id, {
    model: 'fixture/fixture-model', variant: 'low', provider: mock.config,
    artifacts: path.join(f.home, 'artifacts'),
    env: { OPENCODE_DB: path.join(f.home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' },
    judge: async args => {
      const result = met(args);
      result.verdicts[1].status = 'unmet';
      return result;
    },
  });
  assert.equal(task.status, 'blocked');
  assert.match(task.reason, /judge_rejected:.*req:1/);
});

test('OpenCode real bloquea direct cuando judge lanza un error', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await scriptedProvider(f.root, 'fix');
  t.after(mock.close);
  const spec = { ...f.spec, judge: {} };
  const task = await execute(f.store, f.store.create(spec).id, {
    model: 'fixture/fixture-model', variant: 'low', provider: mock.config,
    artifacts: path.join(f.home, 'artifacts'),
    env: { OPENCODE_DB: path.join(f.home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' },
    judge: async () => { throw new Error('boom'); },
  });
  assert.equal(task.status, 'blocked');
  assert.match(task.reason, /judge_failed: boom/);
});

test('OpenCode real bloquea direct si judge modifica el workspace', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await scriptedProvider(f.root, 'fix');
  t.after(mock.close);
  const spec = { ...f.spec, judge: {} };
  const task = await execute(f.store, f.store.create(spec).id, {
    model: 'fixture/fixture-model', variant: 'low', provider: mock.config,
    artifacts: path.join(f.home, 'artifacts'),
    env: { OPENCODE_DB: path.join(f.home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' },
    judge: async args => {
      await writeFile(path.join(args.root, 'sum.mjs'), 'export const sum = () => 0;\n');
      return met(args);
    },
  });
  assert.equal(task.status, 'blocked');
  assert.match(task.reason, /judge_modified_workspace/);
});

test('OpenCode real completa direct sin judge y nunca invoca el inyectado', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await scriptedProvider(f.root, 'fix');
  t.after(mock.close);
  let calls = 0;
  const task = await execute(f.store, f.store.create(f.spec).id, {
    model: 'fixture/fixture-model', variant: 'low', provider: mock.config,
    artifacts: path.join(f.home, 'artifacts'),
    env: { OPENCODE_DB: path.join(f.home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' },
    judge: async args => { calls++; return met(args); },
  });
  assert.equal(task.status, 'completed', task.reason);
  assert.equal(calls, 0);
  assert.equal(f.store.run(task.latestRun).judge, undefined);
});
