import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, symlink, link, mkdir, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { snapshot, changes } from '../src/workspace.mjs';
import { authorize, startGate } from '../src/gate.mjs';
import { contract } from '../src/contract.mjs';
import { Store } from '../src/store.mjs';
import { check } from '../src/checks.mjs';
import { loopbackRequest, usage } from '../src/opencode.mjs';
import { cliFile } from '../src/package-info.mjs';

test('migrate-projects es idempotente y su dry-run no escribe documentos, eventos ni archivos', async t => {
  const f = await fixture(t), data = path.join(f.home, 'state');
  const already = f.store.create(f.spec), first = f.store.create(f.spec), second = f.store.create(f.spec), missing = f.store.create(f.spec);
  for (const task of [first, second, missing]) { delete task.project; f.store.saveTask(task); }
  missing.contract.workspace = path.join(f.home, 'gone'); f.store.saveTask(missing);
  const documents = () => f.store.db.prepare('SELECT * FROM tasks ORDER BY rowid').all();
  const events = () => f.store.db.prepare('SELECT * FROM events ORDER BY seq').all();
  const before = { documents: documents(), events: events() };
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, [cliFile, 'migrate-projects', '--data', data, ...args], { encoding: 'utf8' }));
  const files = [path.join(data, 'phantom.sqlite'), path.join(data, 'phantom.sqlite-wal')];
  const bytes = await Promise.all(files.map(file => readFile(file)));
  const expected = { assigned: 2, unresolved: 1, already: 1 };
  assert.deepEqual(cli('--dry-run'), expected);
  assert.deepEqual(await Promise.all(files.map(file => readFile(file))), bytes);
  assert.deepEqual({ documents: documents(), events: events() }, before);
  assert.deepEqual(cli(), expected);
  for (const task of [first, second]) {
    const migrated = f.store.task(task.id);
    assert.deepEqual(migrated.project, already.project);
    assert.deepEqual(migrated.contract, task.contract);
    const assigned = f.store.events(task.id).filter(e => e.type === 'task.project_assigned');
    assert.equal(assigned.length, 1); assert.deepEqual(assigned[0].data.project, already.project);
  }
  assert.equal(f.store.task(missing.id).project, undefined);
  const after = { documents: documents(), events: events() };
  assert.deepEqual(cli(), { assigned: 0, unresolved: 1, already: 3 });
  assert.deepEqual(cli('--dry-run'), { assigned: 0, unresolved: 1, already: 3 });
  assert.deepEqual({ documents: documents(), events: events() }, after);
});

test('migrar proyectos revierte la transacción completa si falla un evento', async t => {
  const f = await fixture(t), first = f.store.create(f.spec), second = f.store.create(f.spec);
  for (const task of [first, second]) { delete task.project; f.store.saveTask(task); }
  const before = f.store.list();
  f.store.db.exec(`CREATE TRIGGER reject_project_event BEFORE INSERT ON events
    WHEN NEW.type='task.project_assigned' AND NEW.task_id='${second.id}'
    BEGIN SELECT RAISE(ABORT, 'project-event-failed'); END;`);
  assert.throws(() => f.store.migrateProjects(), /project-event-failed/);
  assert.deepEqual(f.store.list(), before);
  assert.equal(f.store.events(first.id).length, 1);
  assert.equal(f.store.events(second.id).length, 1);
});

test('crear una tarea exige identidad Git calculable sin modificar la validación del contrato', async t => {
  const f = await fixture(t), nonGit = path.join(f.home, 'plain'), nested = path.join(f.root, 'nested');
  await mkdir(nonGit); await mkdir(nested);
  for (const workspace of [path.join(f.home, 'gone'), nonGit, nested]) {
    const spec = { ...f.spec, workspace };
    assert.equal(contract(spec).workspace, workspace);
    assert.throws(() => f.store.create(spec));
  }
  assert.equal(f.store.list().length, 0);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM events').get().n, 0);
});

test('los hijos registrados antes de materializar su worktree reciben el proyecto del origen aprobado', async t => {
  const f = await fixture(t);
  const { workspace: _workspace, lane: _lane, ...fields } = f.spec;
  const parent = f.store.create({ ...f.spec, lane: 'coordinated', coordination: {
    maxConcurrency: 1, children: [{ key: 'sum', ...fields }],
  } });
  const run = f.store.begin(parent.id, {}, f.root), destination = path.join(f.home, 'future-worktree');
  const invalid = path.join(f.home, 'existing-non-git'); await mkdir(invalid);
  assert.throws(() => f.store.createChild(run.id, 'sum', { ...fields, lane: 'direct', workspace: invalid }));
  assert.equal(f.store.run(run.id).children.length, 0);
  const child = f.store.createChild(run.id, 'sum', { ...fields, lane: 'direct', workspace: destination });
  assert.deepEqual(child.project, parent.project);
  assert.deepEqual(f.store.task(child.id).project, parent.project);
  assert.equal(child.contract.workspace, destination);
  assert.equal(child.contract.project, undefined);
  assert.equal(child.parentTaskId, parent.id);
  assert.equal(child.childKey, 'sum');
});

test('un fin de sesión no completa la tarea; el cierre exige evidencia del snapshot final', async t => {
  const { root, store, spec, home } = await fixture(t);
  const task = store.create(spec), base = await snapshot(root);
  const run = store.begin(task.id, base, root);
  assert.throws(() => store.finish(run.id, 'completed', 'el agente dijo listo'), /evidencia/);
  store.phase(run.id, 'verifying');
  store.evidence(run.id, { passed: false, snapshot: base.hash });
  assert.throws(() => store.finish(run.id, 'completed', '', { snapshot: base.hash }), /evidencia/);
  store.evidence(run.id, { passed: true, snapshot: 'old' });
  assert.throws(() => store.finish(run.id, 'completed', '', { snapshot: 'new' }), /evidencia/);
  store.finish(run.id, 'blocked', 'Fallo verificable');
  const reopened = new Store(path.join(home, 'state/phantom.sqlite'));
  assert.equal(reopened.task(task.id).status, 'blocked');
  assert.equal(reopened.run(run.id).status, 'failed');
  reopened.close();
});

test('una ejecución duplicada y resultados tardíos se rechazan sin cerrar el intento nuevo', async t => {
  const { root, store, spec } = await fixture(t);
  const a = store.create(spec), b = store.create(spec), base = await snapshot(root);
  const run = store.begin(a.id, base, root);
  assert.throws(() => store.begin(b.id, base, root), /sin resolver/);
  assert.equal(store.task(b.id).status, 'ready');
  store.finish(run.id, 'blocked', 'interrumpido');
  const next = store.begin(a.id, base, root);
  assert.throws(() => store.patchRun(run.id, { sessionId: 'late' }), /terminado|sustituido/);
  assert.equal(store.run(next.id).status, 'running');
  store.finish(next.id, 'cancelled', 'Usuario');
});

test('las cards son contratos de coordinación y respetan dependencias pendientes', async t => {
  const { root, store, spec } = await fixture(t);
  const parent = store.create({ ...spec, lane: 'coordinated' });
  assert.equal(parent.kind, 'card');
  assert.throws(() => store.begin(parent.id, {}, root), /etapa 3/);
  const task = store.create({ ...spec, dependencies: [parent.id] });
  assert.throws(() => store.begin(task.id, {}, root), /Dependencia pendiente/);
  assert.equal(store.task(parent.id).status, 'ready');
});

test('el mandato restringe edición, shell, delegación, traversal, symlinks y hardlinks', async t => {
  const { root, spec } = await fixture(t);
  const normalized = contract(spec);
  await authorize(root, normalized, 'edit', { filePath: path.join(root, 'sum.mjs') });
  for (const [tool, args] of [
    ['edit', { filePath: 'check.mjs' }], ['bash', { command: 'touch anything' }], ['task', {}],
    ['read', { filePath: '../outside' }], ['edit', { filePath: '.git/config' }], ['write', { filePath: 'sum.mjs', content: 'overwrite' }],
    ['apply_patch', { patchText: '*** Begin Patch\n*** Update File: sum.mjs\n*** Move to: ../outside\n*** End Patch' }],
  ]) await assert.rejects(authorize(root, normalized, tool, args));
  await assert.rejects(authorize(root, { ...normalized, lane: 'inspect' }, 'edit', { filePath: 'sum.mjs' }), /lectura/);
  await assert.rejects(authorize(root, { lane: 'conversation' }, 'read', { filePath: 'sum.mjs' }), /conversación/);
  await symlink(path.join(root, 'sum.mjs'), path.join(root, 'alias.mjs'));
  await assert.rejects(authorize(root, { ...normalized, scope: ['alias.mjs'] }, 'edit', { filePath: 'alias.mjs' }), /simbólicos/);
  await link(path.join(root, 'sum.mjs'), path.join(root, 'hard.mjs'));
  await assert.rejects(authorize(root, normalized, 'edit', { filePath: 'sum.mjs' }), /hardlinks/);
});

test('los límites y el registro previo al efecto se aplican en el controlador', async t => {
  const { root, spec, store } = await fixture(t);
  const task = store.create({ ...spec, budget: { ...spec.budget, maxTools: 1 } });
  const run = store.begin(task.id, await snapshot(root), root);
  const gate = await startGate({ store, runId: run.id, root, spec: task.contract }); t.after(() => gate.close());
  gate.bind('session');
  const call = data => fetch(`${gate.url}/before`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify(data) });
  const action = { sessionID: 'session', tool: 'edit', callID: 'a', args: { filePath: 'sum.mjs', oldString: '-', newString: '+' } };
  assert.equal((await call(action)).status, 200);
  assert.equal(store.events(task.id).at(-1).type, 'action.intended');
  assert.equal((await call(action)).status, 403);
  assert.equal((await call({ ...action, callID: 'b' })).status, 403);
  assert.equal((await call({ ...action, callID: 'c', sessionID: 'other' })).status, 403);
});

test('consultar capacidades no acredita que el plugin terminó de inicializar', async t => {
  const { root, spec, store } = await fixture(t);
  const task = store.create(spec), run = store.begin(task.id, await snapshot(root), root);
  const gate = await startGate({ store, runId: run.id, root, spec: task.contract }); t.after(() => gate.close());
  const send = endpoint => fetch(`${gate.url}${endpoint}`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}` }, body: '{}' });
  assert.equal((await send('/hello')).status, 200);
  assert.equal(gate.ready, false, 'Un plugin puede fallar después del saludo y antes de construir sus hooks');
  assert.equal((await send('/ready')).status, 200); assert.equal(gate.ready, true);
});

test('cerrar el controlador cancela y drena una recuperación pendiente antes de liberar memoria', async t => {
  const { root, spec, store } = await fixture(t);
  const task = store.create(spec), run = store.begin(task.id, await snapshot(root), root);
  let announce; const entered = new Promise(resolve => { announce = resolve; });
  let cancelled = false;
  const knowledge = { contextPacket: async (_root, { signal }) => {
    announce();
    await new Promise((resolve, reject) => signal.addEventListener('abort', () => { cancelled = true; reject(signal.reason); }, { once: true }));
  } };
  const gate = await startGate({ store, runId: run.id, root, spec: task.contract, knowledge }); gate.bind('session');
  const request = fetch(`${gate.url}/context`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'session', query: 'sum' }) });
  const rejected = assert.rejects(request);
  await entered; await gate.close(); await rejected;
  assert.equal(cancelled, true);
  assert.equal(store.events(task.id).some(e => e.type === 'context.retrieved'), false);
});

test('el snapshot detecta trabajo sin commit y los checks distinguen fallo y timeout', async t => {
  const { root, spec } = await fixture(t);
  const before = await snapshot(root);
  await writeFile(path.join(root, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n');
  assert.deepEqual(changes(before, await snapshot(root)), ['sum.mjs']);
  assert.equal((await check(root, contract(spec).checks[0])).passed, true);
  const failed = await check(root, { name: 'failure', argv: [process.execPath, '-e', 'process.exit(1)'], cwd: '.', timeoutMs: 1000 });
  assert.equal(failed.passed, false);
  const timeout = await check(root, { name: 'timeout', argv: [process.execPath, '-e', 'setInterval(()=>{},1000)'], cwd: '.', timeoutMs: 30 });
  assert.equal(timeout.passed, false); assert.equal(timeout.error, 'timeout');
});

test('el contrato rechaza checks modificables y el consumo conserva contadores sin duplicarlos', () => {
  assert.throws(() => contract({ goal: 'x', lane: 'direct', workspace: '/tmp/repo', scope: ['test.mjs'], checks: [{ name: 'test', argv: ['node', 'test.mjs'], protect: ['test.mjs'] }] }), /protegido/);
  const message = { info: { id: 'm', role: 'assistant', cost: 0.1, tokens: { input: 10, output: 5 } } };
  const result = usage([message, message]);
  assert.equal(result.estimatedCost, 0.1); assert.equal(result.reports.length, 1);
  assert.equal(usage([]).estimatedCost, null);
});

async function loopbackServer(t, handler) {
  const server = http.createServer(handler);
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test('/compacting rechaza sesiones no vinculadas al intento', async t => {
  const { root, spec, store } = await fixture(t);
  const task = store.create(spec), run = store.begin(task.id, await snapshot(root), root);
  const gate = await startGate({ store, runId: run.id, root, spec: task.contract }); t.after(() => gate.close());
  const send = sessionID => fetch(`${gate.url}/compacting`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID }) });
  assert.equal((await send('session')).status, 403);
  gate.bind('session');
  assert.equal((await send('other')).status, 403);
  assert.equal(store.run(run.id).compacted, undefined);
  assert.equal(store.events(task.id).some(event => event.type === 'session.compacting'), false);
});

test('/compacting ancla objetivo y ediciones observadas y marca el intento', async t => {
  const { root, spec, store } = await fixture(t);
  const task = store.create(spec), run = store.begin(task.id, await snapshot(root), root);
  const gate = await startGate({ store, runId: run.id, root, spec: task.contract }); t.after(() => gate.close());
  gate.bind('session');
  const send = (endpoint, data = {}) => fetch(`${gate.url}${endpoint}`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'session', ...data }) });
  const edit = { tool: 'edit', callID: 'edit-1', args: { filePath: path.join(root, 'sum.mjs'), oldString: '-', newString: '+' } };
  assert.equal((await send('/before', edit)).status, 200);
  const before = await (await send('/compacting')).json();
  assert.ok(before.context.join('\n').includes('Archivos ya editados en este intento:\nninguno'));
  assert.equal((await send('/after', { tool: edit.tool, callID: edit.callID, output: 'Edición aplicada' })).status, 200);
  const response = await send('/compacting'); assert.equal(response.status, 200);
  const { context } = await response.json();
  assert.ok(context.join('\n').includes(spec.goal));
  assert.ok(context.join('\n').includes('Archivos ya editados en este intento:\n- sum.mjs'));
  assert.equal(store.run(run.id).compacted, true);
  assert.deepEqual(store.events(task.id).filter(event => event.type === 'session.compacting').map(event => event.data.edited), [0, 1]);
});

test('/after acumula bytes originales y entregados por herramienta sin pisar run.tools', async t => {
  const { root, spec, store } = await fixture(t);
  const task = store.create(spec), run = store.begin(task.id, await snapshot(root), root);
  const gate = await startGate({ store, runId: run.id, root, spec: task.contract }); t.after(() => gate.close());
  gate.bind('session');
  const send = (endpoint, data) => fetch(`${gate.url}${endpoint}`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'session', ...data }) });
  for (const [callID, tool, output, delivery] of [
    ['a', 'read', 'original', { originalBytes: 120000, deliveredBytes: 28000, truncated: true }],
    ['b', 'read', 'á🙂', undefined],
    ['c', 'grep', 'coincidencia', { originalBytes: 12, deliveredBytes: 12, truncated: false }],
  ]) {
    assert.equal((await send('/before', { callID, tool, args: { path: '.', filePath: 'sum.mjs' } })).status, 200);
    assert.equal((await send('/after', { callID, tool, output, delivery })).status, 200);
  }
  const observed = store.run(run.id);
  assert.equal(observed.tools, 3);
  assert.deepEqual(observed.toolOutput, {
    read: { calls: 2, outputBytes: 120006, deliveredBytes: 28006 },
    grep: { calls: 1, outputBytes: 12, deliveredBytes: 12 },
  });
});

test('loopbackRequest recibe JSON con cabeceras retrasadas', async t => {
  const url = await loopbackServer(t, (_request, response) => {
    const timer = setTimeout(() => {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ message: 'respuesta tardía' }));
    }, 1500);
    response.once('close', () => clearTimeout(timer));
  });
  const response = await loopbackRequest(url, { method: 'GET' });
  assert.equal(response.status, 200);
  assert.deepEqual(JSON.parse(response.text), { message: 'respuesta tardía' });
});

test('loopbackRequest funciona sin fetch global', async t => {
  const url = await loopbackServer(t, (_request, response) => response.end('sin fetch'));
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = () => { throw new Error('fetch no debe utilizarse'); };
    assert.deepEqual(await loopbackRequest(url, { method: 'GET' }), { status: 200, text: 'sin fetch' });
  } finally { globalThis.fetch = originalFetch; }
});

test('loopbackRequest rechaza al abortar la señal', async t => {
  let announce;
  const received = new Promise(resolve => { announce = resolve; });
  const url = await loopbackServer(t, () => announce());
  const controller = new AbortController();
  const rejected = assert.rejects(loopbackRequest(url, { method: 'GET', signal: controller.signal }), { name: 'AbortError', code: 'ABORT_ERR' });
  await received;
  controller.abort();
  await rejected;
});

test('loopbackRequest devuelve status y texto para un error HTTP 500', async t => {
  const url = await loopbackServer(t, (_request, response) => {
    response.writeHead(500, { 'Content-Type': 'text/plain' });
    response.end('error del servidor');
  });
  assert.deepEqual(await loopbackRequest(url, { method: 'GET' }), { status: 500, text: 'error del servidor' });
});
