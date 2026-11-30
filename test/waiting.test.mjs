import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fixture } from './helpers.mjs';
import { Store } from '../src/store.mjs';
import { parseLimitWait } from '../src/waiting.mjs';

const cli = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const mexico = "You've hit your 5-hour limit · resets 2pm (America/Mexico_City)";
// 2026-11-30T12:00Z = 06:00 en Ciudad de México (UTC-6, sin horario de verano)
const now = Date.parse('2026-11-30T12:00:00.000Z');

test('parseLimitWait: hora en punto', () => {
  assert.deepEqual(parseLimitWait(mexico, now), { kind: '5-hour', resetsText: 'resets 2pm (America/Mexico_City)', resetsAt: '2026-11-30T20:00:00.000Z' });
});

test('parseLimitWait: con minutos y prefijos', () => {
  const wait = parseLimitWait("claude_code_error: success You've hit your weekly limit · resets 1:50pm (America/Mexico_City)", now);
  assert.equal(wait.kind, 'weekly');
  assert.equal(wait.resetsAt, '2026-11-30T19:50:00.000Z');
  const child = parseLimitWait(`Hijo a: ${mexico}`, now);
  assert.equal(child.kind, '5-hour');
  assert.equal(child.resetsAt, '2026-11-30T20:00:00.000Z');
  assert.equal(parseLimitWait("You've hit your session limit · resets 12am (UTC)", now).resetsAt, '2026-12-01T00:00:00.000Z');
});

test('parseLimitWait: hora ya pasada hoy cae mañana y siempre es posterior a now', () => {
  const late = Date.parse('2026-11-30T21:00:00.000Z');
  assert.equal(parseLimitWait(mexico, late).resetsAt, '2026-12-01T20:00:00.000Z');
  assert.equal(parseLimitWait(mexico, Date.parse('2026-11-30T20:00:00.000Z')).resetsAt, '2026-12-01T20:00:00.000Z');
});

test('parseLimitWait: zona inválida o sin hora no inventa resetsAt', () => {
  assert.deepEqual(parseLimitWait("You've hit your 5-hour limit · resets 2pm (Mars/Olympus)", now), { kind: '5-hour', resetsText: 'resets 2pm (Mars/Olympus)', resetsAt: null });
  assert.equal(parseLimitWait("You've hit your weekly limit · resets Mon", now).resetsAt, null);
  assert.equal(parseLimitWait("You've hit your limit", now).kind, 'other');
  assert.equal(parseLimitWait("You've hit your limit", now).resetsText, null);
});

test('parseLimitWait: texto que no es un límite', () => {
  for (const text of ['Verificación fallida', 'Presupuesto de tokens agotado', '', undefined, null]) assert.equal(parseLimitWait(text, now), null);
});

test('store guarda waiting al bloquear por límite y lo limpia al cambiar de estado', async t => {
  const { store, spec } = await fixture(t);
  const task = store.create(spec);
  const blocked = store.blockAdmission(task.id, mexico);
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.reason, mexico);
  assert.equal(blocked.waiting.kind, '5-hour');
  assert.equal(blocked.waiting.resetsText, 'resets 2pm (America/Mexico_City)');
  assert.ok(blocked.waiting.since);
  assert.equal(store.task(task.id).waiting.kind, '5-hour');
  assert.equal(store.blockAdmission(task.id, 'Presupuesto de tokens agotado').waiting, undefined);
});

test('store limpia waiting al cancelar la tarea', async t => {
  const { store, spec } = await fixture(t);
  const task = store.create(spec);
  store.blockAdmission(task.id, mexico);
  assert.ok(store.task(task.id).waiting);
  store.cancel(task.id);
  assert.equal(store.task(task.id).waiting, undefined);
});

test('CLI waiting lista tareas en espera, marca due y no escribe', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'waiting-cli-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = new Store(path.join(dir, 'phantom.sqlite'));
  const add = (id, status, waiting) => store.db.prepare('INSERT INTO tasks VALUES (?,?)').run(id, JSON.stringify({ id, status, contract: { goal: `meta ${id}` }, ...(waiting ? { waiting } : {}) }));
  add('late', 'blocked', { kind: 'weekly', resetsText: 'resets Mon', resetsAt: null, since: '2026-11-01T00:00:00.000Z' });
  add('future', 'blocked', { kind: '5-hour', resetsText: 'x', resetsAt: '2999-01-01T00:00:00.000Z', since: '2026-11-01T00:00:00.000Z' });
  add('past', 'blocked', { kind: 'session', resetsText: 'x', resetsAt: '2020-01-01T00:00:00.000Z', since: '2026-11-01T00:00:00.000Z' });
  add('plain', 'blocked');
  add('done', 'completed', { kind: 'session', resetsText: 'x', resetsAt: '2020-01-01T00:00:00.000Z', since: '2026-11-01T00:00:00.000Z' });
  store.db.close();
  const result = spawnSync(process.execPath, [cli, 'waiting', '--json', '--data', dir], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).map(row => [row.id, row.kind, row.resetsAt, row.due]), [
    ['past', 'session', '2020-01-01T00:00:00.000Z', true], ['future', '5-hour', '2999-01-01T00:00:00.000Z', false], ['late', 'weekly', null, null]]);
});

test('CLI waiting en texto muestra due', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'waiting-cli-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = new Store(path.join(dir, 'phantom.sqlite'));
  store.db.prepare('INSERT INTO tasks VALUES (?,?)').run('past', JSON.stringify({ id: 'past', status: 'blocked', contract: { goal: 'meta past' }, waiting: { kind: 'session', resetsText: 'x', resetsAt: '2020-01-01T00:00:00.000Z', since: '2026-11-01T00:00:00.000Z' } }));
  store.db.close();
  const text = spawnSync(process.execPath, [cli, 'waiting', '--data', dir], { encoding: 'utf8' });
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /past\s+session\s+2020-01-01T00:00:00.000Z\s+sí\s+meta past/);
});
