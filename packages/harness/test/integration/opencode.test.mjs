import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, access } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fixture } from '../helpers.mjs';
import { execute, converse } from '../../src/runtime.mjs';
import { scriptedProvider } from '../../examples/scripted-provider.mjs';
import { economyPolicy } from '../../src/communication.mjs';
import { coordinationFixture } from '../coordination-helpers.mjs';
import { coordinationProvider } from '../../examples/coordinated-provider.mjs';

// OpenCode real; el proveedor local es determinista y no realiza llamadas comerciales.
async function provider(t, root, mode = 'fix', onWaiting) {
  const mock = await scriptedProvider(root, mode, onWaiting);
  t.after(mock.close);
  return mock;
}

function options(f, mock) {
  return { model: 'fixture/fixture-model', provider: mock.config, artifacts: path.join(f.home, 'artifacts'), env: { OPENCODE_DB: path.join(f.home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' } };
}

for (const command of ['do', 'run']) {
  for (const variant of [undefined, 'medium']) {
    test(`CLI ${command} transmite ${variant ?? 'sin variante impuesta (OpenCode: la del modelo)'} a OpenCode real`, { timeout: 90000 }, async t => {
      const f = await fixture(t), mock = await provider(t, f.root);
      const config = path.join(f.home, 'provider.json');
      await writeFile(config, JSON.stringify(mock.config));
      const args = command === 'do'
        ? ['do', f.spec.goal, '--workspace', f.root, '--scope', 'sum.mjs', '--check', JSON.stringify(f.spec.checks[0].argv), '--protect', 'check.mjs']
        : ['run', f.store.create(f.spec).id];
      const { stdout } = await promisify(execFile)(process.execPath, [
        fileURLToPath(new URL('../../bin/phantom.mjs', import.meta.url)), ...args,
        '--model', 'fixture/fixture-model', '--provider-config', config,
        '--data', path.dirname(f.store.file), '--json', ...(variant ? ['--variant', variant] : []),
      ], { env: { ...process.env, ...options(f, mock).env }, timeout: 80000 });
      const { task, run } = JSON.parse(stdout);
      assert.equal(task.status, 'completed', task.reason);
      assert.equal(run.requestedVariant, variant ?? null);
      const messages = JSON.parse(await readFile(path.join(run.result.artifacts, 'messages-0.json'), 'utf8'));
      assert.equal(messages.find(m => m.info.role === 'user').info.model.variant, variant);
      assert.ok(JSON.stringify(mock.requests[0].messages).includes(economyPolicy()));
    });
  }
}

for (const command of ['inspect', 'run']) {
  for (const variant of [undefined, 'medium']) {
    test(`CLI ${command} sobre inspect conserva ${variant ?? 'la variante omitida'}`, { timeout: 90000 }, async t => {
      const f = await fixture(t), mock = await provider(t, f.root, 'conversation');
      const config = path.join(f.home, 'provider.json');
      await writeFile(config, JSON.stringify(mock.config));
      const args = command === 'inspect'
        ? ['inspect', 'Revisar la suma sin modificar archivos', '--workspace', f.root]
        : ['run', f.store.create({ ...f.spec, lane: 'inspect', scope: [], checks: [] }).id];
      const { stdout } = await promisify(execFile)(process.execPath, [
        fileURLToPath(new URL('../../bin/phantom.mjs', import.meta.url)), ...args,
        '--model', 'fixture/fixture-model', '--provider-config', config,
        '--data', path.dirname(f.store.file), '--json', ...(variant ? ['--variant', variant] : []),
      ], { env: { ...process.env, ...options(f, mock).env }, timeout: 80000 });
      const { task, run } = JSON.parse(stdout);
      assert.equal(task.status, 'completed', task.reason);
      assert.equal(run.requestedVariant, variant ?? null);
      const messages = JSON.parse(await readFile(path.join(run.result.artifacts, 'messages-0.json'), 'utf8'));
      assert.equal(messages.find(m => m.info.role === 'user').info.model.variant, variant);
      assert.ok(JSON.stringify(mock.requests[0].messages).includes(economyPolicy()));
      assert.match(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), /a - b/);
    });
  }
}

for (const variant of [undefined, 'medium']) {
  test(`CLI run coordinated conserva ${variant ?? 'la variante omitida'} en sus hijos`, { timeout: 120000 }, async t => {
    const f = await coordinationFixture(t), mock = await coordinationProvider();
    t.after(mock.close);
    const config = path.join(f.home, 'provider.json');
    await writeFile(config, JSON.stringify(mock.config));
    const task = f.store.create(f.spec);
    const { stdout } = await promisify(execFile)(process.execPath, [
      fileURLToPath(new URL('../../bin/phantom.mjs', import.meta.url)), 'run', task.id,
      '--model', 'fixture/fixture-model', '--provider-config', config,
      '--data', path.dirname(f.store.file), '--json', ...(variant ? ['--variant', variant] : []),
    ], { env: { ...process.env, ...options(f, mock).env }, timeout: 110000 });
    const result = JSON.parse(stdout);
    assert.equal(result.task.status, 'completed', result.task.reason);
    assert.deepEqual(mock.errors, []);
    assert.equal(result.run.requestedVariant, variant ?? null);
    assert.equal(result.run.children.length, 2);
    for (const link of result.run.children) {
      const child = f.store.task(link.taskId), run = f.store.run(child.latestRun);
      assert.equal(run.requestedVariant, variant ?? null);
      const messages = JSON.parse(await readFile(path.join(run.result.artifacts, 'messages-0.json'), 'utf8'));
      assert.equal(messages.find(m => m.info.role === 'user').info.model.variant, variant);
    }
    assert.equal(mock.requests.filter(r => r.first).length, 2);
    for (const request of mock.requests.filter(r => r.first)) {
      assert.ok(JSON.stringify(request.body.messages).includes(economyPolicy()));
    }
  });
}

test('OpenCode real ejecuta una edición acotada; Phantom verifica y cierra con evidencia', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await provider(t, f.root);
  const task = f.store.create(f.spec);
  const result = await execute(f.store, task.id, { ...options(f, mock), variant: 'medium' });
  assert.equal(result.status, 'completed', result.reason);
  assert.equal(await readFile(path.join(f.root, 'personal.txt'), 'utf8'), 'Trabajo previo de Carlos\n');
  const run = f.store.run(result.latestRun);
  assert.equal(run.requestedVariant, 'medium');
  const messages = JSON.parse(await readFile(path.join(run.result.artifacts, 'messages-0.json'), 'utf8'));
  assert.equal(messages.find(m => m.info.role === 'user').info.model.variant, 'medium');
  assert.equal(run.evidence.at(-1).passed, true);
  assert.equal(run.result.snapshot, run.evidence.at(-1).snapshot);
  assert.ok(f.store.events(task.id).some(e => e.type === 'action.intended'));
  assert.ok(f.store.events(task.id).some(e => e.type === 'action.observed'));
  assert.ok(run.usage.reports.length > 0);
  const patch = await readFile(run.evidence.at(-1).patch, 'utf8');
  assert.match(patch, /a - b/); assert.match(patch, /a \+ b/); assert.doesNotMatch(patch, /personal\.txt/);
});

test('el perfil gestionado arranca offline sin instalar dependencias ni omitir el guard', { timeout: 45000 }, async t => {
  const f = await fixture(t), mock = await provider(t, f.root);
  const task = f.store.create(f.spec);
  const opts = options(f, mock);
  const result = await execute(f.store, task.id, { ...opts, env: { ...opts.env,
    HOME: f.home, XDG_DATA_HOME: f.home, XDG_STATE_HOME: f.home, XDG_CACHE_HOME: f.home,
    npm_config_registry: 'http://127.0.0.1:1', npm_config_offline: 'true',
  } });
  assert.equal(result.status, 'completed', result.reason);
  assert.ok(f.store.events(task.id).some(e => e.type === 'action.intended'));
  assert.equal(f.store.run(result.latestRun).evidence.at(-1).passed, true);
});

test('un modelo que dice listo con una comprobación fallida deja la tarea bloqueada', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await provider(t, f.root, 'fail');
  const task = f.store.create(f.spec);
  const result = await execute(f.store, task.id, options(f, mock));
  assert.equal(result.status, 'blocked');
  assert.match(result.reason, /Verificación fallida/);
  assert.equal(f.store.run(result.latestRun).evidence.at(-1).passed, false);
});

test('el guard rechaza una edición fuera del mandato antes de afectar el trabajo previo', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await provider(t, f.root, 'outside');
  const task = f.store.create(f.spec);
  const result = await execute(f.store, task.id, options(f, mock));
  assert.equal(result.status, 'blocked');
  assert.equal(await readFile(path.join(f.root, 'personal.txt'), 'utf8'), 'Trabajo previo de Carlos\n');
  assert.ok(f.store.events(task.id).some(e => e.type === 'control.rejected'));
});

test('conversar con OpenCode devuelve texto sin crear tareas ni cards', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await provider(t, f.root, 'conversation');
  const result = await converse({ ...options(f, mock), workspace: f.root, text: '¿Qué pasaría si cambiamos la suma?' });
  assert.ok(result.text.length); assert.equal(f.store.list().length, 0);
  assert.ok(!JSON.stringify(mock.requests[0].messages).includes(economyPolicy()));
  assert.match(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), /a - b/);
});

test('una reparación acotada conserva la evidencia fallida y vuelve a verificar el nuevo artefacto', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await provider(t, f.root, 'repair');
  const task = f.store.create({ ...f.spec, budget: { ...f.spec.budget, maxRepairs: 1, maxTurns: 6 } });
  const result = await execute(f.store, task.id, options(f, mock));
  assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun);
  assert.deepEqual(run.evidence.map(e => e.passed), [false, true]);
  assert.notEqual(run.evidence[0].snapshot, run.evidence[1].snapshot);
});

test('cancelar después del efecto termina el intento, conserva el parche y no declara éxito', { timeout: 90000 }, async t => {
  const f = await fixture(t), abort = new AbortController();
  const mock = await provider(t, f.root, 'wait', () => abort.abort(new Error('cancelación de prueba')));
  const task = f.store.create(f.spec);
  const result = await execute(f.store, task.id, { ...options(f, mock), signal: abort.signal });
  assert.equal(result.status, 'cancelled');
  assert.match(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), /a \+ b/);
  assert.equal(f.store.run(result.latestRun).status, 'cancelled');
  assert.equal(f.store.events(task.id).at(-1).type, 'task.cancelled');
});

test('OpenCode real ejecuta Bash exacto autorizado y el gate deniega una cadena añadida antes del efecto', { timeout: 90000 }, async t => {
  const f = await fixture(t), mock = await provider(t, f.root, 'shell');
  const task = f.store.create({ ...f.spec, shell: { commands: ['git status --short'] }, budget: { ...f.spec.budget, maxTurns: 6 } });
  const result = await execute(f.store, task.id, options(f, mock));
  assert.equal(result.status, 'completed', result.reason);
  const events = f.store.events(task.id);
  const intended = events.filter(e => e.type === 'action.intended' && e.data.tool === 'bash');
  assert.equal(intended.length, 1);
  assert.equal(intended[0].data.args.command, 'git status --short');
  const observed = events.find(e => e.type === 'action.observed' && e.data.callID === intended[0].data.callID);
  assert.ok(observed, 'Bash autorizado debe llegar al hook posterior');
  assert.match(observed.data.output, /sum\.mjs/);
  assert.ok(events.some(e => e.type === 'control.rejected' && /coincidencia exacta/.test(e.data.reason)));
  await assert.rejects(access(path.join(f.root, 'denied.txt')), { code: 'ENOENT' });
  assert.equal(f.store.run(result.latestRun).tools, 2, 'solo Bash autorizado y edit consumen herramientas');
  assert.equal(f.store.run(result.latestRun).evidence.at(-1).passed, true);
});
