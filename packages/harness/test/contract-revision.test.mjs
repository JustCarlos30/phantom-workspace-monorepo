import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, writeFile, readFile, lstat, symlink, link, readdir } from 'node:fs/promises';
import { fixture } from './helpers.mjs';
import { Store } from '../src/store.mjs';
import { contract, lintContract } from '../src/contract.mjs';
import { bootstrapParents, snapshot } from '../src/workspace.mjs';
import { authorize, startGate } from '../src/gate.mjs';

const cli = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const options = { expectedRevision: 1, reason: 'Corregir contrato autorizado' };
const cliArgs = (home, id, file, revision = '1') => [cli, 'revise', id, '--from', file, '--revision', revision, '--reason', options.reason, '--data', path.join(home, 'state')];
const absent = file => assert.rejects(lstat(file), { code: 'ENOENT' });

test('revise conserva ID, intentos, eventos y bytes de evidencia; exige aceptación nueva', async t => {
  const { store, spec, root, home } = await fixture(t);
  const task = store.create(spec), before = await snapshot(root);
  const run = store.begin(task.id, before, root);
  const artifact = path.join(home, 'proof.json');
  await writeFile(artifact, '{"passed":true}\n');
  store.evidence(run.id, { passed: true, snapshot: before.hash, file: artifact });
  store.finish(run.id, 'blocked', 'Contrato insuficiente');
  const oldRun = store.run(run.id), events = store.events(task.id);
  const input = { ...spec, scope: ['sum.mjs', 'new/deep/file.mjs'], checks: [...spec.checks, { name: 'Nuevo', argv: ['node', 'new-check.mjs'], timeoutMs: 1000 }] };
  const revised = await store.revise(task.id, input, options);
  assert.equal(revised.id, task.id);
  assert.equal(revised.latestRun, run.id);
  assert.equal(revised.status, 'blocked');
  assert.equal(revised.contractRevision, 2);
  assert.deepEqual(revised.contractHistory[0].before, task.contract);
  assert.deepEqual(revised.contractHistory[0].after, contract(input));
  assert.equal(revised.contractHistory[0].reason, options.reason);
  assert.deepEqual(store.run(run.id), oldRun);
  assert.equal(await readFile(artifact, 'utf8'), '{"passed":true}\n');
  assert.deepEqual(store.events(task.id).slice(0, events.length), events);
  assert.equal(store.events(task.id).at(-1).type, 'task.contract_revised');
  await absent(path.join(root, 'new'));
  const next = store.begin(task.id, before, root, { expectedRevision: 2 });
  assert.equal(next.contractRevision, 2);
  assert.deepEqual(next.contract, revised.contract);
  assert.deepEqual(next.evidence, []);
  store.phase(next.id, 'verifying');
  assert.throws(() => store.finish(next.id, 'completed', 'ok', { snapshot: before.hash }), /Falta evidencia vigente/);
  store.finish(next.id, 'blocked', 'Prueba');
});

test('revise exige revisión y motivo; rechazos no alteran documentos ni eventos', async t => {
  const { store, spec } = await fixture(t);
  const task = store.create(spec), events = store.events(task.id);
  const input = { ...spec, scope: ['other.mjs'] };
  for (const opts of [{ reason: 'x' }, { ...options, expectedRevision: 0 }, { ...options, expectedRevision: 2 }, { ...options, reason: ' ' }]) {
    await assert.rejects(store.revise(task.id, input, opts), /revisión|Revisión|motivo/);
  }
  await assert.rejects(store.revise(task.id, spec, options), /no contiene cambios/);
  for (const fields of [{ goal: 'otro' }, { lane: 'inspect', scope: [], checks: [] }, { budget: { ...spec.budget, maxTurns: 9 } }, { judge: { requirements: ['nuevo'] } }]) {
    await assert.rejects(store.revise(task.id, { ...input, ...fields }, options), /solo modifica/);
  }
  assert.deepEqual(store.task(task.id), task);
  assert.deepEqual(store.events(task.id), events);
});

test('revise y CLI rechazan running, verifying, recovering y tareas terminales', async t => {
  const { store, spec, root, home } = await fixture(t);
  const file = path.join(home, 'revision.json');
  await writeFile(file, JSON.stringify({ ...spec, scope: ['new/file.mjs'] }));
  for (const status of ['running', 'verifying', 'recovering', 'completed', 'cancelled']) {
    const task = store.create(spec);
    task.status = status; store.saveTask(task);
    const original = store.task(task.id), events = store.events(task.id);
    await assert.rejects(store.revise(task.id, { ...spec, scope: ['new/file.mjs'] }, options), /inactiva/);
    const result = spawnSync(process.execPath, cliArgs(home, task.id, file), { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /inactiva/);
    assert.deepEqual(store.task(task.id), original);
    assert.deepEqual(store.events(task.id), events);
  }
  const task = store.create(spec), run = store.begin(task.id, await snapshot(root), root);
  task.status = 'blocked'; task.latestRun = run.id; store.saveTask(task);
  await assert.rejects(store.revise(task.id, { ...spec, scope: ['other.mjs'] }, options), /activo|recuperación/);
});

test('revise rechaza cards, hijos y tareas con hijos', async t => {
  const { store, spec } = await fixture(t);
  const card = store.create({ ...spec, lane: 'coordinated' });
  await assert.rejects(store.revise(card.id, { ...spec, lane: 'coordinated', scope: ['other.mjs'] }, options), /direct sin padre ni hijos/);
  const parent = store.create(spec), child = store.create(spec);
  child.parentTaskId = parent.id; store.saveTask(child);
  for (const task of [parent, child]) await assert.rejects(store.revise(task.id, { ...spec, scope: ['other.mjs'] }, options), /sin padre ni hijos/);
});

test('dependencias desconocidas y ciclos se rechazan transaccionalmente', async t => {
  const { store, spec } = await fixture(t);
  const a = store.create(spec), b = store.create({ ...spec, dependencies: [a.id] });
  const c = store.create({ ...spec, dependencies: [b.id] });
  for (const dependencies of [['task_unknown'], [a.id], [b.id], [c.id]]) {
    await assert.rejects(store.revise(a.id, { ...spec, dependencies }, options), /desconocida|Ciclo/);
    assert.deepEqual(store.task(a.id), a);
    assert.equal(store.events(a.id).length, 1);
  }
  const revised = await store.revise(c.id, { ...spec, dependencies: [a.id] }, options);
  assert.deepEqual(revised.contract.dependencies, [a.id]);
});

test('CAS entre conexiones y amend invalida una revisión previamente leída', async t => {
  const { store, spec, home } = await fixture(t);
  const second = new Store(path.join(home, 'state', 'phantom.sqlite'));
  t.after(() => second.close());
  const task = store.create(spec);
  const results = await Promise.allSettled([
    store.revise(task.id, { ...spec, scope: ['a.mjs'] }, options),
    second.revise(task.id, { ...spec, scope: ['b.mjs'] }, options),
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.match(results.find(result => result.status === 'rejected').reason.message, /Revisión concurrente/);
  assert.equal(store.task(task.id).contractHistory.length, 1);
  assert.equal(store.events(task.id).filter(event => event.type === 'task.contract_revised').length, 1);
  store.amendBudget(task.id, { maxTokens: 1000, reason: 'Presupuesto' });
  await assert.rejects(second.revise(task.id, { ...spec, scope: ['c.mjs'] }, { ...options, expectedRevision: 2 }), /Revisión concurrente/);
});

test('fallo al auditar revierte contrato e historial en la misma transacción', async t => {
  const { store, spec } = await fixture(t);
  const task = store.create(spec), events = store.events(task.id);
  store.db.exec("CREATE TRIGGER reject_revision BEFORE INSERT ON events WHEN NEW.type='task.contract_revised' BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END");
  await assert.rejects(store.revise(task.id, { ...spec, scope: ['new/file.mjs'] }, options), /audit unavailable/);
  assert.deepEqual(store.task(task.id), task);
  assert.deepEqual(store.events(task.id), events);
});

test('lease activo de otra tarea en el workspace impide revisar', async t => {
  const { store, spec, root } = await fixture(t);
  const active = store.create(spec), ready = store.create(spec);
  const run = store.begin(active.id, await snapshot(root), root);
  await assert.rejects(store.revise(ready.id, { ...spec, scope: ['new/file.mjs'] }, options), /activo.*workspace/);
  assert.deepEqual(store.task(ready.id), ready);
  store.finish(run.id, 'blocked', 'Fin');
  assert.equal((await store.revise(ready.id, { ...spec, scope: ['new/file.mjs'] }, options)).contractRevision, 2);
});

test('CLI revise concurrente tiene un ganador y exige --revision y --reason', async t => {
  const { store, spec, home, root } = await fixture(t);
  const task = store.create(spec), file = path.join(home, 'revision.json');
  await writeFile(file, JSON.stringify({ ...spec, scope: ['new/a.mjs'] }));
  for (const flag of ['--revision', '--reason']) {
    const args = cliArgs(home, task.id, file), index = args.indexOf(flag);
    args.splice(index, 2);
    const result = spawnSync(process.execPath, args, { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /revision|motivo/);
  }
  const invoke = () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, cliArgs(home, task.id, file));
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject); child.on('close', status => resolve({ status, stdout, stderr }));
  });
  const results = await Promise.all([invoke(), invoke()]);
  assert.deepEqual(results.map(result => result.status).sort(), [0, 1]);
  assert.equal(JSON.parse(results.find(result => result.status === 0).stdout).contractRevision, 2);
  assert.match(results.find(result => result.status === 1).stderr, /Revisión concurrente/);
  await absent(path.join(root, 'new'));
});

test('legacy es revisión 1 y verify no reutiliza aceptación del contrato previo', async t => {
  const { store, spec, root } = await fixture(t);
  const task = store.create(spec);
  delete task.contractRevision; store.saveTask(task);
  const base = await snapshot(root), run = store.begin(task.id, base, root);
  store.finish(run.id, 'blocked', 'Recuperado');
  const previous = store.run(run.id);
  previous.status = 'interrupted'; previous.recovery = { state: 'reconciled' }; store.saveRun(previous);
  await store.revise(task.id, { ...spec, scope: ['new.mjs'] }, options);
  assert.throws(() => store.begin(task.id, base, root, { recoveryOf: run.id }), /revisión del contrato cambió/);
  assert.throws(() => store.begin(task.id, base, root, { expectedRevision: 1 }), /contrato cambió/);
  assert.equal(store.task(task.id).status, 'blocked');
});

test('validación completa de revisión rechaza escapes, protegidos, enlaces, directorios y política inválida', async t => {
  const { store, spec, root, home } = await fixture(t);
  const task = store.create(spec);
  await mkdir(path.join(root, 'dir'));
  await symlink(home, path.join(root, 'link'));
  await symlink('missing', path.join(root, 'dangling'));
  await link(path.join(root, 'sum.mjs'), path.join(root, 'hard.mjs'));
  for (const scope of [['../escape'], ['/tmp/escape'], ['.git/config'], ['.phantom/x'], ['AGENTS.md'], ['new/phantom.policy.json'], ['phantom.models.json'], ['new/phantom.models.json'], ['check.mjs'], ['check.mjs/child'], ['link/new/x'], ['dangling/a'], ['hard.mjs'], ['dir'], ['sum.mjs/child'], ['new', 'new/a']]) {
    await assert.rejects(store.revise(task.id, { ...spec, scope }, options));
    assert.deepEqual(store.task(task.id), task);
  }
  await assert.rejects(store.revise(task.id, { ...spec, checks: [{ name: 'external', argv: ['node', '/tmp/outside.mjs'] }] }, options), /fuera del workspace/);
  await writeFile(path.join(root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: ['new'] }));
  await assert.rejects(store.revise(task.id, { ...spec, scope: ['new/a'] }, options), /judge obligatorio/);
  await writeFile(path.join(root, 'phantom.policy.json'), '{}');
  await assert.rejects(store.revise(task.id, { ...spec, scope: ['new/a'], judge: { requirements: [] } }, options), /policy_invalid/);
  assert.equal(store.events(task.id).length, 1);
  await absent(path.join(root, 'new'));
});

test('create admite padres faltantes sin mkdir; bootstrap solo crea ancestros exactos autorizados', async t => {
  const { store, spec, root, home } = await fixture(t);
  const input = { ...spec, scope: ['new/deep/a.mjs'] }, file = path.join(home, 'contract.json');
  await writeFile(file, JSON.stringify(input));
  const result = spawnSync(process.execPath, [cli, 'create', file, '--data', path.join(home, 'state')], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const task = store.task(JSON.parse(result.stdout).id);
  await absent(path.join(root, 'new'));
  assert.deepEqual((await lintContract(input)).errors, []);
  await authorize(root, task.contract, 'write', { filePath: path.join(root, 'new/deep/a.mjs'), content: 'x' });
  await absent(path.join(root, 'new'));
  assert.deepEqual(await bootstrapParents(root, 'new/deep/a.mjs', task.contract), ['new', 'new/deep']);
  assert.deepEqual(await readdir(path.join(root, 'new/deep')), []);
  await assert.rejects(bootstrapParents(root, 'other/deep/a.mjs', task.contract), /fuera del alcance/);
  await absent(path.join(root, 'other'));
});

test('gate crea padres después de registrar intención y rechaza enlace introducido tras revisión', async t => {
  const { store, spec, root, home } = await fixture(t);
  const original = store.create(spec);
  const task = await store.revise(original.id, { ...spec, scope: ['new/deep/a.mjs', 'linked/deep/b.mjs'] }, options);
  const run = store.begin(task.id, await snapshot(root), root);
  const gate = await startGate({ store, runId: run.id, root, spec: task.contract });
  t.after(() => gate.close()); gate.bind('session');
  const before = (callID, filePath) => fetch(`${gate.url}/before`, { method: 'POST', headers: { authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'session', callID, tool: 'write', args: { filePath, content: 'x' } }) });
  const allowed = await before('ok', path.join(root, 'new/deep/a.mjs'));
  assert.equal(allowed.status, 200, await allowed.text());
  assert.deepEqual(await readdir(path.join(root, 'new/deep')), []);
  const events = store.events(task.id);
  const intended = events.findIndex(event => event.type === 'action.intended');
  const created = events.findIndex(event => event.type === 'workspace.parents_created');
  assert.ok(intended >= 0 && created > intended);
  await symlink(home, path.join(root, 'linked'));
  const denied = await before('link', path.join(root, 'linked/deep/b.mjs'));
  assert.equal(denied.status, 403);
  assert.match(await denied.text(), /enlaces simbólicos/);
  await absent(path.join(home, 'deep'));
  const outside = await before('outside', path.join(root, 'outside/a.mjs'));
  assert.equal(outside.status, 403);
  await absent(path.join(root, 'outside'));
});

test('gate valida todas las rutas del parche antes de crear padres', async t => {
  const { store, spec, root } = await fixture(t);
  const task = store.create({ ...spec, scope: ['new/a.mjs'] });
  const run = store.begin(task.id, await snapshot(root), root);
  const gate = await startGate({ store, runId: run.id, root, spec: task.contract });
  t.after(() => gate.close()); gate.bind('session');
  const response = await fetch(`${gate.url}/before`, { method: 'POST', headers: { authorization: `Bearer ${gate.token}` }, body: JSON.stringify({
    sessionID: 'session', callID: 'patch', tool: 'apply_patch', args: { patchText: '*** Begin Patch\n*** Add File: new/a.mjs\n+x\n*** Add File: outside/b.mjs\n+y\n*** End Patch' },
  }) });
  assert.equal(response.status, 403);
  assert.match(await response.text(), /fuera del alcance/);
  await absent(path.join(root, 'new'));
  await absent(path.join(root, 'outside'));
  assert.equal(store.events(task.id).filter(event => event.type === 'workspace.parents_created').length, 0);
});

test('bootstrap rechaza protegidos y enlaces aun con spec sin normalizar', async t => {
  const { spec, root, home } = await fixture(t);
  await symlink(home, path.join(root, 'linked'));
  for (const file of ['../escape/a', '.git/new/a', '.phantom/new/a', 'AGENTS.md/a', 'new/phantom.policy.json/a', 'phantom.models.json/a', 'new/phantom.models.json/a', 'check.mjs/a', 'linked/new/a']) {
    await assert.rejects(bootstrapParents(root, file, { ...spec, scope: [file] }));
  }
  await absent(path.join(home, 'escape'));
  await absent(path.join(home, 'new'));
  await absent(path.join(root, 'new'));
});

test('gate conserva Edit y Write con spec mínimo sin checks ni protect', async t => {
  const { root } = await fixture(t);
  for (const checks of [undefined, [{ name: 'check', argv: ['node', 'check.mjs'] }]]) {
    const spec = { lane: 'direct', scope: ['sum.mjs', 'new/deep/a.mjs', 'check.mjs'], budget: { maxTurns: 1, maxTools: 3 }, ...(checks ? { checks } : {}) };
    const gate = await startGate({ root, spec });
    try {
      gate.bind('session');
      const before = (callID, tool, filePath) => fetch(`${gate.url}/before`, { method: 'POST', headers: { authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'session', callID, tool, args: { filePath } }) });
      const edit = await before('edit', 'edit', 'sum.mjs');
      assert.equal(edit.status, 200, await edit.text());
      const write = await before('write', 'write', 'new/deep/a.mjs');
      assert.equal(write.status, 200, await write.text());
      const overwrite = await before('overwrite', 'write', 'sum.mjs');
      assert.equal(overwrite.status, 403);
      assert.match(await overwrite.text(), /archivo existente/);
      const outside = await before('outside', 'write', 'outside/a.mjs');
      assert.equal(outside.status, 403);
      await absent(path.join(root, 'outside'));
    } finally { await gate.close(); }
  }
});
