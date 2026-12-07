// Concurrencia del store para una app que lee en vivo mientras corren agentes (estrés del 2026-12-07).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { Store } from '../src/store.mjs';
import { retryBusy } from '../src/sqlite-busy.mjs';
import { Toolkit } from '../src/toolkit-mcp.mjs';

const storeUrl = new URL('../src/store.mjs', import.meta.url).href;

test('retryBusy reintenta SQLITE_BUSY y no oculta otros errores', () => {
  let calls = 0;
  const busy = Object.assign(new Error('database is locked'), { errcode: 5 });
  assert.equal(retryBusy(() => { if (++calls < 3) throw busy; return 'ok'; }, { baseMs: 1 }), 'ok');
  assert.equal(calls, 3);
  calls = 0;
  assert.throws(() => retryBusy(() => { calls++; throw new Error('UNIQUE constraint failed'); }, { baseMs: 1 }), /UNIQUE/);
  assert.equal(calls, 1);
  assert.throws(() => retryBusy(() => { throw busy; }, { attempts: 2, baseMs: 1 }), /locked/);
});

test('el lector readOnly espera al escritor y events tiene índice por tarea', async t => {
  const f = await fixture(t);
  const task = f.store.create(f.spec);
  const reader = new Store(f.store.file, { readOnly: true }); t.after(() => reader.close());
  assert.equal(reader.db.prepare('PRAGMA busy_timeout').get().timeout, 5000);
  const plan = f.store.db.prepare("EXPLAIN QUERY PLAN SELECT * FROM events WHERE task_id=? ORDER BY seq").all(task.id).map(r => r.detail).join(' ');
  assert.match(plan, /events_task/);
});

test('create() no retiene el lock de escritura mientras consulta git', async t => {
  const f = await fixture(t);
  const holder = new DatabaseSync(f.store.file); t.after(() => holder.close());
  holder.exec('PRAGMA busy_timeout=0');
  // Si git corriera dentro de la transacción, otro escritor no podría tomar el lock mientras create() prepara.
  const original = f.store.prepareTask.bind(f.store);
  let lockedDuringPrepare = null;
  f.store.prepareTask = (...args) => {
    try { holder.exec('BEGIN IMMEDIATE'); holder.exec('ROLLBACK'); lockedDuringPrepare = false; } catch { lockedDuringPrepare = true; }
    return original(...args);
  };
  f.store.create(f.spec);
  assert.equal(lockedDuringPrepare, false);
});

test('varios procesos crean tareas y registran eventos sin «database is locked»', async t => {
  const f = await fixture(t);
  const workers = 6, perWorker = 15;
  const script = `
    import { Store } from ${JSON.stringify(storeUrl)};
    const store = new Store(${JSON.stringify(f.store.file)});
    const spec = JSON.parse(process.argv[1]);
    for (let i = 0; i < ${perWorker}; i++) {
      const task = store.create(spec);
      for (let j = 0; j < 5; j++) store.event(task.id, null, 'stress.tick', { i, j });
    }
    store.close();`;
  const results = await Promise.all(Array.from({ length: workers }, () => new Promise(resolve => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script, JSON.stringify(f.spec)], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = ''; child.stderr.on('data', d => { stderr += d; });
    child.on('close', code => resolve({ code, stderr }));
  })));
  for (const r of results) assert.equal(r.code, 0, r.stderr);
  assert.equal(f.store.list().length, workers * perWorker);
  assert.equal(f.store.db.prepare("SELECT COUNT(*) AS n FROM events WHERE type='stress.tick'").get().n, workers * perWorker * 5);
});

test('tasks MCP: paginación, detalle completo y controlador perdido', async t => {
  const f = await fixture(t), data = path.join(f.home, 'state');
  const tasks = [f.store.create(f.spec), f.store.create(f.spec), f.store.create(f.spec)];
  const run = f.store.begin(tasks[0].id, {}, f.root);
  // Simula un controlador muerto: identidad de un proceso que ya no existe.
  f.store.patchRun(run.id, { owner: { ...run.owner, start: 'gone-0' } });
  const toolkit = new Toolkit({ data }); t.after(() => toolkit.close());
  const call = args => toolkit.call('tasks', { workspace: f.root, ...args });
  const first = await call({ operation: 'list', limit: 2 });
  assert.equal(first.tasks.length, 2); assert.equal(first.total, 3); assert.equal(first.truncated, true);
  const second = await call({ operation: 'list', limit: 2, offset: 2 });
  assert.equal(second.tasks.length, 1); assert.equal(second.truncated, false);
  const running = [...first.tasks, ...second.tasks].find(task => task.id === tasks[0].id);
  assert.notEqual(running.controller, 'alive');
  const full = await call({ operation: 'show', id: tasks[0].id, detail: 'full' });
  assert.equal(full.run.id, run.id); assert.ok(Array.isArray(full.run.evidence)); assert.ok(full.contract.checks);
  assert.notEqual(full.controller, 'alive');
  await assert.rejects(call({ operation: 'list', offset: -1 }), /offset/);
  await assert.rejects(call({ operation: 'show', id: tasks[1].id, detail: 'raw' }), /detail/);
});

test('createChild tampoco retiene el lock de escritura al preparar git y política', async t => {
  const f = await fixture(t);
  const { workspace: _workspace, lane: _lane, ...child } = f.spec;
  const card = f.store.create({ ...f.spec, lane: 'coordinated', coordination: { children: [{ key: 'sum', ...child }] } });
  const run = f.store.begin(card.id, {}, f.root);
  const expected = f.store.plannedChild(f.store.run(run.id), f.store.task(card.id), 'sum', path.join(f.home, 'child'));
  const holder = new DatabaseSync(f.store.file); t.after(() => holder.close());
  holder.exec('PRAGMA busy_timeout=0');
  const prepare = f.store.prepareTask.bind(f.store);
  let outside = false;
  f.store.prepareTask = (...args) => {
    holder.exec('BEGIN IMMEDIATE'); holder.exec('ROLLBACK'); outside = true;
    return prepare(...args);
  };
  const created = f.store.createChild(run.id, 'sum', expected);
  assert.equal(outside, true);
  assert.equal(created.parentTaskId, card.id);
  assert.throws(() => f.store.createChild(run.id, 'sum', expected), /duplicada/);
});
