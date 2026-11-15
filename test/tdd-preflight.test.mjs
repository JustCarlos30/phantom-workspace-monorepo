import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { coordinationFixture, assertPersonal } from './coordination-helpers.mjs';
import { execute } from '../src/runtime.mjs';
import { executeCoordinated } from '../src/coordination.mjs';
import { check, evaluateCheckBaseline, evaluateCheckGrowth } from '../src/checks.mjs';
import { snapshot } from '../src/workspace.mjs';

const proof = "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('new acceptance', () => assert.equal(2 + 3, 5));\n";
const acceptance = (files, extra = {}) => ({ name: 'TDD acceptance', kind: 'acceptance',
  argv: [process.execPath, '--test', ...files], minNewPassedTests: 1, ...extra });

// Mismo protocolo scripted que examples/scripted-provider.mjs, con una escritura nueva.
async function scriptedWrite(t, root, content = proof) {
  let turn = 0;
  const server = createServer(async (req, res) => {
    for await (const _chunk of req) { /* consumir la petición */ }
    const tool = turn++ === 0;
    const delta = tool ? { role: 'assistant', tool_calls: [{ index: 0, id: 'call_tdd', type: 'function', function: {
      name: 'write', arguments: JSON.stringify({ filePath: path.join(root, 'new.test.mjs'), content }),
    } }] } : { role: 'assistant', content: 'Prueba creada para la verificación de Phantom.' };
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const chunk = (delta, finish_reason = null, extra = {}) => `data: ${JSON.stringify({ id: `fixture-${turn}`, object: 'chat.completion.chunk', created: 1,
      model: 'fixture-model', choices: [{ index: 0, delta, finish_reason }], ...extra })}\n\n`;
    res.write(chunk(delta));
    res.write(chunk({}, tool ? 'tool_calls' : 'stop', { usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } }));
    res.end('data: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return { provider: { fixture: {
    npm: '@ai-sdk/openai-compatible', name: 'TDD fixture', options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' },
    models: { 'fixture-model': { name: 'Fixture', tool_call: true, limit: { context: 32768, output: 2048 }, cost: { input: 0, output: 0 } } },
  } } };
}

const options = f => ({ model: 'fixture/fixture-model', artifacts: path.join(f.home, 'artifacts'), startupMode: 'serial',
  knowledge: false, skills: false, env: { OPENCODE_DB: path.join(f.home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' } });

async function assertTddBaseline(f, task, run, names) {
  const baseline = JSON.parse(await readFile(path.join(run.artifacts, 'baseline-checks.json'), 'utf8'));
  for (const result of baseline) {
    assert.ok(['missing_test_report', 'insufficient_passing_tests'].includes(result.error));
    assert.equal(result.baselinePassedTests, 0);
    assert.equal(result.passed, false, 'la admisión no convierte el baseline en un check aprobado');
  }
  const events = f.store.events(task.id).filter(e => e.type === 'preflight.tdd_baseline');
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].data.checks, names);
}

test('TDD directo admite un archivo de prueba inexistente y exige pruebas nuevas al finalizar', { timeout: 90000 }, async t => {
  const f = await fixture(t), provider = await scriptedWrite(t, f.root);
  const task = f.store.create({ ...f.spec, scope: ['new.test.mjs'], checks: [acceptance(['new.test.mjs'])] });
  const result = await execute(f.store, task.id, { ...options(f), provider });
  assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun);
  await assertTddBaseline(f, task, run, ['TDD acceptance']);
  const final = run.evidence.at(-1).checks[0];
  assert.equal(final.passed, true);
  assert.equal(final.tests.counts.passed, 1);
  assert.equal(final.tests.baselinePassedTests, 0);
  assert.equal(final.tests.minNewPassedTests, 1);
});

test('un archivo inexistente sin minNewPassedTests sigue bloqueando antes del modelo', async t => {
  const f = await fixture(t);
  const task = f.store.create({ ...f.spec, scope: ['new.test.mjs'], checks: [acceptance(['new.test.mjs'], { minNewPassedTests: undefined })] });
  const result = await execute(f.store, task.id, { ...options(f), binary: '/bin/false' });
  assert.equal(result.status, 'blocked');
  assert.match(result.reason, /pruebas suficientes/);
  const run = f.store.run(result.latestRun);
  assert.equal(run.turns, 0); assert.equal(run.sessionId, null);
  assert.equal(f.store.events(task.id).some(e => e.type === 'preflight.tdd_baseline'), false);
});

test('TDD coordinado admite checks del padre sobre archivos aún inexistentes', async t => {
  const f = await coordinationFixture(t);
  const files = ['api.test.mjs', 'client.test.mjs'];
  const task = f.store.create({ ...f.spec, scope: files, checks: [acceptance(files, { minNewPassedTests: 2 })],
    coordination: { ...f.spec.coordination, children: f.spec.coordination.children.map((child, i) => ({ ...child,
      scope: [files[i]], checks: [acceptance([files[i]], { minNewPassedTests: undefined })],
    })) },
  });
  // Ejecutor scripted: checks, worktrees, integración y publicación siguen siendo reales.
  const result = await executeCoordinated(f.store, task.id, { ...options(f), executeChild: async (id, opts) => {
    const child = f.store.task(id), root = child.contract.workspace;
    await opts.delegation.assertAuthority();
    const run = f.store.begin(id, await snapshot(root), root);
    opts.signal.throwIfAborted(); f.store.consume(run.id, 'model'); f.store.consume(run.id, 'tool');
    await writeFile(path.join(root, child.contract.scope[0]), proof);
    const results = [];
    for (const item of child.contract.checks) results.push(await check(root, item, opts.signal));
    const final = await snapshot(root);
    f.store.phase(run.id, 'verifying');
    f.store.evidence(run.id, { passed: results.every(r => r.passed), snapshot: final.hash, checks: results });
    f.store.patchRun(run.id, { usage: { reports: [{ messageId: run.id, cost: 0, tokens: { total: 10 } }] } });
    return f.store.finish(run.id, 'completed', 'Prueba creada y verificada', { snapshot: final.hash, summary: 'Prueba nueva.' });
  } });
  assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun);
  await assertTddBaseline(f, task, run, ['TDD acceptance']);
  assert.equal(run.children.length, 2);
  for (const evidence of run.evidence) {
    assert.equal(evidence.passed, true);
    assert.equal(evidence.checks[0].tests.counts.passed, 2);
    assert.equal(evidence.checks[0].tests.baselinePassedTests, 0);
  }
  for (const file of files) assert.equal(await readFile(path.join(f.root, file), 'utf8'), proof);
  await assertPersonal(assert, f.root);
});

test('la excepción TDD excluye regresiones, mínimos ausentes e informes inválidos', () => {
  for (const error of ['missing_test_report', 'insufficient_passing_tests']) {
    const result = { name: 'baseline', passed: false, error };
    assert.equal(evaluateCheckBaseline(result, { kind: 'acceptance', minNewPassedTests: 1 }).baselinePassedTests, 0);
    for (const spec of [{ kind: 'regression', minNewPassedTests: 1 }, { kind: 'acceptance' }, { kind: 'acceptance', minNewPassedTests: 0 }]) {
      assert.equal(evaluateCheckBaseline(result, spec), result);
    }
  }
  const invalid = { passed: false, error: 'invalid_test_report' };
  assert.equal(evaluateCheckBaseline(invalid, { kind: 'acceptance', minNewPassedTests: 1 }), invalid);
});

test('un baseline TDD no permite filtros vacíos ni crecimiento final insuficiente', async t => {
  const f = await fixture(t);
  const spec = { ...acceptance(['new.test.mjs'], { minNewPassedTests: 2 }), cwd: '.', timeoutMs: 5000 };
  const baseline = [evaluateCheckBaseline(await check(f.root, spec), spec)];
  assert.equal(baseline[0].baselinePassedTests, 0);
  assert.equal(evaluateCheckGrowth(await check(f.root, spec), spec, baseline).passed, false, 'sin archivo final no hay evidencia');
  await writeFile(path.join(f.root, 'new.test.mjs'), proof);
  const insufficient = evaluateCheckGrowth(await check(f.root, spec), spec, baseline);
  assert.equal(insufficient.passed, false); assert.equal(insufficient.error, 'insufficient_new_tests');
  const filtered = { ...spec, argv: [process.execPath, '--test', '--test-name-pattern=absent', 'new.test.mjs'] };
  const emptyBaseline = [evaluateCheckBaseline(await check(f.root, filtered), filtered)];
  assert.equal(emptyBaseline[0].error, 'insufficient_passing_tests');
  assert.equal(emptyBaseline[0].baselinePassedTests, 0);
  const emptyFinal = evaluateCheckGrowth(await check(f.root, filtered), filtered, emptyBaseline);
  assert.equal(emptyFinal.passed, false); assert.equal(emptyFinal.error, 'insufficient_passing_tests');
  await writeFile(path.join(f.root, 'new.test.mjs'), proof + "test('second new acceptance', () => {});\n");
  const enough = evaluateCheckGrowth(await check(f.root, spec), spec, baseline);
  assert.equal(enough.passed, true); assert.equal(enough.tests.counts.passed, 2);
});
