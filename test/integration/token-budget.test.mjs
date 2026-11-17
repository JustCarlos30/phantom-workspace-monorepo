import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fixture } from '../helpers.mjs';
import { execute } from '../../src/runtime.mjs';
import { scriptedProvider } from '../../examples/scripted-provider.mjs';

test('OpenCode real completa dos turnos con presupuesto de tokens suficiente', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await scriptedProvider(f.root, 'fix');
  t.after(mock.close);
  const spec = { ...f.spec, budget: { ...f.spec.budget, maxTokens: 100000 } };
  const task = await execute(f.store, f.store.create(spec).id, {
    model: 'fixture/fixture-model', variant: 'low', provider: mock.config,
    artifacts: path.join(f.home, 'artifacts'),
    env: { OPENCODE_DB: path.join(f.home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' },
  });
  const run = f.store.run(task.latestRun);
  assert.equal(task.status, 'completed', task.reason);
  assert.equal(run.turns, 2);
  assert.equal(run.tokensSpent, 120);
});

test('OpenCode real bloquea el segundo turno al agotar tokens', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await scriptedProvider(f.root, 'fix');
  t.after(mock.close);
  const spec = { ...f.spec, budget: { ...f.spec.budget, maxTokens: 50 } };
  const task = await execute(f.store, f.store.create(spec).id, {
    model: 'fixture/fixture-model', variant: 'low', provider: mock.config,
    artifacts: path.join(f.home, 'artifacts'),
    env: { OPENCODE_DB: path.join(f.home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' },
  });
  const run = f.store.run(task.latestRun);
  assert.equal(task.status, 'blocked');
  assert.match(task.reason, /Presupuesto de tokens agotado/);
  assert.equal(run.turns, 1);
});

test('OpenCode real prioriza model y variant del contrato', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await scriptedProvider(f.root, 'fix');
  t.after(mock.close);
  const spec = { ...f.spec, model: 'fixture/fixture-model', variant: 'high' };
  const task = await execute(f.store, f.store.create(spec).id, {
    model: 'otro/modelo-cli', variant: 'low', provider: mock.config,
    artifacts: path.join(f.home, 'artifacts'),
    env: { OPENCODE_DB: path.join(f.home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' },
  });
  const run = f.store.run(task.latestRun);
  assert.equal(task.status, 'completed', task.reason);
  assert.equal(run.requestedModel, 'fixture/fixture-model');
  assert.equal(run.requestedVariant, 'high');
});
