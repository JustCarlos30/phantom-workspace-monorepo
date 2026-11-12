import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execute } from '../../src/runtime.mjs';
import { Knowledge } from '../../src/knowledge.mjs';
import { Skills } from '../../src/skills.mjs';
import { snapshot } from '../../src/workspace.mjs';
import { coordinationFixture, assertPersonal } from '../coordination-helpers.mjs';
import { coordinationProvider } from '../../examples/coordinated-provider.mjs';

const options = (f, provider) => ({ model: 'fixture/fixture-model', provider: provider.config, artifacts: path.join(f.home, 'artifacts'), env: { OPENCODE_DISABLE_MODELS_FETCH: '1' } });
async function provider(t, hook, options) { const result = await coordinationProvider(hook, options); t.after(result.close); return result; }
function stopped(f, run) {
  for (const link of run.children) {
    const task = f.store.task(link.taskId), child = task.latestRun && f.store.run(task.latestRun);
    assert.ok(!['ready', 'running', 'verifying'].includes(task.status));
    if (child?.enginePid) assert.throws(() => process.kill(child.enginePid, 0), error => error.code === 'ESRCH');
  }
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
}

test('OpenCode real: dos hijos aislados heredan normas/skills y el padre integra sin alterar índice ni trabajo previo', { timeout: 120000 }, async t => {
  const f = await coordinationFixture(t), base = await snapshot(f.root);
  const knowledge = new Knowledge(path.join(f.home, 'state/knowledge.sqlite')), skills = new Skills(path.join(f.home, 'state/skills.sqlite'));
  t.after(() => { knowledge.close(); skills.close(); });
  const rule = await knowledge.add(f.root, { key: 'local-policy', kind: 'rule', title: 'Norma local', body: 'Preservar el contrato público existente.', scope: '.', space: 'workspace' });
  await skills.publish(null, { id: 'implementation', version: '1.0.0', description: 'Procedimiento de cambio acotado', actions: ['implementation.fix'], body: 'Editar únicamente el módulo asignado. El controlador comprueba los tests.', requiresTools: ['edit'] });
  f.spec.skills = { actions: ['implementation.fix'] };
  const task = f.store.create(f.spec), mock = await provider(t, request => {
    if (request.stage === 'edit') {
      const packet = JSON.parse(request.body.messages.findLast(m => m.role === 'tool').content);
      assert.ok(packet.memory.rules.some(r => r.id === rule.id), 'La consulta recupera también la norma heredada');
    }
  }, { contextFirst: true });
  const result = await execute(f.store, task.id, { ...options(f, mock), knowledge, skills });
  assert.equal(result.status, 'completed', result.reason); assert.deepEqual(mock.errors, []);
  const run = f.store.run(result.latestRun);
  assert.equal(run.children.length, 2); assert.equal(run.turns, 6); assert.equal(run.tools, 4); assert.equal(run.usage.reports.length, 6);
  assert.equal(mock.requests.length, 6);
  for (const request of mock.requests.filter(r => r.first)) {
    assert.notEqual(request.spec.workspace, f.root);
    assert.ok(request.profile.delegation.rules.some(r => r.id === rule.id));
    assert.equal(request.profile.skills.required[0].ref.id, 'implementation');
  }
  assert.equal((await snapshot(f.root)).index, base.index); assert.equal((await snapshot(f.root)).revision, base.revision);
  assert.equal(run.result.snapshot, (await snapshot(f.root)).hash); await assertPersonal(assert, f.root); stopped(f, run);
  const events = f.store.events(task.id);
  assert.ok(events.find(e => e.type === 'child.started').seq > events.find(e => e.type === 'preflight.admitted').seq);
  assert.ok(events.filter(e => e.type === 'child.started').at(-1).seq < events.find(e => e.type === 'child.settled').seq);
});

test('OpenCode real: corregir una norma de origen durante el hijo bloquea su efecto y la card', { timeout: 120000 }, async t => {
  const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1;
  const knowledge = new Knowledge(path.join(f.home, 'state/knowledge.sqlite')); t.after(() => knowledge.close());
  const rule = await knowledge.add(f.root, { key: 'policy', kind: 'rule', title: 'Norma local', body: 'Versión inicial', scope: '.', space: 'workspace' });
  const base = await snapshot(f.root), task = f.store.create(f.spec);
  const mock = await provider(t, async request => {
    if (request.first) await knowledge.edit(f.root, rule.id, rule.revision, { key: 'policy', kind: 'rule', title: 'Norma local', body: 'Versión corregida', scope: '.', space: 'workspace' }, 'Corrección durante delegación');
  });
  const result = await execute(f.store, task.id, { ...options(f, mock), knowledge });
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /policy_changed/);
  const run = f.store.run(result.latestRun), first = f.store.task(run.children[0].taskId);
  assert.ok(f.store.events(first.id).some(e => e.type === 'control.rejected' && /policy_changed/.test(e.data.reason)));
  assert.match(await readFile(path.join(first.contract.workspace, 'api.mjs'), 'utf8'), /value: 0/);
  assert.equal((await snapshot(f.root)).hash, base.hash); stopped(f, run);
});

test('OpenCode real: el límite global de turnos se aplica entre sesiones distintas', { timeout: 120000 }, async t => {
  const f = await coordinationFixture(t); f.spec.budget.maxTurns = 2;
  const base = await snapshot(f.root), task = f.store.create(f.spec), mock = await provider(t);
  const result = await execute(f.store, task.id, options(f, mock));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /agregado de turns/);
  const run = f.store.run(result.latestRun);
  assert.equal(run.turns, 2); assert.equal(mock.requests.length, 2);
  assert.equal((await snapshot(f.root)).hash, base.hash); stopped(f, run);
});

test('OpenCode real: el dependiente recibe el cambio aceptado de API antes de ejecutar', { timeout: 120000 }, async t => {
  const f = await coordinationFixture(t); f.spec.coordination.children[1].dependencies = ['api'];
  const task = f.store.create(f.spec), mock = await provider(t, async request => {
    if (request.key === 'client' && request.first) {
      assert.match(await readFile(path.join(request.spec.workspace, 'api.mjs'), 'utf8'), /42/);
      assert.equal(request.profile.delegation.dependencies.length, 1);
    }
  });
  const result = await execute(f.store, task.id, options(f, mock));
  assert.equal(result.status, 'completed', result.reason); assert.deepEqual(mock.errors, []);
  stopped(f, f.store.run(result.latestRun));
});

test('OpenCode real: cancelar tras efectos detiene ambos motores y deja la base sin publicar', { timeout: 120000 }, async t => {
  const f = await coordinationFixture(t), base = await snapshot(f.root), abort = new AbortController();
  let effects = 0;
  const mock = await provider(t, request => {
    if (!request.first && ++effects === 2) abort.abort(new Error('Cancelación coordinada de prueba'));
  });
  const task = f.store.create(f.spec), result = await execute(f.store, task.id, { ...options(f, mock), signal: abort.signal });
  assert.equal(result.status, 'cancelled', result.reason); assert.equal(effects, 2);
  assert.equal((await snapshot(f.root)).hash, base.hash); stopped(f, f.store.run(result.latestRun));
});

test('OpenCode real: dos hijos aceptados no publican una integración que falla', { timeout: 120000 }, async t => {
  const f = await coordinationFixture(t);
  await writeFile(path.join(f.root, 'check.mjs'), 'process.exit(1);\n');
  const base = await snapshot(f.root), task = f.store.create(f.spec), mock = await provider(t);
  const result = await execute(f.store, task.id, options(f, mock));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /conjunta/);
  const run = f.store.run(result.latestRun);
  assert.ok(run.children.every(c => f.store.task(c.taskId).status === 'completed'));
  assert.equal((await snapshot(f.root)).hash, base.hash); stopped(f, run);
});
