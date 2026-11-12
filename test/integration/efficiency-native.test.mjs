import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from '../helpers.mjs';
import { scriptedProvider } from '../../examples/scripted-provider.mjs';
import { runNative } from '../../evaluations/efficiency/native.mjs';

test('baseline limpio usa OpenCode --pure sin plugin, skills ni MCP de Phantom', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await scriptedProvider(f.root); t.after(mock.close);
  await writeFile(path.join(f.root, 'opencode.json'), JSON.stringify({ plugin: ['./missing-plugin.mjs'], instructions: ['INJECT.md'], mcp: { foreign: { type: 'local', command: ['false'], enabled: true } } }));
  await writeFile(path.join(f.root, 'INJECT.md'), 'MUST_NOT_INJECT_CONTEXT');
  const result = await runNative({ root: f.root, home: path.join(f.home, 'native'), prompt: 'Corrige la suma.', model: 'fixture/fixture-model', variant: 'medium', budget: f.spec.budget, provider: mock.config,
    env: { OPENCODE_DISABLE_MODELS_FETCH: '1', OPENCODE_CONFIG_CONTENT: '{"plugin":["missing"]}', PHANTOM_CONTROL_URL: 'http://127.0.0.1:1' } });
  assert.equal(result.status, 'finished', result.reason);
  assert.deepEqual(result.configuration.plugins, []); assert.deepEqual(result.configuration.mcp, []); assert.deepEqual(result.configuration.connectedMcp, []);
  assert.deepEqual(result.configuration.instructions, []); assert.equal(result.configuration.pureFlag, true);
  assert.equal(result.metrics.assistantMessages, 2); assert.equal(result.metrics.toolCalls, 1);
  assert.equal(mock.requests.length, 2);
  for (const body of mock.requests) {
    assert.equal((body.tools ?? []).some(tool => /^phantom|skill|task|bash/.test(tool.function?.name ?? '')), false);
    assert.equal(JSON.stringify(body.messages).includes('MUST_NOT_INJECT_CONTEXT'), false);
  }
  assert.match(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), /a \+ b/);
  assert.equal(f.store.list().length, 0);
  assert.throws(() => process.kill(result.enginePid, 0), error => error.code === 'ESRCH');
});

test('cancelar la medición nativa termina su motor y conserva el consumo disponible', { timeout: 90000 }, async t => {
  const f = await fixture(t), abort = new AbortController();
  const mock = await scriptedProvider(f.root, 'wait', () => abort.abort(new Error('Prueba cancelada'))); t.after(mock.close);
  const result = await runNative({ root: f.root, home: path.join(f.home, 'native'), prompt: 'Corrige la suma.', model: 'fixture/fixture-model', budget: f.spec.budget, provider: mock.config, signal: abort.signal, env: { OPENCODE_DISABLE_MODELS_FETCH: '1' } });
  assert.equal(result.status, 'cancelled'); assert.ok(result.usage.reports.length > 0);
  assert.throws(() => process.kill(result.enginePid, 0), error => error.code === 'ESRCH');
});
