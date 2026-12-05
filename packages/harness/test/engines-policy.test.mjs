import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fixture, fakeClaude, fakeFix } from './helpers.mjs';
import { execute } from '../src/runtime.mjs';
import { engineDenial } from '../src/policy.mjs';

const cli = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const policy = (root, value) => writeFile(path.join(root, 'phantom.policy.json'), JSON.stringify(value));

test('engineDenial: sin engines no restringe; con engines exige proveedor listado y model explícito', () => {
  assert.equal(engineDenial({ judgeRequired: [] }, ['openai/x', undefined], 'run'), null);
  assert.equal(engineDenial({ judgeRequired: [], engines: ['openai'] }, ['openai/gpt'], 'create'), null);
  assert.match(engineDenial({ judgeRequired: [], engines: ['openai'] }, ['claude-code/sonnet'], 'create'), /^engine_not_enabled: create: el proveedor claude-code/);
  assert.match(engineDenial({ judgeRequired: [], engines: ['openai'] }, [undefined], 'run'), /^engine_not_enabled: run requiere un model explícito/);
  assert.match(engineDenial({ judgeRequired: [], engines: ['openai'] }, ['openai-other/x'], 'run'), /engine_not_enabled/);
});

test('create aplica engines al model, al judge y a los hijos declarados', async t => {
  const { store, spec, root } = await fixture(t);
  await policy(root, { judgeRequired: [], engines: ['openai'] });
  const before = store.list().length;
  assert.throws(() => store.create({ ...spec, model: 'claude-code/sonnet' }), /engine_not_enabled: create/);
  assert.throws(() => store.create({ ...spec, model: 'openai/gpt', judge: { model: 'anthropic/x' } }), /engine_not_enabled: create.*anthropic/);
  assert.throws(() => store.create({ ...spec, lane: 'coordinated', coordination: { children: [{ key: 'a', goal: 'g', scope: spec.scope, checks: spec.checks, model: 'claude-code/haiku' }] } }), /engine_not_enabled/);
  assert.equal(store.list().length, before, 'una denegación no registra la tarea');
  assert.equal(store.create({ ...spec, model: 'openai/gpt' }).contract.model, 'openai/gpt');
  // Sin model declarado, la decisión se toma al iniciar con el modelo efectivo.
  assert.equal(store.create(spec).status, 'ready');
});

test('create sin engines en la política conserva el comportamiento previo', async t => {
  const { store, spec, root } = await fixture(t);
  assert.equal(store.create({ ...spec, model: 'claude-code/sonnet' }).status, 'ready');
  await policy(root, { judgeRequired: [] });
  assert.equal(store.create({ ...spec, model: 'claude-code/sonnet' }).status, 'ready');
  await writeFile(path.join(root, 'phantom.policy.json'), '{');
  assert.throws(() => store.create({ ...spec, model: 'claude-code/sonnet' }), /policy_invalid/);
  assert.equal(store.create(spec).status, 'ready', 'sin modelos declarados create no lee la política');
});

test('CLI create rechaza un model no autorizado por engines', async t => {
  const { spec, root, home } = await fixture(t);
  await policy(root, { judgeRequired: [], engines: ['openai'] });
  const file = path.join(home, 'contract.json');
  await writeFile(file, JSON.stringify({ ...spec, model: 'claude-code/sonnet' }));
  const result = spawnSync(process.execPath, [cli, 'create', file, '--data', path.join(home, 'cli-state')], { encoding: 'utf8' });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /engine_not_enabled/);
});

test('run aplica engines al modelo efectivo antes de iniciar el intento', async t => {
  const f = await fixture(t);
  await policy(f.root, { judgeRequired: [], engines: ['openai'] });
  const task = f.store.create(f.spec);
  const blocked = await execute(f.store, task.id, fakeClaude(f, [fakeFix]));
  assert.equal(blocked.status, 'blocked');
  assert.match(blocked.reason, /^engine_not_enabled: run: el proveedor claude-code/);
  assert.equal(blocked.latestRun, null, 'no se inicia ningún intento');
  await policy(f.root, { judgeRequired: [], engines: ['openai', 'claude-code'] });
  const completed = await execute(f.store, task.id, fakeClaude(f, [fakeFix]));
  assert.equal(completed.status, 'completed', completed.reason);
});

test('run aplica engines también al model declarado del judge', async t => {
  const f = await fixture(t);
  const task = f.store.create({ ...f.spec, judge: { model: 'openai/gpt' } });
  await policy(f.root, { judgeRequired: [], engines: ['claude-code'] });
  const blocked = await execute(f.store, task.id, fakeClaude(f, [fakeFix]));
  assert.equal(blocked.status, 'blocked');
  assert.match(blocked.reason, /engine_not_enabled: run: el proveedor openai/);
});
