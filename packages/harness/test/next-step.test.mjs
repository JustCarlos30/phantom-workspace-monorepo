import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fixture } from './helpers.mjs';
import { snapshot } from '../src/workspace.mjs';
import { nextStep } from '../src/next-step.mjs';
import { TaskActivityFeed, ACTIVITY_EVENT_NAME } from '../src/task-events.mjs';

const cli = await readFile(new URL('../bin/phantom.mjs', import.meta.url), 'utf8');
const reasons = {
  budget: 'Presupuesto agotado', contract: 'PHANTOM_GATE_REFUSED', judge: 'judge_rejected', work: 'Verificación fallida',
  provider: '5-hour limit reached', harness: 'EISDIR', interrupted: 'recovery pendiente', unknown: 'zzz'
};

test('interrupted tras recover: verify si se reconcilió, cancel si se abandonó; nunca repetir recover', () => {
  const reconciled = nextStep('interrupted', { id: 'task_r' }, 'Controlador interrumpido; efectos observados sin repetir acciones');
  assert.match(reconciled, /phantom verify task_r/); assert.match(reconciled, /phantom run task_r/); assert.doesNotMatch(reconciled, /phantom recover/);
  const abandoned = nextStep('interrupted', { id: 'task_a' }, 'Workspace desaparecido; sin evidencia observable');
  assert.match(abandoned, /phantom cancel task_a/); assert.doesNotMatch(abandoned, /phantom (verify|recover)/);
  assert.match(nextStep('interrupted', { id: 'task_p' }, 'recovery pendiente'), /phantom recover task_p/);
});

for (const [cause, reason] of Object.entries(reasons)) {
  test(`causa ${cause}: paso con el ID y comandos phantom existentes`, () => {
    const id = `task_${cause}`;
    const text = nextStep(cause, { id }, reason);
    assert.ok(text.includes(id));
    const commands = [...text.matchAll(/phantom ([a-z-]+)/g)].map(m => m[1]);
    assert.ok(commands.length > 0);
    for (const command of commands) assert.match(cli, new RegExp(`\\b${command}\\b`), command);
    for (const flag of text.match(/--[a-z-]+/g) ?? []) assert.ok(cli.includes(flag), flag);
  });
}

test('next se guarda al bloquear, llega al push y desaparece al reanudar', async t => {
  const f = await fixture(t);
  const task = f.store.create(f.spec);
  const run = f.store.begin(task.id, await snapshot(f.root), f.root);
  f.store.finish(run.id, 'blocked', 'Presupuesto agotado');
  const next = f.store.task(task.id).next;
  assert.ok(next.includes(task.id));
  assert.equal(f.store.run(run.id).next, next);
  assert.equal(f.store.events(task.id).findLast(e => e.type === 'task.blocked').data.next, next);
  const retry = f.store.begin(task.id, await snapshot(f.root), f.root);
  assert.equal('next' in f.store.task(task.id), false);
  f.store.finish(retry.id, 'cancelled', 'x');
});

test('el evento task.blocked del flujo push expone next', async t => {
  const f = await fixture(t);
  const feed = new TaskActivityFeed(f.store);
  const args = { workspace: f.root, types: ['task.blocked'] };
  const { cursor } = feed.poll({ name: ACTIVITY_EVENT_NAME, arguments: args, cursor: null });
  const task = f.store.create(f.spec);
  const run = f.store.begin(task.id, await snapshot(f.root), f.root);
  f.store.finish(run.id, 'blocked', 'Verificación fallida');
  const { events } = feed.poll({ name: ACTIVITY_EVENT_NAME, arguments: args, cursor });
  assert.equal(events.length, 1);
  assert.ok(events[0].data.payload.next.includes(task.id));
});
