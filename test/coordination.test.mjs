import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, chmod, unlink, access } from 'node:fs/promises';
import { linkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { contract } from '../src/contract.mjs';
import { Knowledge } from '../src/knowledge.mjs';
import { Toolkit } from '../src/toolkit-mcp.mjs';
import { cliFile } from '../src/package-info.mjs';
import { executeCoordinated } from '../src/coordination.mjs';
import { execute } from '../src/runtime.mjs';
import { snapshot, projectIdentity } from '../src/workspace.mjs';
import { captureFiles, createWorktree } from '../src/worktrees.mjs';
import { coordinationFixture, testExecutor, assertPersonal, git } from './coordination-helpers.mjs';

const options = (f, hooks) => ({ artifacts: path.join(f.home, 'artifacts'), model: 'fixture/fixture-model', knowledge: null, skills: null, executeChild: testExecutor(f, hooks) });

test('el plan exige propietarios disjuntos, checks del conjunto y un DAG de hijos directos', async t => {
  const f = await coordinationFixture(t);
  assert.equal(contract(f.spec).coordination.children.length, 2);
  for (const alter of [
    s => { s.coordination.children[1].key = 'api'; },
    s => { s.coordination.children[1].scope = ['api.mjs']; },
    s => { s.coordination.children[1].scope = ['other.mjs']; },
    s => { s.coordination.children[1].dependencies = ['missing']; },
    s => { s.coordination.children[0].dependencies = ['client']; s.coordination.children[1].dependencies = ['api']; },
    s => { s.coordination.children[0].coordination = {}; },
    s => { s.coordination.children[0].checks[0].protect.push('client.mjs'); },
    s => { s.checks = []; }, s => { s.coordination.maxConcurrency = 5; },
    s => { s.budget.maxRepairs = 1; }, s => { s.lane = 'direct'; },
  ]) { const copy = structuredClone(f.spec); alter(copy); assert.throws(() => contract(copy)); }
});

test('la CLI registra un plan explícito y conserva los contratos de los hijos', async t => {
  const f = await coordinationFixture(t), file = path.join(f.home, 'plan.json');
  await writeFile(file, JSON.stringify(f.spec.coordination));
  const output = execFileSync(process.execPath, [cliFile, 'card', 'Integrar', '--workspace', f.root, '--data', path.join(f.home, 'state'),
    '--scope', 'api.mjs', '--scope', 'client.mjs', '--check', JSON.stringify([process.execPath, 'check.mjs']), '--protect', 'check.mjs', '--plan', file, '--json'], { encoding: 'utf8' });
  const task = JSON.parse(output);
  assert.equal(task.kind, 'card'); assert.equal(task.status, 'ready');
  assert.equal(f.store.task(task.id).contract.coordination.children.length, 2);
});

test('preflight coordinado rechaza regresiones, cero tests y efectos antes de ejecutar hijos', async t => {
  for (const mode of ['regression', 'zero', 'effect', 'background']) await t.test(mode, async t => {
    const f = await coordinationFixture(t);
    if (mode === 'regression') f.spec.checks[0].kind = 'regression';
    if (mode === 'zero') {
      await writeFile(path.join(f.root, 'proof.test.mjs'), "import test from 'node:test'; test('must-run',()=>{});\n");
      f.spec.checks = [{ name: 'Prueba filtrada', argv: [process.execPath, '--test', '--test-name-pattern=absent', 'proof.test.mjs'], protect: ['proof.test.mjs'] }];
    }
    if (mode === 'effect') f.spec.checks = [{ name: 'Efecto', argv: [process.execPath, '-e', "require('node:fs').writeFileSync('extra.txt','efecto')"] }];
    if (mode === 'background') f.spec.checks = [{ name: 'Fondo', argv: [process.execPath, '-e', "const {spawn}=require('node:child_process');spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});setTimeout(()=>process.exit(0),100);"] }];
    const base = await snapshot(f.root), task = f.store.create(f.spec);
    const result = await executeCoordinated(f.store, task.id, { ...options(f), executeChild: () => assert.fail('No debe llamar a un hijo') });
    assert.equal(result.status, 'blocked');
    const run = f.store.run(result.latestRun);
    assert.equal(run.children.length, 0); assert.equal(run.turns, 0); assert.equal((await snapshot(f.root)).hash, base.hash);
  });
});

test('worktrees reproducen índice, modificaciones, altas, bajas, binarios y modos sin tocar HEAD', async t => {
  const f = await coordinationFixture(t);
  await writeFile(path.join(f.root, 'binary.bin'), Buffer.from([0, 255, 1, 128])); git(f.root, 'add', 'binary.bin');
  await chmod(path.join(f.root, 'api.mjs'), 0o755); await unlink(path.join(f.root, 'client.mjs'));
  const base = await snapshot(f.root), target = path.join(f.home, 'child');
  await createWorktree(f.root, target, base, await captureFiles(f.root, base));
  assert.equal((await snapshot(target)).hash, base.hash);
  assert.equal((await snapshot(f.root)).hash, base.hash);
  assert.equal((await projectIdentity(target)).id, (await projectIdentity(f.root)).id);
  assert.deepEqual(await readFile(path.join(target, 'binary.bin')), Buffer.from([0, 255, 1, 128]));
  await assert.rejects(access(path.join(target, 'ignored.txt')));
  await writeFile(path.join(target, 'personal.txt'), 'Solo el hijo'); await assertPersonal(assert, f.root);
});

test('dos hijos se solapan, preservan trabajo previo y solo publican el conjunto verificado', async t => {
  const f = await coordinationFixture(t), base = await snapshot(f.root);
  let release, started = 0; const both = new Promise(resolve => { release = resolve; });
  const task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f, { start: async child => {
    assert.equal((await snapshot(f.root)).hash, base.hash);
    assert.equal((await snapshot(child.contract.workspace)).hash, base.hash);
    if (++started === 2) release(); await both;
  } }));
  assert.equal(result.status, 'completed', result.reason); assert.equal(started, 2);
  const run = f.store.run(result.latestRun);
  assert.equal(run.turns, 2); assert.equal(run.tools, 2); assert.equal(run.usage.reports.length, 2);
  assert.equal(run.children.length, 2); assert.equal(run.evidence.length, 2);
  assert.equal(run.result.snapshot, (await snapshot(f.root)).hash); assert.equal((await snapshot(f.root)).index, base.index);
  assert.equal((await snapshot(f.root)).revision, base.revision); await assertPersonal(assert, f.root);
  const events = f.store.events(task.id);
  assert.ok(events.find(e => e.type === 'integration.publication_intended').seq > events.filter(e => e.type === 'child.delivery_accepted').at(-1).seq);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

for (const [status, sessionId] of [['met', 'coordinated-judge'], ['met', undefined], ['unmet', 'rejected-judge']]) {
  test(`judge coordinado persiste sesión explícita o null: ${status}/${sessionId ?? 'unknown'}`, async t => {
    const f = await coordinationFixture(t), base = await snapshot(f.root);
    const task = f.store.create({ ...f.spec, judge: { requirements: ['API y cliente cumplen juntos'] } });
    const usage = { reports: [{ messageId: 'judge-message', provider: 'fixture', model: 'fixture-model', tokens: { input: 7, output: 3 }, cost: 0 }] };
    const result = await executeCoordinated(f.store, task.id, { ...options(f), judge: async ({ items }) => ({
      verdicts: items.map(({ id }) => ({ id, status, evidence: 'api.mjs:1 y client.mjs:1; fixture' })), summary: 'Fixture de correlación', usage, sessionId,
    }) });
    assert.equal(result.status, status === 'met' ? 'completed' : 'blocked', result.reason);
    const run = f.store.run(result.latestRun), evidence = JSON.parse(await readFile(run.judge.file, 'utf8'));
    assert.equal(run.judge.sessionId, sessionId ?? null);
    assert.equal(evidence.sessionId, run.judge.sessionId);
    assert.equal(run.judge.passed, status === 'met');
    assert.deepEqual(run.judge.usage, usage);
    assert.deepEqual(run.usage.reports.filter(report => report.role === 'judge'), [{ ...usage.reports[0], role: 'judge', taskId: task.id, runId: run.id }]);
    assert.equal(f.store.events(task.id).some(event => event.type === 'integration.publication_intended'), status === 'met');
    if (status === 'unmet') {
      assert.match(result.reason, /judge_rejected/);
      assert.equal((await snapshot(f.root)).hash, base.hash);
    }
  });
}

test('un dependiente arranca con la entrega exacta de sus antecesores', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.children[1].dependencies = ['api'];
  const task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f, { start: async (child, opts) => {
    if (child.childKey !== 'client') return;
    assert.match(await readFile(path.join(child.contract.workspace, 'api.mjs'), 'utf8'), /42/);
    assert.equal(opts.delegation.dependencies.length, 1);
    assert.equal(f.store.task(opts.delegation.dependencies[0].taskId).status, 'completed');
  } }));
  assert.equal(result.status, 'completed', result.reason);
});

test('una base hija alterada antes de iniciar el ejecutor bloquea sin llamar al modelo', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1;
  const base = await snapshot(f.root), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, { ...options(f), executeChild: async (id, childOptions) => {
    const child = f.store.task(id);
    await writeFile(path.join(child.contract.workspace, 'notes.txt'), 'Contexto ajeno inyectado\n');
    return execute(f.store, id, { ...options(f), ...childOptions, binary: '/bin/false' });
  } });
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /delegation_base_changed/);
  const run = f.store.run(result.latestRun);
  assert.equal(run.turns, 0); assert.ok(run.children.every(c => !f.store.task(c.taskId).latestRun));
  assert.equal((await snapshot(f.root)).hash, base.hash);
});

test('el MCP muestra hijos del mismo proyecto y respeta el ámbito worktree y otros repositorios', async t => {
  const f = await coordinationFixture(t), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f));
  assert.equal(result.status, 'completed', result.reason);
  const toolkit = new Toolkit({ data: path.join(f.home, 'state'), workspace: f.root });
  try {
    const visible = await toolkit.call('tasks', { operation: 'show', id: task.id });
    assert.equal(visible.run.children.length, 2); assert.ok(visible.run.children.every(c => c.status === 'completed'));
    const childId = visible.run.children[0].taskId;
    const child = await toolkit.call('tasks', { operation: 'show', id: childId });
    assert.equal(child.id, childId);
    assert.equal(child.project.id, visible.project.id);
    assert.equal(child.parentTaskId, task.id);
    await assert.rejects(toolkit.call('tasks', { operation: 'show', id: childId, scope: 'worktree' }), /task_scope/);
    const other = await coordinationFixture(t), foreign = f.store.create(other.spec);
    assert.notEqual(foreign.project.id, visible.project.id);
    for (const scope of ['project', 'worktree']) {
      await assert.rejects(toolkit.call('tasks', { operation: 'show', id: foreign.id, scope }), /task_scope/);
    }
  } finally { toolkit.close(); }
});

test('la recuperación heredada mantiene alcance, vigencia y presupuesto de normas', async t => {
  const f = await coordinationFixture(t), memory = new Knowledge(path.join(f.home, 'state/knowledge.sqlite'));
  t.after(() => memory.close());
  const rule = await memory.add(f.root, { key: 'policy', kind: 'rule', title: 'Norma', body: 'Norma del workspace original '.repeat(90), scope: 'api.mjs' });
  const base = await snapshot(f.root), target = path.join(f.home, 'inherited');
  await createWorktree(f.root, target, base, await captureFiles(f.root, base));
  const inheritedRules = (await memory.recall(f.root, { scopes: ['api.mjs'] })).rules;
  assert.equal((await memory.recall(target, { scopes: ['api.mjs'] })).rules.length, 0);
  assert.equal((await memory.contextPacket(target, { scopes: ['api.mjs'], inheritedRules })).memory.rules[0].id, rule.id);
  assert.equal((await memory.recall(target, { scopes: ['client.mjs'], inheritedRules })).rules.length, 0);
  await assert.rejects(memory.recall(target, { scopes: ['api.mjs'], inheritedRules, maxBytes: 1024 }), /memory_budget/);
  await memory.retire(f.root, rule.id, rule.revision);
  await assert.rejects(memory.recall(target, { scopes: ['api.mjs'], inheritedRules }), /memory_changed/);
});

test('el plazo agregado cancela trabajo en curso sin publicar ni dejar leases activos', async t => {
  const f = await coordinationFixture(t); f.spec.budget.timeoutMs = 2000;
  const base = await snapshot(f.root), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f, { written: async (_child, { signal }) => delay(10000, null, { signal }) }));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /tiempo agregado/);
  assert.equal((await snapshot(f.root)).hash, base.hash);
  assert.ok(f.store.run(result.latestRun).children.every(c => !['ready', 'running', 'verifying'].includes(f.store.task(c.taskId).status)));
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

test('éxitos individuales no cierran al padre si falla la comprobación conjunta', async t => {
  const f = await coordinationFixture(t);
  await writeFile(path.join(f.root, 'check.mjs'), 'process.exit(1);\n');
  const base = await snapshot(f.root), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /conjunta/);
  assert.equal((await snapshot(f.root)).hash, base.hash);
  assert.ok(f.store.run(result.latestRun).children.every(c => f.store.task(c.taskId).status === 'completed'));
  assert.equal(f.store.events(task.id).some(e => e.type === 'integration.publication_intended'), false);
});

test('una entrega aceptada que cambia mientras corre su dependiente se rechaza', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.children[1].dependencies = ['api'];
  const base = await snapshot(f.root), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f, { start: async child => {
    if (child.childKey !== 'client') return;
    const api = f.store.run(f.store.task(task.id).latestRun).children.find(c => c.key === 'api');
    await writeFile(path.join(api.workspace, 'api.mjs'), 'Entrega alterada\n');
  } }));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /workspace_changed/);
  assert.equal((await snapshot(f.root)).hash, base.hash);
});

test('un cambio ajeno de la base impide publicar sin sobrescribirlo', async t => {
  const f = await coordinationFixture(t), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f, { written: async child => {
    if (child.childKey === 'api') await writeFile(path.join(f.root, 'personal.txt'), 'Cambio concurrente\n');
  } }));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /workspace_changed/);
  assert.equal(await readFile(path.join(f.root, 'personal.txt'), 'utf8'), 'Cambio concurrente\n');
  assert.match(await readFile(path.join(f.root, 'api.mjs'), 'utf8'), /value: 0/);
});

test('el presupuesto agregado rechaza antes del efecto y cancela hermanos pendientes', async t => {
  const f = await coordinationFixture(t); f.spec.budget.maxTurns = 1;
  const base = await snapshot(f.root), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f, { written: async (_child, { signal }) => delay(5000, null, { signal }) }));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /agregado de turns/);
  const run = f.store.run(result.latestRun);
  assert.equal(run.turns, 1); assert.ok(run.tools <= 1);
  assert.ok(run.children.every(c => ['blocked', 'cancelled'].includes(f.store.task(c.taskId).status)));
  assert.equal((await snapshot(f.root)).hash, base.hash);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

test('cancelar el padre drena los dos hijos activos antes de cerrar', async t => {
  const f = await coordinationFixture(t), abort = new AbortController();
  let effects = 0;
  const base = await snapshot(f.root), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, { ...options(f, { written: async (_child, { signal }) => {
    if (++effects === 2) abort.abort(new Error('Cancelación de la card'));
    await delay(5000, null, { signal });
  } }), signal: abort.signal });
  assert.equal(result.status, 'cancelled'); assert.equal(effects, 2);
  assert.ok(f.store.run(result.latestRun).children.every(c => f.store.task(c.taskId).status === 'cancelled'));
  assert.equal((await snapshot(f.root)).hash, base.hash);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

test('un hijo fallido cancela su dependiente antes de arrancarlo', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.children[1].dependencies = ['api'];
  const base = await snapshot(f.root), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f, { written: async child => {
    assert.equal(child.childKey, 'api'); throw new Error('Entrega incompleta');
  } }));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /Entrega incompleta/);
  const children = f.store.run(result.latestRun).children.map(c => f.store.task(c.taskId));
  assert.equal(children[0].status, 'blocked'); assert.equal(children[1].status, 'cancelled');
  assert.equal(children[1].latestRun, null); assert.equal((await snapshot(f.root)).hash, base.hash);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

test('el padre no puede cerrar con hijos activos ni con evidencia individual incompleta', async t => {
  const f = await coordinationFixture(t), task = f.store.create(f.spec), base = await snapshot(f.root);
  const parent = f.store.begin(task.id, base, f.root), child = task.contract.coordination.children[0];
  const { key, ...spec } = child;
  const created = f.store.createChild(parent.id, key, { ...spec, lane: 'direct', workspace: path.join(f.home, 'child') });
  assert.throws(() => f.store.finish(parent.id, 'blocked', 'demasiado pronto'), /hijos pendientes/);
  f.store.cancel(created.id); f.store.phase(parent.id, 'verifying');
  f.store.evidence(parent.id, { passed: true, snapshot: base.hash, children: [] });
  assert.throws(() => f.store.finish(parent.id, 'completed', 'incorrecto', { snapshot: base.hash }), /entregas hijas/);
  f.store.finish(parent.id, 'blocked', 'Prueba resuelta');
  assert.throws(() => f.store.begin(created.id, base, created.contract.workspace), /cancelled/);
});

test('una prueba verde del worktree de integración no acredita publicación en el original', async t => {
  const f = await coordinationFixture(t), task = f.store.create(f.spec), base = await snapshot(f.root);
  const parent = f.store.begin(task.id, base, f.root), receipts = [];
  for (const { key, ...fields } of task.contract.coordination.children) {
    const child = f.store.createChild(parent.id, key, { ...fields, lane: 'direct', workspace: path.join(f.home, key) });
    const attempt = f.store.begin(child.id, base, child.contract.workspace);
    f.store.phase(attempt.id, 'verifying'); f.store.evidence(attempt.id, { passed: true, snapshot: base.hash });
    f.store.finish(attempt.id, 'completed', 'Entrega individual', { snapshot: base.hash });
    receipts.push({ key, taskId: child.id, runId: attempt.id, snapshot: base.hash });
  }
  f.store.phase(parent.id, 'verifying');
  f.store.evidence(parent.id, { stage: 'integration', passed: true, snapshot: base.hash, children: receipts });
  assert.throws(() => f.store.finish(parent.id, 'completed', 'No publicado', { snapshot: base.hash }), /workspace publicado/);
  f.store.finish(parent.id, 'blocked', 'Prueba resuelta');
});

test('un fallo durante la publicación conserva efectos propios y registra un desenlace bloqueado', async t => {
  const f = await coordinationFixture(t), task = f.store.create(f.spec);
  const originalEvent = f.store.event.bind(f.store); let injected = false;
  f.store.event = (...args) => {
    originalEvent(...args);
    if (args[2] === 'integration.file_observed' && !injected) {
      injected = true;
      linkSync(path.join(f.root, 'client.mjs'), path.join(f.home, 'external-hardlink'));
    }
  };
  const result = await executeCoordinated(f.store, task.id, options(f));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /hardlinks/);
  assert.equal(f.store.run(result.latestRun).result.publicationObserved, true);
  assert.match(await readFile(path.join(f.root, 'api.mjs'), 'utf8'), /42/);
  assert.match(await readFile(path.join(f.root, 'client.mjs'), 'utf8'), /missing/);
  assert.ok(f.store.events(task.id).some(e => e.type === 'integration.file_intended'));
});
