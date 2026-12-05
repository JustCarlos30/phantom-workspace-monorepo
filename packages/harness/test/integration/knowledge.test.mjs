import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from '../helpers.mjs';
import { Knowledge } from '../../src/knowledge.mjs';
import { execute } from '../../src/runtime.mjs';
import { scriptedProvider } from '../../examples/scripted-provider.mjs';

const rule = body => ({ key: 'errors', kind: 'rule', title: 'Errores de proyecto', body, scope: '.' });
const options = (f, mock) => ({ model: 'fixture/fixture-model', provider: mock.config, artifacts: path.join(f.home, 'artifacts'), env: { OPENCODE_DB: path.join(f.home, 'engine.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' } });

test('OpenCode recibe memoria persistida y consulta fuentes vigentes; una edición invalida la cita', { timeout: 90000 }, async t => {
  const f = await fixture(t), k = new Knowledge(path.join(f.home, 'state/knowledge.sqlite'));
  const mock = await scriptedProvider(f.root, 'knowledge'); t.after(mock.close);
  try {
    const memory = await k.add(f.root, rule('No ocultar errores mediante listas vacías.'));
    const task = f.store.create({ ...f.spec, budget: { ...f.spec.budget, maxTurns: 8, maxTools: 10 } });
    const result = await execute(f.store, task.id, options(f, mock));
    assert.equal(result.status, 'completed', result.reason);
    const run = f.store.run(result.latestRun);
    const profile = JSON.parse(await readFile(path.join(run.result.artifacts, 'context.json'), 'utf8'));
    assert.equal(profile.knowledge.memory.rules[0].id, memory.id);
    assert.match(JSON.stringify(mock.requests[0].messages), /No ocultar errores/);
    assert.ok(mock.requests[0].tools.some(t => t.function?.name === 'phantom_context'));
    const events = f.store.events(task.id);
    assert.ok(events.some(e => e.type === 'context.retrieved' && e.data.bytes <= 14000));
    assert.deepEqual(events.filter(e => e.type === 'source.retrieved').map(e => e.data.status), ['current', 'not_found']);
    assert.equal((await k.get(f.root, memory.id)).revision, 1);
  } finally { k.close(); }
});

test('una corrección de norma durante el run impide cerrar con la autoridad anterior', { timeout: 90000 }, async t => {
  const f = await fixture(t), k = new Knowledge(path.join(f.home, 'state/knowledge.sqlite'));
  try {
    const memory = await k.add(f.root, rule('Norma inicial.'));
    const mock = await scriptedProvider(f.root, 'policy-change', () => k.edit(f.root, memory.id, 1, rule('Norma corregida durante el intento.'))); t.after(mock.close);
    const task = f.store.create(f.spec), result = await execute(f.store, task.id, options(f, mock));
    assert.equal(result.status, 'blocked'); assert.match(result.reason, /policy_changed/);
    assert.match(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), /a \+ b/);
    assert.equal((await k.get(f.root, memory.id)).revision, 2);
  } finally { k.close(); }
});
