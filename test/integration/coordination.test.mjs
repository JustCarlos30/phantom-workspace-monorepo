import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { execute } from '../../src/runtime.mjs';
import { Knowledge } from '../../src/knowledge.mjs';
import { Skills } from '../../src/skills.mjs';
import { snapshot, hash } from '../../src/workspace.mjs';
import { coordinationFixture, assertPersonal, withDependencyChecks, dependencyMarker } from '../coordination-helpers.mjs';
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

test('OpenCode real: A aceptado y B bloqueado por el límite agregado; ampliar el padre y reintentar ejecuta solo B', { timeout: 180000 }, async t => {
  const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1; f.spec.budget.maxTurns = 3;
  const base = await snapshot(f.root), task = f.store.create(f.spec), mock = await provider(t);
  const first = await execute(f.store, task.id, options(f, mock));
  assert.equal(first.status, 'blocked'); assert.match(first.reason, /agregado de turns/);
  const firstRun = f.store.run(first.latestRun), api = firstRun.children.find(c => c.key === 'api');
  assert.equal(f.store.task(api.taskId).status, 'completed');
  assert.equal((await snapshot(f.root)).hash, base.hash); stopped(f, firstRun);
  const apiRequests = mock.requests.filter(r => r.key === 'api').length;
  assert.equal(apiRequests, 2);
  f.store.amendBudget(task.id, { maxTurns: 8, reason: 'El cliente necesitaba más turnos agregados' });
  const second = await execute(f.store, task.id, options(f, mock));
  assert.equal(second.status, 'completed', second.reason); assert.deepEqual(mock.errors, []);
  assert.equal(mock.requests.filter(r => r.key === 'api').length, apiRequests, 'El modelo de A no vuelve a ejecutarse');
  const run = f.store.run(second.latestRun), link = run.children.find(c => c.key === 'api');
  assert.equal(link.taskId, api.taskId); assert.equal(link.reusedFrom.parentRunId, first.latestRun);
  assert.equal(run.turns, 2); assert.equal(run.usage.reports.length, 2); assert.equal(run.usage.reused.length, 1); assert.equal(run.usage.history.length, 1);
  assert.equal(run.usage.reused[0].reports.length, 2);
  assert.match(await readFile(path.join(f.root, 'api.mjs'), 'utf8'), /42/); assert.match(await readFile(path.join(f.root, 'client.mjs'), 'utf8'), /payload\.value/);
  assert.equal((await snapshot(f.root)).index, base.index); assert.equal((await snapshot(f.root)).revision, base.revision);
  assert.equal(run.result.snapshot, (await snapshot(f.root)).hash); await assertPersonal(assert, f.root); stopped(f, run);
});

test('OpenCode real: el contexto común llega solo a cada hijo, se deduplica contra las instrucciones y el prompt permite releer', { timeout: 120000 }, async t => {
  const f = await coordinationFixture(t), agents = '# Instrucciones\nPreservar el contrato público existente.\n';
  await writeFile(path.join(f.root, 'AGENTS.md'), agents);
  const digest = async file => hash(await readFile(path.join(f.root, file)));
  f.spec.coordination.context = { summary: 'Exploración inicial acotada', sources: [{ path: 'AGENTS.md', sha256: hash(agents) },
    { path: 'api-check.mjs', sha256: await digest('api-check.mjs'), children: ['api'] }, { path: 'client-check.mjs', sha256: await digest('client-check.mjs'), children: ['client'] }] };
  const base = await snapshot(f.root), task = f.store.create(f.spec), mock = await provider(t);
  const result = await execute(f.store, task.id, options(f, mock));
  assert.equal(result.status, 'completed', result.reason); assert.deepEqual(mock.errors, []);
  const run = f.store.run(result.latestRun), manifest = JSON.parse(await readFile(path.join(run.artifacts, 'context-manifest.json'), 'utf8')), firsts = mock.requests.filter(r => r.first);
  assert.equal(firsts.length, 2); assert.equal(manifest.metrics.sources, 3);
  for (const request of firsts) {
    const own = `${request.key}-check.mjs`, other = `${request.key === 'api' ? 'client' : 'api'}-check.mjs`, { context } = request.profile.delegation;
    assert.deepEqual(context.sources.map(s => s.path), ['AGENTS.md', own]);
    assert.equal(JSON.stringify(request.profile.delegation).includes(other), false, 'El hijo no recibe fuentes de su hermano');
    const [instructions, mine] = context.sources;
    assert.equal(request.profile.sources[0].path, 'AGENTS.md'); assert.equal(request.profile.sources[0].text, agents);
    assert.equal(instructions.sha256, hash(agents)); assert.equal(instructions.text, undefined); assert.equal(instructions.textRef, '#/sources/0/text');
    assert.equal(mine.status, 'delivered'); assert.equal(mine.sha256, await digest(own)); assert.match(mine.text, /assert/);
    assert.ok(request.profile.contextFiles.some(file => file.path === own && file.origin === 'delegation.context' && file.hash === mine.sha256));
    assert.equal(context.manifest, manifest.hash); assert.equal(context.summary, 'Exploración inicial acotada');
    const prompt = JSON.stringify(request.body.messages);
    assert.match(prompt, /delegation\.context es contexto común/); assert.match(prompt, /Read sigue disponible ante cambios, dudas o compactación/);
  }
  assert.equal((await snapshot(f.root)).index, base.index); assert.equal((await snapshot(f.root)).revision, base.revision); stopped(f, run);
});

test('OpenCode real: dos hijos aislados y la integración ejecutan checks que importan una dependencia real instalada', { timeout: 120000 }, async t => {
  const f = await coordinationFixture(t), modules = await withDependencyChecks(f), manifest = path.join(modules, 'jsonc-parser', 'package.json');
  const base = await snapshot(f.root), before = await readFile(manifest, 'utf8'), task = f.store.create(f.spec), mock = await provider(t);
  const result = await execute(f.store, task.id, options(f, mock));
  assert.equal(result.status, 'completed', result.reason); assert.deepEqual(mock.errors, []);
  const run = f.store.run(result.latestRun), marker = new RegExp(dependencyMarker);
  assert.equal(run.children.length, 2);
  for (const link of run.children) {
    const child = f.store.task(link.taskId), attempt = f.store.run(child.latestRun);
    assert.notEqual(child.contract.workspace, f.root); assert.equal((await lstat(path.join(child.contract.workspace, 'node_modules'))).isSymbolicLink(), true);
    const proof = JSON.parse(await readFile(path.join(attempt.artifacts, 'verification-0.json'), 'utf8')).checks[0];
    assert.equal(proof.passed, true); assert.match(proof.stdout, marker, 'El check del hijo ejecutó la importación real');
  }
  for (const name of ['integration-checks.json', 'verification-0.json']) {
    const proof = JSON.parse(await readFile(path.join(run.artifacts, name), 'utf8')).checks[0];
    assert.equal(proof.passed, true); assert.match(proof.stdout, marker);
  }
  const final = await snapshot(f.root);
  assert.equal(final.index, base.index); assert.equal(final.revision, base.revision); assert.equal(run.result.snapshot, final.hash);
  assert.equal(await readFile(manifest, 'utf8'), before); assert.equal((await lstat(path.join(f.root, 'node_modules'))).isSymbolicLink(), true); stopped(f, run);
});

test('OpenCode real: dos hijos aceptados no publican una integración que falla',{ timeout: 120000 }, async t => {
  const f = await coordinationFixture(t);
  await writeFile(path.join(f.root, 'check.mjs'), 'process.exit(1);\n');
  const base = await snapshot(f.root), task = f.store.create(f.spec), mock = await provider(t);
  const result = await execute(f.store, task.id, options(f, mock));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /conjunta/);
  const run = f.store.run(result.latestRun);
  assert.ok(run.children.every(c => f.store.task(c.taskId).status === 'completed'));
  assert.equal((await snapshot(f.root)).hash, base.hash); stopped(f, run);
});
