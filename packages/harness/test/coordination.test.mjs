import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, chmod, unlink, access, symlink, lstat, readlink, realpath } from 'node:fs/promises';
import { linkSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { contract } from '../src/contract.mjs';
import { Knowledge } from '../src/knowledge.mjs';
import { Toolkit } from '../src/toolkit-mcp.mjs';
import { cliFile } from '../src/package-info.mjs';
import { executeCoordinated } from '../src/coordination.mjs';
import { recover, recoveryStatus } from '../src/recovery.mjs';
import { processIdentity } from '../src/process-identity.mjs';
import { execute } from '../src/runtime.mjs';
import { snapshot, projectIdentity, hash } from '../src/workspace.mjs';
import { captureFiles, createWorktree } from '../src/worktrees.mjs';
import { coordinationFixture, testExecutor, assertPersonal, git, fixed, withDependencyChecks, dependencyMarker } from './coordination-helpers.mjs';
import { fixture } from './helpers.mjs';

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

test('con límites superiores a 100 cada petición se cobra y el guard rechaza antes del efecto al agotar el límite local', async t => {
  const f = await fixture(t);
  const task = f.store.create({ ...f.spec, budget: { ...f.spec.budget, maxTurns: 150, maxTools: 600 } });
  const run = f.store.begin(task.id, await snapshot(f.root), f.root);
  for (let i = 0; i < 150; i++) f.store.consume(run.id, 'model');
  assert.throws(() => f.store.consume(run.id, 'model'), /Presupuesto local de turns agotado/);
  for (let i = 0; i < 600; i++) f.store.consume(run.id, 'tool');
  assert.throws(() => f.store.consume(run.id, 'tool'), /Presupuesto local de tools agotado/);
  const after = f.store.run(run.id);
  assert.equal(after.turns, 150); assert.equal(after.tools, 600);
});

test('el padre sin límites explícitos deriva la suma de los hijos, completa y cobra cada petición al hijo y al padre', async t => {
  const f = await coordinationFixture(t);
  delete f.spec.budget.maxTurns; delete f.spec.budget.maxTools;
  f.spec.coordination.children.forEach(child => { child.budget.maxTurns = 150; child.budget.maxTools = 700; });
  const task = f.store.create(f.spec);
  assert.deepEqual([task.contract.budget.maxTurns, task.contract.budget.maxTools], [300, 1400]);
  const result = await executeCoordinated(f.store, task.id, options(f));
  assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun);
  assert.equal(run.turns, 2); assert.equal(run.tools, 2);
  assert.deepEqual(run.children.map(c => f.store.run(f.store.task(c.taskId).latestRun).turns), [1, 1]);
  assert.deepEqual(f.store.task(task.id).contract.budget, task.contract.budget);
});

test('un tope explícito del padre inferior a la capacidad local de los hijos se conserva y agota el agregado', async t => {
  const f = await coordinationFixture(t);
  f.spec.budget.maxTurns = 1; f.spec.budget.maxTools = 12;
  f.spec.coordination.children.forEach(child => { child.budget.maxTurns = 500; });
  const task = f.store.create(f.spec);
  assert.equal(task.contract.budget.maxTurns, 1);
  const result = await executeCoordinated(f.store, task.id, options(f, { written: async (_child, { signal }) => delay(5000, null, { signal }) }));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /agregado de turns/);
  assert.equal(f.store.run(result.latestRun).turns, 1);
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

// --- Fase 2: reutilización de entregas aceptadas y aislamiento de fallos locales ---

const failChild = key => ({ written: async child => { if (child.childKey === key) throw new Error('Fallo inyectado'); } });
const retry = (f, task, hooks, extra) => executeCoordinated(f.store, task.id, { ...options(f, hooks), ...extra });
const linkOf = (f, runId, key) => f.store.run(runId).children.find(c => c.key === key);
const rejectedReuse = async (t, tamper, reason, { dependent = true } = {}) => {
  const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1;
  if (dependent) f.spec.coordination.children[1].dependencies = ['api'];
  const task = f.store.create(f.spec), base = await snapshot(f.root);
  const first = await executeCoordinated(f.store, task.id, options(f, failChild('client')));
  assert.equal(first.status, 'blocked');
  const api = linkOf(f, first.latestRun, 'api'), apiTask = f.store.task(api.taskId);
  assert.equal(apiTask.status, 'completed');
  await tamper({ f, task, first, apiTask, apiRun: f.store.run(apiTask.latestRun) });
  const after = await snapshot(f.root), started = [];
  const second = await retry(f, task, { start: async child => { started.push(child.childKey); } });
  assert.equal(second.status, 'blocked'); assert.match(second.reason, reason);
  assert.deepEqual(started, []);
  const run = f.store.run(second.latestRun);
  assert.equal(run.children.length, 0); assert.equal(run.turns, 0);
  assert.equal(f.store.events(task.id).some(e => e.type === 'integration.publication_intended' && e.run_id === run.id), false);
  const current = await snapshot(f.root);
  assert.equal(current.hash, after.hash); assert.equal(current.index, base.index); assert.equal(current.revision, base.revision);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
  return { f, task, run };
};

test('A aceptado y B fallido: el reintento ejecuta solo B, conserva la historia de A y completa con checks conjuntos', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1;
  const task = f.store.create(f.spec), base = await snapshot(f.root);
  const first = await executeCoordinated(f.store, task.id, options(f, failChild('client')));
  assert.equal(first.status, 'blocked'); assert.match(first.reason, /Fallo inyectado/);
  const api = linkOf(f, first.latestRun, 'api'), apiTask = structuredClone(f.store.task(api.taskId));
  const apiRun = structuredClone(f.store.run(apiTask.latestRun)), firstRun = structuredClone(f.store.run(first.latestRun));
  const started = [], second = await retry(f, task, { start: async child => { started.push(child.childKey); } });
  assert.equal(second.status, 'completed', second.reason); assert.deepEqual(started, ['client']);
  assert.deepEqual(f.store.task(api.taskId), apiTask); assert.deepEqual(f.store.run(apiTask.latestRun), apiRun); assert.deepEqual(f.store.run(first.latestRun), firstRun);
  const run = f.store.run(second.latestRun), link = linkOf(f, run.id, 'api');
  assert.equal(link.taskId, api.taskId);
  assert.deepEqual(link.reusedFrom, { parentRunId: first.latestRun, runId: apiTask.latestRun, previousRunId: first.latestRun, chain: [first.latestRun] });
  assert.equal(run.turns, 1); assert.equal(run.tools, 1);
  assert.equal(f.store.task(linkOf(f, run.id, 'client').taskId).parentRunId, run.id);
  assert.equal(run.evidence[0].stage, 'integration'); assert.equal(run.evidence.at(-1).stage, 'publication'); assert.ok(run.evidence.at(-1).passed);
  const events = f.store.events(task.id).filter(e => e.run_id === run.id);
  assert.deepEqual(events.filter(e => e.type === 'child.started').map(e => e.data.key), ['client']);
  assert.equal(events.filter(e => e.type === 'child.reused').length, 1);
  assert.match(await readFile(path.join(f.root, 'api.mjs'), 'utf8'), /42/); assert.match(await readFile(path.join(f.root, 'client.mjs'), 'utf8'), /payload\.value/);
  const final = await snapshot(f.root);
  assert.equal(final.index, base.index); assert.equal(final.revision, base.revision); assert.equal(run.result.snapshot, final.hash); await assertPersonal(assert, f.root);
  assert.equal(f.store.recoveryTree(task.id).members.length, 3);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

test('tres intentos conservan la procedencia transitiva de una entrega reutilizada', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1;
  const task = f.store.create(f.spec);
  const first = await executeCoordinated(f.store, task.id, options(f, failChild('client')));
  const second = await retry(f, task, failChild('client'));
  assert.equal(first.status, 'blocked'); assert.equal(second.status, 'blocked');
  const tree = f.store.recoveryTree(task.id);
  assert.deepEqual(tree.members.map(m => m.task.status), ['blocked', 'completed', 'blocked']);
  const third = await retry(f, task, {});
  assert.equal(third.status, 'completed', third.reason);
  const origin = linkOf(f, first.latestRun, 'api'), middle = linkOf(f, second.latestRun, 'api'), last = linkOf(f, third.latestRun, 'api');
  assert.deepEqual([origin.taskId, middle.taskId], [last.taskId, last.taskId]);
  assert.deepEqual(middle.reusedFrom.chain, [first.latestRun]);
  assert.deepEqual(last.reusedFrom, { parentRunId: first.latestRun, runId: f.store.task(last.taskId).latestRun, previousRunId: second.latestRun, chain: [first.latestRun, second.latestRun] });
  assert.equal(f.store.task(last.taskId).parentRunId, first.latestRun);
  assert.equal(f.store.events(task.id).filter(e => e.type === 'child.reused').length, 2);
  assert.equal(f.store.run(third.latestRun).usage.history.length, 2);
  assert.equal(f.store.recoveryTree(task.id).members.length, 3);
});

test('una entrega cuyo worktree cambió tras aceptarse bloquea el reintento antes de ejecutar o publicar', async t => {
  await rejectedReuse(t, async ({ apiTask }) => writeFile(path.join(apiTask.contract.workspace, 'api.mjs'), 'Entrega alterada\n'), /reuse_invalid: api: workspace_changed/);
});

for (const [name, tamper, reason] of [
  ['con bytes forjados', async file => { const delivery = JSON.parse(await readFile(file, 'utf8')); delivery.files['api.mjs'].content = Buffer.from('export const forjado = 1;\n').toString('base64'); await writeFile(file, JSON.stringify(delivery)); }, /evidencia corrupta: delivery-api\.json no coincide/],
  ['con un resumen forjado', async file => { const delivery = JSON.parse(await readFile(file, 'utf8')); delivery.summary = 'Resumen forjado'; await writeFile(file, JSON.stringify(delivery)); }, /evidencia corrupta: delivery-api\.json no coincide/],
  ['ilegible', async file => writeFile(file, '{no es json'), /evidencia corrupta: delivery-api\.json ilegible/],
]) {
  test(`el JSON de entrega ${name} se rechaza y no aporta autoridad`, async t => {
    await rejectedReuse(t, ({ f, first }) => tamper(path.join(f.store.run(first.latestRun).artifacts, 'delivery-api.json')), reason);
  });
}

test('evidencia aprobada revocada en el hijo bloquea el reuso', async t => {
  await rejectedReuse(t, ({ f, apiTask, apiRun }) => { apiRun.evidence.at(-1).passed = false; f.store.saveRun(apiRun); }, /reuse_invalid: api: el hijo no conserva evidencia aprobada/, { dependent: false });
});

test('una base ajena cambiada entre intentos bloquea el reuso con diagnóstico, sin tomarla como base silenciosa', async t => {
  const { f, run } = await rejectedReuse(t, ({ f }) => writeFile(path.join(f.root, 'notes.txt'), 'Cambio ajeno entre intentos\n'), /reuse_invalid: api: base_changed/);
  const report = JSON.parse(await readFile(path.join(run.artifacts, 'reuse.json'), 'utf8'));
  assert.equal(report.children.find(c => c.key === 'api').status, 'invalid');
  assert.ok(f.store.events(f.store.run(run.id).taskId).some(e => e.type === 'reuse.rejected' && e.run_id === run.id));
  assert.equal(await readFile(path.join(f.root, 'notes.txt'), 'utf8'), 'Cambio ajeno entre intentos\n');
});

for (const [name, change] of [['objetivo', plan => { plan.goal = 'Otro objetivo'; }], ['checks', plan => { plan.checks[0].name = 'Contrato distinto'; }]]) {
  test(`un cambio de ${name} del plan no se acepta por accidente al reutilizar`, async t => {
    await rejectedReuse(t, ({ f, task }) => { const stored = f.store.task(task.id); change(stored.contract.coordination.children[0]); f.store.saveTask(stored); }, /reuse_invalid: api: el objetivo, alcance o checks de la card cambiaron/, { dependent: false });
  });
}

test('ampliar el presupuesto del padre entre intentos no invalida una entrega idéntica', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1;
  const task = f.store.create(f.spec);
  const first = await executeCoordinated(f.store, task.id, options(f, failChild('client')));
  f.store.amendBudget(task.id, { maxTurns: 40, reason: 'Más margen agregado para el reintento' });
  const started = [], second = await retry(f, task, { start: async child => { started.push(child.childKey); } });
  assert.equal(second.status, 'completed', second.reason); assert.deepEqual(started, ['client']);
  const run = f.store.run(second.latestRun);
  assert.equal(run.contract.budget.maxTurns, 40); assert.equal(f.store.run(first.latestRun).contract.budget.maxTurns, 8);
  assert.ok(linkOf(f, run.id, 'api').reusedFrom);
});

test('el consumo del reintento no duplica el de la entrega reutilizada y conserva el historial con null para lo desconocido', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1;
  const task = f.store.create(f.spec);
  const first = await executeCoordinated(f.store, task.id, options(f, failChild('client')));
  const before = structuredClone(f.store.run(first.latestRun).usage);
  assert.equal(before.reports.length, 1); assert.equal(before.missing.length, 1); assert.equal(before.estimatedCost, null);
  const second = await retry(f, task, {}), run = f.store.run(second.latestRun);
  assert.equal(second.status, 'completed', second.reason);
  const client = linkOf(f, run.id, 'client'), api = linkOf(f, run.id, 'api');
  assert.deepEqual(run.usage.reports.map(r => r.taskId), [client.taskId]);
  assert.equal(run.usage.estimatedCost, 0);
  assert.equal(run.usage.reused.length, 1);
  assert.deepEqual([run.usage.reused[0].key, run.usage.reused[0].taskId, run.usage.reused[0].reports.length, run.usage.reused[0].turns, run.usage.reused[0].tokensSpent], ['api', api.taskId, 1, 1, null]);
  assert.equal(run.usage.history.length, 1);
  assert.deepEqual([run.usage.history[0].runId, run.usage.history[0].status, run.usage.history[0].reports, run.usage.history[0].estimatedCost, run.usage.history[0].tokensSpent, run.usage.history[0].turns], [first.latestRun, 'failed', 1, null, null, 2]);
  assert.deepEqual(f.store.run(first.latestRun).usage, before);
  assert.equal(run.turns, 1); assert.match(run.usage.note, /por intento/);
});

test('continue-independent aísla un fallo local, conserva la entrega válida y el reintento ejecuta solo lo faltante', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.failureMode = 'continue-independent';
  const base = await snapshot(f.root), task = f.store.create(f.spec);
  assert.equal(task.contract.coordination.failureMode, 'continue-independent');
  const first = await executeCoordinated(f.store, task.id, options(f, failChild('api')));
  assert.equal(first.status, 'blocked'); assert.match(first.reason, /continue-independent: api \(failed: Hijo api: Fallo inyectado\)/);
  const run = f.store.run(first.latestRun), states = run.result.childStates;
  assert.deepEqual(states.map(s => [s.key, s.status, s.scope]), [['api', 'failed', 'local'], ['client', 'completed', null]]);
  assert.match(states[0].reason, /Fallo inyectado/);
  assert.equal(f.store.task(states[1].taskId).status, 'completed');
  const events = f.store.events(task.id);
  assert.equal(events.filter(e => e.type === 'child.failed_local').length, 1);
  assert.deepEqual(events.find(e => e.type === 'coordination.failed').data.children.map(s => s.status), ['failed', 'completed']);
  assert.equal(events.some(e => e.type === 'integration.publication_intended'), false);
  assert.equal((await snapshot(f.root)).hash, base.hash);
  const started = [], second = await retry(f, task, { start: async child => { started.push(child.childKey); } });
  assert.equal(second.status, 'completed', second.reason); assert.deepEqual(started, ['api']);
  assert.equal(linkOf(f, second.latestRun, 'client').taskId, states[1].taskId);
  assert.ok(linkOf(f, second.latestRun, 'client').reusedFrom);
});

test('continue-independent marca no ejecutables a los dependientes de un fallo local sin arrancarlos', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.failureMode = 'continue-independent'; f.spec.coordination.children[1].dependencies = ['api'];
  const task = f.store.create(f.spec), started = [];
  const first = await executeCoordinated(f.store, task.id, options(f, { start: async child => { started.push(child.childKey); }, ...failChild('api') }));
  assert.equal(first.status, 'blocked'); assert.deepEqual(started, ['api']);
  const states = f.store.run(first.latestRun).result.childStates;
  assert.deepEqual(states.map(s => [s.key, s.status]), [['api', 'failed'], ['client', 'skipped']]);
  assert.match(states[1].reason, /Dependiente no ejecutable: falló api/);
  const client = f.store.task(states[1].taskId);
  assert.equal(client.status, 'cancelled'); assert.equal(client.latestRun, null); assert.match(client.reason, /Dependiente no ejecutable/);
  assert.ok(f.store.events(task.id).some(e => e.type === 'child.skipped' && e.data.blockedBy === 'api'));
  const second = await retry(f, task, {});
  assert.equal(second.status, 'completed', second.reason);
  assert.equal(f.store.run(second.latestRun).children.every(c => !c.reusedFrom), true);
});

test('el presupuesto agregado agotado cancela toda la ejecución aunque el modo sea continue-independent', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.failureMode = 'continue-independent'; f.spec.budget.maxTurns = 1;
  const base = await snapshot(f.root), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f, { written: async (_child, { signal }) => delay(5000, null, { signal }) }));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /agregado de turns/);
  const events = f.store.events(task.id);
  assert.equal(events.some(e => e.type === 'child.failed_local' || e.type === 'child.skipped'), false);
  assert.ok(f.store.run(result.latestRun).children.every(c => ['blocked', 'cancelled'].includes(f.store.task(c.taskId).status)));
  assert.equal((await snapshot(f.root)).hash, base.hash); assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

test('cancelar la card en continue-independent sigue deteniendo a todos los hijos', async t => {
  const f = await coordinationFixture(t), abort = new AbortController(); f.spec.coordination.failureMode = 'continue-independent';
  let effects = 0;
  const base = await snapshot(f.root), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, { ...options(f, { written: async (_child, { signal }) => {
    if (++effects === 2) abort.abort(new Error('Cancelación de la card'));
    await delay(5000, null, { signal });
  } }), signal: abort.signal });
  assert.equal(result.status, 'cancelled'); assert.equal(effects, 2);
  assert.equal(f.store.events(task.id).some(e => e.type === 'child.failed_local'), false);
  assert.equal((await snapshot(f.root)).hash, base.hash); assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

test('no se reutilizan entregas de otra card del mismo workspace', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1;
  const other = f.store.create(f.spec), mine = f.store.create(f.spec);
  assert.equal((await executeCoordinated(f.store, other.id, options(f, failChild('client')))).status, 'blocked');
  const started = [], result = await retry(f, mine, { start: async child => { started.push(child.childKey); } });
  assert.equal(result.status, 'completed', result.reason); assert.deepEqual(started, ['api', 'client']);
  assert.equal(f.store.run(result.latestRun).children.every(c => !c.reusedFrom && f.store.task(c.taskId).parentTaskId === mine.id), true);
});

test('un intento anterior con publicación parcial exige recover/verify y no se toma como base nueva', async t => {
  const f = await coordinationFixture(t), task = f.store.create(f.spec);
  const originalEvent = f.store.event.bind(f.store); let injected = false;
  f.store.event = (...args) => {
    originalEvent(...args);
    if (args[2] === 'integration.file_observed' && !injected) { injected = true; linkSync(path.join(f.root, 'client.mjs'), path.join(f.home, 'external-hardlink')); }
  };
  const first = await executeCoordinated(f.store, task.id, options(f));
  assert.equal(first.status, 'blocked'); assert.equal(f.store.run(first.latestRun).result.publicationObserved, true);
  f.store.event = originalEvent; unlinkSync(path.join(f.home, 'external-hardlink'));
  const partial = await snapshot(f.root), started = [];
  const second = await retry(f, task, { start: async child => { started.push(child.childKey); } });
  assert.equal(second.status, 'blocked'); assert.match(second.reason, /reuse_blocked: .*publicó parcialmente.*recover\/verify/);
  assert.deepEqual(started, []); assert.equal((await snapshot(f.root)).hash, partial.hash);
});

test('recover y recoveryTree reconocen un árbol mixto de entregas nuevas y reutilizadas', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1;
  const task = f.store.create(f.spec), first = await executeCoordinated(f.store, task.id, options(f, failChild('client')));
  const api = linkOf(f, first.latestRun, 'api'), apiTask = structuredClone(f.store.task(api.taskId));
  const run = f.store.begin(task.id, await snapshot(f.root), f.root);
  f.store.reuseChild(run.id, 'api', api.taskId);
  f.store.patchRun(run.id, { owner: { ...processIdentity(), start: '0' } });
  const tree = f.store.recoveryTree(task.id);
  assert.deepEqual(tree.members.map(m => m.task.id), [task.id, api.taskId]);
  assert.equal((await recoveryStatus(f.store, task.id)).members.length, 2);
  const recovered = await recover(f.store, task.id);
  assert.equal(recovered.status, 'recovered'); assert.equal(f.store.run(run.id).status, 'interrupted');
  assert.deepEqual(f.store.task(api.taskId), apiTask); assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
  const started = [], third = await retry(f, task, { start: async child => { started.push(child.childKey); } });
  assert.equal(third.status, 'completed', third.reason); assert.deepEqual(started, ['client']);
  assert.deepEqual(linkOf(f, third.latestRun, 'api').reusedFrom.chain, [first.latestRun, run.id]);
});

test('failureMode es opcional, se valida y conserva el contrato histórico por defecto', async t => {
  const f = await coordinationFixture(t);
  assert.equal('failureMode' in contract(f.spec).coordination, false);
  for (const failureMode of ['fail-fast', 'continue-independent']) assert.equal(contract({ ...f.spec, coordination: { ...f.spec.coordination, failureMode } }).coordination.failureMode, failureMode);
  assert.throws(() => contract({ ...f.spec, coordination: { ...f.spec.coordination, failureMode: 'ignore' } }), /failureMode/);
});

const marker = new RegExp(dependencyMarker);
const missingPackage = /ERR_MODULE_NOT_FOUND|Cannot find package 'jsonc-parser'/;

test('los checks de hijos y de integración importan una dependencia real enlazada sin alterar snapshots ni el origen', async t => {
  const f = await coordinationFixture(t), modules = await withDependencyChecks(f), manifest = path.join(modules, 'jsonc-parser', 'package.json');
  const base = await snapshot(f.root), before = await readFile(manifest, 'utf8'), task = f.store.create(f.spec);
  const links = [];
  const result = await executeCoordinated(f.store, task.id, options(f, { start: async child => { links.push(await readlink(path.join(child.contract.workspace, 'node_modules'))); } }));
  assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun), read = async name => JSON.parse(await readFile(path.join(run.artifacts, name), 'utf8'));
  assert.equal(run.children.length, 2);
  for (const link of run.children) {
    const task = f.store.task(link.taskId), child = f.store.run(task.latestRun), proof = child.evidence.at(-1).checks[0];
    assert.equal(proof.passed, true); assert.equal(proof.exitCode, 0); assert.match(proof.stdout, marker);
    assert.equal(child.base.index, base.index); assert.equal(child.base.revision, base.revision);
  }
  assert.deepEqual(links, [await realpath(modules), await realpath(modules)]);
  const baseline = await read('baseline-checks.json');
  assert.equal(baseline[0].passed, false); assert.match(baseline[0].stdout, marker, 'La importación ya se ejecutaba en la base, antes de delegar');
  for (const proof of [(await read('integration-checks.json')).checks[0], (await read('verification-0.json')).checks[0]]) { assert.equal(proof.passed, true); assert.match(proof.stdout, marker); }
  await assert.rejects(access(path.join(run.artifacts, 'workspaces', 'integration')), { code: 'ENOENT' });
  const final = await snapshot(f.root);
  assert.equal(final.index, base.index); assert.equal(final.revision, base.revision); assert.equal(run.result.snapshot, final.hash);
  assert.equal(await readFile(manifest, 'utf8'), before); assert.equal((await lstat(path.join(f.root, 'node_modules'))).isSymbolicLink(), true);
});

test('sin dependencia resoluble los checks diagnostican el entorno y no entregan ni publican un falso verde', async t => {
  const f = await coordinationFixture(t); await withDependencyChecks(f, { install: false });
  const base = await snapshot(f.root), task = f.store.create(f.spec);
  const result = await executeCoordinated(f.store, task.id, options(f));
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /stale_delivery|Hijo (api|client)/);
  const run = f.store.run(result.latestRun), baseline = JSON.parse(await readFile(path.join(run.artifacts, 'baseline-checks.json'), 'utf8'));
  assert.equal(baseline[0].passed, false); assert.match(baseline[0].stderr, missingPackage); assert.equal(baseline[0].stdout, '');
  const proofs = run.children.map(link => f.store.task(link.taskId)).filter(task => task.latestRun).map(task => f.store.run(task.latestRun).evidence.at(-1)).filter(Boolean);
  assert.ok(proofs.length >= 1);
  for (const proof of proofs) { assert.equal(proof.passed, false); assert.equal(proof.checks[0].passed, false); assert.match(proof.checks[0].stderr, missingPackage); assert.doesNotMatch(proof.checks[0].stdout, marker); }
  await assert.rejects(access(path.join(run.artifacts, 'integration-checks.json')));
  await assert.rejects(lstat(path.join(run.artifacts, 'workspaces', 'integration', 'node_modules')), { code: 'ENOENT' });
  assert.equal((await snapshot(f.root)).hash, base.hash);
});

const digestOf = async (f, file) => hash(await readFile(path.join(f.root, file)));
const contextOf = async (f, summary = 'Hallazgos del explorador') => ({ summary, sources: [
  { path: 'api-check.mjs', sha256: await digestOf(f, 'api-check.mjs'), children: ['api'] }, { path: 'check.mjs', sha256: await digestOf(f, 'check.mjs') }] });
const collect = seen => ({ start: async (child, { delegation }) => { seen[child.childKey] = delegation.context; } });

test('el contexto común se prepara una vez, se persiste con hash y métricas y cada hijo recibe solo su selección', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.context = await contextOf(f);
  const task = f.store.create(f.spec), seen = {};
  const result = await executeCoordinated(f.store, task.id, options(f, collect(seen)));
  assert.equal(result.status, 'completed', result.reason);
  assert.deepEqual(seen.api.sources.map(s => [s.path, s.status]), [['api-check.mjs', 'delivered'], ['check.mjs', 'delivered']]);
  assert.deepEqual(seen.client.sources.map(s => s.path), ['check.mjs']);
  assert.equal(JSON.stringify(seen.client).includes('api-check'), false, 'El hijo no ve fuentes de hermanos que no seleccionó');
  assert.equal(seen.client.summary, 'Hallazgos del explorador'); assert.match(seen.client.notice, /no norma ni prueba de corrección/);
  const run = f.store.run(result.latestRun), manifest = JSON.parse(await readFile(path.join(run.artifacts, 'context-manifest.json'), 'utf8'));
  assert.equal(manifest.hash, seen.api.manifest); assert.equal(manifest.hash, seen.client.manifest);
  assert.equal(manifest.base, run.base.hash); assert.equal(manifest.metrics.sources, 2);
  assert.equal(manifest.metrics.bodyBytes, manifest.sources.reduce((sum, s) => sum + s.bytes, 0));
  assert.equal(JSON.stringify(manifest).includes('assert'), false, 'El manifiesto no incluye cuerpos');
  assert.equal(f.store.events(task.id).filter(e => e.type === 'context.prepared').length, 1);
  assert.equal(JSON.stringify(JSON.parse(await readFile(path.join(run.artifacts, 'input-client.json'), 'utf8')).context).includes('assert'), false);
  assert.match(seen.api.sources[0].text, /readValue/);
});

test('un contexto inválido, ignorado, con symlink o excesivo bloquea antes de crear worktrees o arrancar hijos', async t => {
  for (const mode of ['hash', 'ignorada', 'symlink', 'cuerpo', 'total']) await t.test(mode, async t => {
    const f = await coordinationFixture(t), sources = [];
    if (mode === 'hash') sources.push({ path: 'api-check.mjs', sha256: 'e'.repeat(64) });
    if (mode === 'ignorada') sources.push({ path: 'ignored.txt', sha256: await digestOf(f, 'ignored.txt') });
    if (mode === 'symlink') { await symlink('api.mjs', path.join(f.root, 'link.mjs')); sources.push({ path: 'link.mjs', sha256: await digestOf(f, 'api.mjs') }); }
    if (mode === 'cuerpo') { await writeFile(path.join(f.root, 'big.txt'), 'x'.repeat(8193)); sources.push({ path: 'big.txt', sha256: await digestOf(f, 'big.txt') }); }
    if (mode === 'total') for (let i = 0; i < 5; i++) { await writeFile(path.join(f.root, `p${i}.txt`), String(i).repeat(7000)); sources.push({ path: `p${i}.txt`, sha256: await digestOf(f, `p${i}.txt`) }); }
    f.spec.coordination.context = { sources };
    const base = await snapshot(f.root), task = f.store.create(f.spec);
    const result = await executeCoordinated(f.store, task.id, { ...options(f), executeChild: () => assert.fail('No debe llamar a un hijo') });
    assert.equal(result.status, 'blocked');
    assert.match(result.reason, { hash: /context_source_stale/, ignorada: /context_source_missing.*ignorada/, symlink: /context_source_symlink/, cuerpo: /context_budget_exceeded.*8192/, total: /context_budget_exceeded.*32768/ }[mode]);
    const run = f.store.run(result.latestRun);
    assert.equal(run.children.length, 0); assert.equal(run.turns, 0); assert.equal((await snapshot(f.root)).hash, base.hash);
    await assert.rejects(access(path.join(run.artifacts, 'context-manifest.json')));
    await assert.rejects(access(path.join(run.artifacts, 'workspaces')));
  });
});

test('una fuente alterada por un antecesor se marca changed y no se entrega su cuerpo base como vigente', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1; f.spec.coordination.children[1].dependencies = ['api'];
  f.spec.coordination.context = { summary: 'Mapa inicial', sources: [
    { path: 'api.mjs', sha256: await digestOf(f, 'api.mjs'), children: ['client'] }, { path: 'client.mjs', sha256: await digestOf(f, 'client.mjs'), children: ['client'] }] };
  const task = f.store.create(f.spec), seen = {}, baseApi = await readFile(path.join(f.root, 'api.mjs'), 'utf8');
  const result = await executeCoordinated(f.store, task.id, options(f, collect(seen)));
  assert.equal(result.status, 'completed', result.reason);
  assert.deepEqual(seen.api.sources, []); assert.equal(seen.api.summary, 'Mapa inicial');
  const [api, client] = seen.client.sources;
  assert.deepEqual([api.path, api.status, api.delivered, api.currentSha256], ['api.mjs', 'changed', false, hash(fixed['api.mjs'])]);
  assert.equal(api.sha256, hash(baseApi)); assert.equal(api.text, undefined); assert.match(api.reason, /Read/);
  assert.equal(client.status, 'delivered'); assert.match(client.text, /payload\.missing/);
  assert.equal(seen.client.metrics.changed, 1); assert.equal(seen.client.snapshot.base !== seen.client.snapshot.input, true);
  const saved = JSON.parse(await readFile(path.join(f.store.run(result.latestRun).artifacts, 'input-client.json'), 'utf8'));
  assert.equal(saved.context.sources[0].status, 'changed'); assert.equal(JSON.stringify(saved.context).includes('readValue'), false);
});

test('el reintento reutiliza la entrega con el mismo contexto y entrega fuentes válidas solo al hijo pendiente', async t => {
  const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1; f.spec.coordination.context = await contextOf(f);
  const task = f.store.create(f.spec), first = await executeCoordinated(f.store, task.id, options(f, failChild('client')));
  assert.equal(first.status, 'blocked');
  const seen = {}, second = await retry(f, task, collect(seen));
  assert.equal(second.status, 'completed', second.reason); assert.deepEqual(Object.keys(seen), ['client']);
  assert.deepEqual(seen.client.sources.map(s => [s.path, s.status]), [['check.mjs', 'delivered']]);
  assert.ok(linkOf(f, second.latestRun, 'api').reusedFrom);
  const manifests = await Promise.all([first.latestRun, second.latestRun].map(async id => JSON.parse(await readFile(path.join(f.store.run(id).artifacts, 'context-manifest.json'), 'utf8')).hash));
  assert.equal(manifests[0], manifests[1]);
});

for (const [name, change] of [['resumen', context => { context.summary = 'Otro resumen'; }], ['selección', context => { context.sources[0].children = ['api', 'client']; }],
  ['fuentes', context => { context.sources.pop(); }]]) {
  test(`un cambio de ${name} del contexto compartido bloquea el reuso sin perder la entrega válida`, async t => {
    const f = await coordinationFixture(t); f.spec.coordination.maxConcurrency = 1; f.spec.coordination.context = await contextOf(f);
    const task = f.store.create(f.spec), first = await executeCoordinated(f.store, task.id, options(f, failChild('client')));
    assert.equal(first.status, 'blocked');
    const api = linkOf(f, first.latestRun, 'api'), apiTask = structuredClone(f.store.task(api.taskId));
    const stored = f.store.task(task.id); change(stored.contract.coordination.context); f.store.saveTask(stored);
    const started = [], second = await retry(f, task, { start: async child => { started.push(child.childKey); } });
    assert.equal(second.status, 'blocked'); assert.match(second.reason, /reuse_invalid: api: el objetivo, alcance o checks de la card cambiaron/);
    assert.deepEqual(started, []); assert.equal(f.store.run(second.latestRun).children.length, 0);
    assert.deepEqual(f.store.task(api.taskId), apiTask); assert.equal(f.store.task(api.taskId).status, 'completed');
    await access(path.join(f.store.run(first.latestRun).artifacts, 'context-manifest.json'));
  });
}
