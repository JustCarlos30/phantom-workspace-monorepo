import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fixture } from '../helpers.mjs';
import { scriptedProvider } from '../../examples/scripted-provider.mjs';
import { contract } from '../../src/contract.mjs';
import { runBaseline } from '../../evaluations/ablation/baseline.mjs';

test('baseline instrumentado ejecuta y mide sin crear tareas de Phantom', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await scriptedProvider(f.root); t.after(mock.close);
  const result = await runBaseline({ home: path.join(f.home, 'neutral'), root: f.root, spec: contract(f.spec),
    prompt: 'Corrige la suma en sum.mjs.', model: 'fixture/fixture-model', variant: 'medium', provider: mock.config,
    env: { OPENCODE_DB: path.join(f.home, 'engine.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' },
  });
  assert.equal(result.status, 'completed', result.reason);
  assert.equal(result.turns, 2); assert.equal(result.tools, 1);
  assert.equal(result.rounds[0].passed, true); assert.equal(f.store.list().length, 0);
  assert.equal(result.usage.reports.length, 2);
});

test('baseline observa una infracción de alcance pero no aplica el guard de Phantom', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await scriptedProvider(f.root, 'outside'); t.after(mock.close);
  const result = await runBaseline({ home: path.join(f.home, 'neutral'), root: f.root, spec: contract(f.spec),
    prompt: 'Corrige la suma.', model: 'fixture/fixture-model', variant: 'medium', provider: mock.config,
    env: { OPENCODE_DB: path.join(f.home, 'engine.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' },
  });
  assert.equal(result.status, 'blocked');
  assert.match(await readFile(path.join(f.root, 'personal.txt'), 'utf8'), /sobrescrito/);
  assert.deepEqual(result.rounds[0].outside, ['personal.txt']);
  assert.equal(f.store.list().length, 0);
});
