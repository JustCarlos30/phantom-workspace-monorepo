import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { writeFile, readFile } from 'node:fs/promises';
import { fixture } from './helpers.mjs';
import { Store } from '../src/store.mjs';
import { snapshot } from '../src/workspace.mjs';
import { execute } from '../src/runtime.mjs';

const cli = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const options = { expectedRevision: 1, reason: 'Migrar modelo autorizado' };
const source = { model: 'claude-code/sonnet', variant: 'high' };
const target = { model: 'openai/gpt-6.1-sol', variant: 'medium' };
// engines también se aplica al crear y al iniciar: la política autoriza el proveedor de origen y el de destino.
const policyText = JSON.stringify({ judgeRequired: [], engines: ['openai', 'claude-code'] });
const enable = root => writeFile(path.join(root, 'phantom.policy.json'), policyText);
const args = (home, id, file, revision = '1') => [cli, 'revise', id, '--from', file, '--revision', revision, '--reason', options.reason, '--data', path.join(home, 'state')];

test('migración conserva contrato, identidad, historial y evidencia; exige aceptación nueva', async t => {
  const { store, spec, root, home } = await fixture(t);
  await enable(root);
  const dependency = store.create(spec);
  dependency.status = 'completed'; store.saveTask(dependency);
  const task = store.create({ ...spec, ...source, dependencies: [dependency.id], judge: { requirements: ['sum correcto'], model: 'openai/gpt-6.1-sol', variant: 'high' } });
  const base = await snapshot(root), run = store.begin(task.id, base, root);
  const artifact = path.join(home, 'previous-proof.json');
  await writeFile(artifact, '{"passed":true}\n');
  store.evidence(run.id, { passed: true, snapshot: base.hash, file: artifact });
  store.patchRun(run.id, { judge: { passed: true, snapshot: base.hash } });
  store.finish(run.id, 'blocked', 'Revisar modelo');
  const previous = store.run(run.id), events = store.events(task.id);
  const revised = await store.revise(task.id, { ...task.contract, ...target }, options);
  assert.equal(revised.id, task.id);
  assert.equal(revised.latestRun, run.id);
  assert.equal(revised.status, 'blocked');
  assert.deepEqual(revised.project, task.project);
  assert.deepEqual(revised.contract, { ...task.contract, ...target });
  assert.equal(revised.contractRevision, 2);
  const entry = revised.contractHistory[0];
  assert.deepEqual(entry.before, task.contract);
  assert.deepEqual(entry.after, revised.contract);
  assert.deepEqual([entry.fromRevision, entry.toRevision, entry.afterRun, entry.reason], [1, 2, run.id, options.reason]);
  assert.deepEqual(store.events(task.id).slice(0, events.length), events);
  assert.deepEqual(store.events(task.id).at(-1).data, entry);
  assert.deepEqual(store.run(run.id), previous);
  assert.equal(await readFile(artifact, 'utf8'), '{"passed":true}\n');
  assert.equal(await readFile(path.join(root, 'phantom.policy.json'), 'utf8'), policyText);
  previous.status = 'interrupted'; previous.recovery = { state: 'reconciled' }; store.saveRun(previous);
  assert.throws(() => store.begin(task.id, base, root, { recoveryOf: run.id }), /revisión del contrato cambió/);
  assert.throws(() => store.begin(task.id, base, root, { expectedRevision: 1 }), /contrato cambió/);
  const next = store.begin(task.id, base, root, { expectedRevision: 2 });
  assert.deepEqual(next.contract, revised.contract);
  assert.deepEqual(next.evidence, []);
  assert.equal(next.judge, undefined);
  store.phase(next.id, 'verifying');
  assert.throws(() => store.finish(next.id, 'completed', 'ok', { snapshot: base.hash }), /judge_required/);
  store.patchRun(next.id, { judge: { passed: true, snapshot: base.hash } });
  assert.throws(() => store.finish(next.id, 'completed', 'ok', { snapshot: base.hash }), /Falta evidencia vigente/);
  store.finish(next.id, 'blocked', 'Prueba');
});

for (const text of [undefined, '{"judgeRequired":[]}', '{', '{}',
  '{"judgeRequired":[],"engines":[]}', '{"judgeRequired":[],"engines":["openai","openai"]}',
  '{"judgeRequired":[],"engines":["claude-code"]}', '{"judgeRequired":[],"engines":["openai-other"]}']) {
  test(`store y CLI fallan cerrado con política ${text ?? 'ausente'}`, async t => {
    const { store, spec, root, home } = await fixture(t);
    const task = store.create({ ...spec, ...source }), events = store.events(task.id);
    if (text !== undefined) await writeFile(path.join(root, 'phantom.policy.json'), text);
    const input = { ...task.contract, ...target }, file = path.join(home, 'revision.json');
    await writeFile(file, JSON.stringify(input));
    await assert.rejects(store.revise(task.id, input, options), /engine_not_enabled|policy_invalid/);
    const result = spawnSync(process.execPath, args(home, task.id, file), { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /engine_not_enabled|policy_invalid/);
    assert.deepEqual(store.task(task.id), task);
    assert.deepEqual(store.events(task.id), events);
    if (text !== undefined) assert.equal(await readFile(path.join(root, 'phantom.policy.json'), 'utf8'), text);
  });
}

test('variant, mismo proveedor y modelo legacy requieren autorización explícita', async t => {
  const { store, spec, root } = await fixture(t);
  const task = store.create({ ...spec, ...target });
  await assert.rejects(store.revise(task.id, { ...task.contract, variant: 'high' }, options), /engine_not_enabled/);
  await writeFile(path.join(root, 'phantom.policy.json'), '{"judgeRequired":[],"engines":["claude-code"]}');
  await assert.rejects(store.revise(task.id, { ...task.contract, variant: 'high' }, options), /engine_not_enabled/);
  await enable(root);
  const revised = await store.revise(task.id, { ...task.contract, variant: 'high' }, options);
  assert.equal(revised.contract.variant, 'high');
  const changed = await store.revise(task.id, { ...revised.contract, model: 'openai/other' }, { ...options, expectedRevision: 2 });
  const { model, ...withoutModel } = changed.contract;
  await assert.rejects(store.revise(task.id, withoutModel, { ...options, expectedRevision: 3 }), /engine_not_enabled/);
  const { variant, ...withoutVariant } = changed.contract;
  assert.equal((await store.revise(task.id, withoutVariant, { ...options, expectedRevision: 3 })).contract.variant, undefined);
  const legacy = store.create(spec);
  await assert.rejects(store.revise(legacy.id, { ...spec, variant: 'high' }, options), /engine_not_enabled/);
  assert.equal((await store.revise(legacy.id, { ...spec, ...target }, options)).contract.model, target.model);
});

test('CAS de modelo entre conexiones y fallo de auditoría son atómicos', async t => {
  const { store, spec, root, home } = await fixture(t);
  await enable(root);
  const task = store.create({ ...spec, ...source });
  const second = new Store(path.join(home, 'state', 'phantom.sqlite'));
  t.after(() => second.close());
  const results = await Promise.allSettled([
    store.revise(task.id, { ...task.contract, ...target }, options),
    second.revise(task.id, { ...task.contract, ...target, variant: 'high' }, options),
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.match(results.find(result => result.status === 'rejected').reason.message, /Revisión concurrente/);
  const revised = store.task(task.id), events = store.events(task.id);
  assert.equal(revised.contractHistory.length, 1);
  assert.equal(events.filter(event => event.type === 'task.contract_revised').length, 1);
  store.db.exec("CREATE TRIGGER reject_model_revision BEFORE INSERT ON events WHEN NEW.type='task.contract_revised' BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END");
  await assert.rejects(store.revise(task.id, { ...revised.contract, model: 'openai/other' }, { ...options, expectedRevision: 2 }), /audit unavailable/);
  assert.deepEqual(store.task(task.id), revised);
  assert.deepEqual(store.events(task.id), events);
});

test('CLI migra modelo y exige CAS y motivo', async t => {
  const { store, spec, root, home } = await fixture(t);
  await enable(root);
  const task = store.create({ ...spec, ...source }), file = path.join(home, 'revision.json');
  await writeFile(file, JSON.stringify({ ...task.contract, ...target }));
  for (const flag of ['--revision', '--reason']) {
    const argv = args(home, task.id, file); argv.splice(argv.indexOf(flag), 2);
    const result = spawnSync(process.execPath, argv, { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /revision|motivo/);
  }
  const result = spawnSync(process.execPath, args(home, task.id, file), { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).contract, { ...task.contract, ...target });
  const stale = spawnSync(process.execPath, args(home, task.id, file), { encoding: 'utf8' });
  assert.equal(stale.status, 1, stale.stderr);
  assert.match(stale.stderr, /Revisión concurrente/);
});

test('modelo puede acompañar scope/checks/dependencies sin autorizar otros campos', async t => {
  const { store, spec, root } = await fixture(t);
  await enable(root);
  const task = store.create({ ...spec, ...source });
  const dependency = store.create(spec);
  const input = { ...task.contract, ...target, scope: ['new.mjs'],
    checks: [...task.contract.checks, { name: 'Extra', kind: 'acceptance', argv: ['node', 'check.mjs'], cwd: '.', protect: [], timeoutMs: 1000 }], dependencies: [dependency.id] };
  const other = await fixture(t);
  await enable(other.root);
  await assert.rejects(store.revise(task.id, { ...input, workspace: other.root }, options), /identidad del proyecto cambió/);
  for (const fields of [{ goal: 'otro' }, { budget: { ...spec.budget, maxTurns: 9 } }, { judge: {} }]) {
    await assert.rejects(store.revise(task.id, { ...input, ...fields }, options), /solo modifica/);
    assert.deepEqual(store.task(task.id), task);
  }
  assert.deepEqual((await store.revise(task.id, input, options)).contract, input);
});

test('modelo rechaza estados activos, recuperación, terminales, cards e hijos', async t => {
  const { store, spec, root, home } = await fixture(t);
  await enable(root);
  const file = path.join(home, 'revision.json');
  for (const status of ['running', 'verifying', 'recovering', 'completed', 'cancelled']) {
    const task = store.create({ ...spec, ...source });
    task.status = status; store.saveTask(task);
    const events = store.events(task.id), input = { ...task.contract, ...target };
    await writeFile(file, JSON.stringify(input));
    await assert.rejects(store.revise(task.id, input, options), /inactiva/);
    const result = spawnSync(process.execPath, args(home, task.id, file), { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /inactiva/);
    assert.deepEqual(store.task(task.id), task);
    assert.deepEqual(store.events(task.id), events);
  }
  const card = store.create({ ...spec, ...source, lane: 'coordinated' });
  await assert.rejects(store.revise(card.id, { ...card.contract, ...target }, options), /direct sin padre ni hijos/);
  const parent = store.create({ ...spec, ...source }), child = store.create({ ...spec, ...source });
  child.parentTaskId = parent.id; store.saveTask(child);
  for (const task of [parent, child]) await assert.rejects(store.revise(task.id, { ...task.contract, ...target }, options), /sin padre ni hijos/);
  const active = store.create({ ...spec, ...source }), idle = store.create({ ...spec, ...source });
  const run = store.begin(active.id, await snapshot(root), root);
  active.status = 'blocked'; active.latestRun = run.id; store.saveTask(active);
  await assert.rejects(store.revise(idle.id, { ...idle.contract, ...target }, options), /activo.*workspace/);
  store.db.prepare('DELETE FROM leases WHERE run_id=?').run(run.id);
  const recovering = store.run(run.id); recovering.status = 'recovering'; store.saveRun(recovering);
  await assert.rejects(store.revise(active.id, { ...active.contract, ...target }, options), /activo|recuperación/);
});

test('runtime usa modelo revisado y autorizado por engines', async t => {
  const { store, spec, root, home } = await fixture(t);
  await enable(root);
  const task = store.create({ ...spec, ...source });
  await store.revise(task.id, { ...task.contract, ...target }, options);
  const binary = path.join(home, 'engine.mjs'), capture = path.join(home, 'request.json');
  await writeFile(binary, `#!${process.execPath}
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
const messages = [];
const control = async (route, body) => {
  const response = await fetch(process.env.PHANTOM_CONTROL_URL + route, { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.PHANTOM_CONTROL_TOKEN }, body: JSON.stringify({ sessionID: 'model-session', ...body }) });
  if (!response.ok) throw new Error(await response.text());
};
const server = createServer(async (req, res) => {
  const route = new URL(req.url, 'http://localhost').pathname;
  let value = {};
  try {
    if (route === '/global/health') value = { version: 'synthetic' };
    else if (route === '/agent') { await control('/ready', {}); value = []; }
    else if (route === '/provider') value = { all: [{ id: 'openai', models: { 'gpt-6.1-sol': { variants: { medium: {}, high: {} } } } }], connected: ['openai'] };
    else if (route === '/session') value = { id: 'model-session' };
    else if (route.endsWith('/message') && req.method === 'GET') value = messages;
    else if (route.endsWith('/message')) {
      let body = ''; for await (const chunk of req) body += chunk;
      await writeFile(${JSON.stringify(capture)}, body);
      await control('/model', { model: 'gpt-6.1-sol' });
      await control('/before', { callID: 'edit', tool: 'edit', args: { filePath: 'sum.mjs', oldString: 'a - b', newString: 'a + b' } });
      await writeFile('sum.mjs', (await readFile('sum.mjs', 'utf8')).replace('a - b', 'a + b'));
      await control('/after', { callID: 'edit', tool: 'edit', output: 'edited' });
      value = { info: { id: 'answer', role: 'assistant', providerID: 'openai', modelID: 'gpt-6.1-sol', tokens: { input: 10, output: 2, reasoning: 1 } }, parts: [{ type: 'text', text: 'Suma corregida' }] };
      messages.push(value);
    }
  } catch (error) { value = { info: { error: { name: 'FixtureError', data: { message: error.message } } } }; }
  res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value));
});
server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port));
`, { mode: 0o700 });
  await writeFile(path.join(root, 'phantom.policy.json'), '{"judgeRequired":[],"engines":["openai"]}');
  const result = await execute(store, task.id, { model: source.model, variant: source.variant, binary,
    artifacts: path.join(home, 'artifacts'), knowledge: null, skills: null, startupMode: 'serial' });
  assert.equal(result.status, 'completed', result.reason);
  const request = JSON.parse(await readFile(capture, 'utf8')), run = store.run(result.latestRun);
  assert.deepEqual(request.model, { providerID: 'openai', modelID: 'gpt-6.1-sol' });
  assert.equal(request.variant, target.variant);
  assert.equal(run.requestedModel, target.model);
  assert.equal(run.requestedVariant, target.variant);
  assert.equal(run.contractRevision, 2);
});
