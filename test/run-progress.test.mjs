import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fixture } from './helpers.mjs';
import { snapshot } from '../src/workspace.mjs';
import { startGate } from '../src/gate.mjs';
import { cliFile } from '../src/package-info.mjs';
import { TaskActivityFeed, ACTIVITY_EVENT_NAME } from '../src/task-events.mjs';

async function setup(t, gateOptions = {}) {
  const f = await fixture(t);
  const task = f.store.create({ ...f.spec, budget: { ...f.spec.budget, maxTools: 50, maxTurns: 50 } });
  const run = f.store.begin(task.id, await snapshot(f.root), f.root);
  const gate = await startGate({ store: f.store, runId: run.id, root: f.root, spec: task.contract, ...gateOptions });
  t.after(() => gate.close());
  gate.bind('session');
  const post = (endpoint, data) => fetch(`${gate.url}${endpoint}`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'session', ...data }) });
  let n = 0;
  const read = (filePath = 'sum.mjs') => post('/before', { tool: 'read', callID: `c${n++}`, args: { filePath } });
  const seen = type => f.store.events(task.id).filter(e => e.type === type).map(e => e.data);
  return { ...f, task, run, gate, post, read, seen };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('run.progress resume herramientas, última herramienta y turnos, sin argumentos ni salidas', async t => {
  const s = await setup(t);
  await s.post('/model', { model: 'm' });
  assert.equal((await s.read('sum.mjs')).status, 200);
  assert.deepEqual(s.seen('run.progress'), [{ tools: 1, lastTool: 'read', turns: 1 }]);
});

test('run.progress emite como mucho uno cada 5 s según el reloj inyectado', async t => {
  let now = 1000;
  const s = await setup(t, { clock: () => now });
  await s.read(); now += 4999; await s.read(); await s.read('check.mjs');
  assert.equal(s.seen('run.progress').length, 1);
  now += 1; await s.read();
  assert.deepEqual(s.seen('run.progress').map(p => p.tools), [1, 4]);
});

test('cinco llamadas idénticas seguidas emiten run.loop_suspected una vez y no bloquean', async t => {
  const s = await setup(t);
  for (let i = 0; i < 4; i++) assert.equal((await s.read()).status, 200);
  assert.deepEqual(s.seen('run.loop_suspected'), []);
  for (let i = 0; i < 3; i++) assert.equal((await s.read()).status, 200);
  assert.deepEqual(s.seen('run.loop_suspected'), [{ tool: 'read', repetitions: 5 }]);
});

test('argumentos distintos rompen la racha de bucle', async t => {
  const s = await setup(t);
  for (let i = 0; i < 4; i++) await s.read();
  await s.read('check.mjs');
  for (let i = 0; i < 4; i++) await s.read();
  assert.deepEqual(s.seen('run.loop_suspected'), []);
});

test('run.idle se repite mientras no hay actividad y el temporizador se limpia al cerrar', async t => {
  const s = await setup(t, { idleMs: 30 });
  await sleep(200);
  const idle = s.seen('run.idle');
  assert.ok(idle.length >= 2, `idle=${idle.length}`);
  assert.ok(idle.every(e => Number.isFinite(e.idleMs) && e.idleMs >= 25));
  await s.gate.close();
  const after = s.seen('run.idle').length;
  await sleep(150);
  assert.equal(s.seen('run.idle').length, after);
});

test('el flujo push expone los tres eventos con sus campos', async t => {
  const s = await setup(t, { idleMs: 20 });
  const feed = new TaskActivityFeed(s.store);
  const filter = { workspace: s.root, taskId: s.task.id };
  const { cursor } = feed.poll({ name: ACTIVITY_EVENT_NAME, cursor: null, arguments: filter });
  for (let i = 0; i < 5; i++) await s.read();
  await sleep(80);
  const { events } = feed.poll({ name: ACTIVITY_EVENT_NAME, cursor, arguments: filter });
  const byType = type => events.filter(e => e.data.type === type).map(e => e.data.payload);
  assert.deepEqual(byType('run.progress'), [{ tools: 1, lastTool: 'read', turns: 0 }]);
  assert.deepEqual(byType('run.loop_suspected'), [{ tool: 'read', repetitions: 5 }]);
  assert.ok(byType('run.idle').length >= 1 && Object.keys(byType('run.idle')[0]).join() === 'idleMs');
});

test('events --follow imprime eventos de la tarea y sus hijos hasta el estado terminal; sin --follow sigue igual', async t => {
  const s = await setup(t);
  const child = s.store.transaction(() => s.store.insertTask(s.task.contract, { parentTaskId: s.task.id, parentRunId: null, childKey: 'k' }));
  s.store.event(child.id, null, 'run.progress', { tools: 2, lastTool: 'read', turns: 1 });
  await s.gate.close();
  s.store.finish(s.run.id, 'blocked', 'fin');
  const cli = (...args) => execFileSync(process.execPath, [cliFile, 'events', s.task.id, '--data', `${s.home}/state`, ...args], { encoding: 'utf8', timeout: 20000 });
  const lines = cli('--follow').trim().split('\n');
  assert.ok(lines.some(l => l.includes(child.id) && l.includes('run.progress') && l.includes('lastTool=read')));
  assert.ok(lines.at(-1).includes('task.blocked'));
  assert.ok(lines.every(l => !l.startsWith('[') && !l.startsWith('{')));
  assert.ok(Array.isArray(JSON.parse(cli())));
});
