import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, symlink, unlink, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { recover, recoveryStatus, verifyRecovered } from '../src/recovery.mjs';
import { processIdentity, processStatus } from '../src/process-identity.mjs';
import { snapshot } from '../src/workspace.mjs';
import { processTracker } from '../src/managed-process.mjs';
import { check } from '../src/checks.mjs';
import { Knowledge } from '../src/knowledge.mjs';
import { worker } from './recovery-helpers.mjs';
import { classifyBlock } from '../src/board.mjs';

test('recuperar un efecto sin confirmación conserva el cambio; verify comprueba sin modelo ni replay', async t => {
  const f = await fixture(t), task = f.store.create(f.spec);
  const w = worker(t, { mode: 'unconfirmed', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts') });
  await w.ready; w.child.kill('SIGKILL'); await w.exited;
  const oldId = f.store.task(task.id).latestRun;
  const result = await recover(f.store, task.id);
  assert.equal(result.status, 'recovered'); assert.equal(result.task.status, 'blocked');
  const receipt = JSON.parse(await readFile(result.evidence, 'utf8'));
  assert.equal(receipt.effectsReplayed, false); assert.equal(receipt.modelsCalled, 0);
  assert.equal(receipt.reports[0].unconfirmedActions.length, 1); assert.deepEqual(receipt.reports[0].changed, ['sum.mjs']);
  assert.equal(f.store.run(oldId).status, 'interrupted');
  // El bloqueo que deja recover lleva causa y siguiente paso, como los de finish: verify, no «causa desconocida».
  assert.equal(result.task.cause, 'interrupted'); assert.equal(f.store.run(oldId).cause, 'interrupted');
  assert.equal(classifyBlock(result.task.reason), 'interrupted');
  assert.match(result.task.next, new RegExp(`phantom verify ${task.id}`)); assert.doesNotMatch(result.task.next, /desconocida|phantom recover/);
  assert.equal(f.store.run(oldId).next, result.task.next);
  assert.equal((await recover(f.store, task.id)).status, 'already_recovered');
  const verified = await verifyRecovered(f.store, task.id, { artifacts: path.join(f.home, 'artifacts') });
  assert.equal(verified.status, 'completed', verified.reason);
  const run = f.store.run(verified.latestRun);
  assert.equal(run.mode, 'verification'); assert.equal(run.recoveryOf, oldId); assert.equal(run.turns, 0); assert.equal(run.tools, 0);
  assert.equal(run.evidence.at(-1).passed, true); assert.equal(f.store.run(oldId).status, 'interrupted');
  assert.match(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), /a \+ b/);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

test('controlador activo, PID reutilizado y registro antiguo no autorizan matar ni liberar trabajo vivo', async t => {
  const f = await fixture(t), task = f.store.create(f.spec), run = f.store.begin(task.id, await snapshot(f.root), f.root);
  assert.equal((await recoveryStatus(f.store, task.id)).members[0].owner.status, 'alive');
  await assert.rejects(recover(f.store, task.id), /controlador activo/);
  assert.equal(processStatus({ ...processIdentity(), start: '0' }).status, 'reused');
  f.store.patchRun(run.id, { owner: null });
  await assert.rejects(recover(f.store, task.id), /no identificado/);
  assert.equal(f.store.task(task.id).status, 'running'); assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 1);
  f.store.finish(run.id, 'cancelled', 'Fixture resuelta');
});

test('verify rechaza efectos fuera del alcance y normas corregidas tras la interrupción', async t => {
  for (const mode of ['outside', 'policy']) await t.test(mode, async t => {
    const f = await fixture(t), task = f.store.create(f.spec);
    const w = worker(t, { mode: 'unconfirmed', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts') });
    await w.ready; w.child.kill('SIGKILL'); await w.exited; await recover(f.store, task.id);
    if (mode === 'outside') await writeFile(path.join(f.root, 'personal.txt'), 'Edición ajena posterior');
    else {
      const memory = new Knowledge(path.join(f.home, 'state/knowledge.sqlite'));
      try { await memory.add(f.root, { key: 'changed', kind: 'rule', title: 'Decisión nueva', body: 'Norma nueva', scope: '.' }); } finally { memory.close(); }
    }
    const result = await verifyRecovered(f.store, task.id, { artifacts: path.join(f.home, 'artifacts') });
    assert.equal(result.status, 'blocked'); assert.match(result.reason, mode === 'outside' ? /fuera del mandato/ : /policy_changed/);
    assert.equal(f.store.run(result.latestRun).turns, 0);
    if (mode === 'outside') assert.equal(await readFile(path.join(f.root, 'personal.txt'), 'utf8'), 'Edición ajena posterior');
  });
});

test('el guardián rechaza un check que deja un descendiente de fondo y drena su grupo', async t => {
  const f = await fixture(t), task = f.store.create(f.spec), run = f.store.begin(task.id, await snapshot(f.root), f.root), directory = path.join(f.home, 'artifacts', run.id);
  await mkdir(directory, { recursive: true });
  const script = "const {spawn}=require('node:child_process');spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});setTimeout(()=>process.exit(0),100);";
  const result = await check(f.root, { name: 'Foreground requerido', argv: [process.execPath, '-e', script], cwd: '.', timeoutMs: 5000 }, undefined, processTracker(f.store, run.id, directory));
  assert.equal(result.passed, false); assert.match(result.error, /segundo plano/);
  assert.ok(f.store.run(run.id).processes.every(p => p.quiet));
  f.store.finish(run.id, 'blocked', 'Check no foreground');
});

test('dos recuperadores no publican desenlaces duplicados', async t => {
  const f = await fixture(t), task = f.store.create(f.spec);
  const w = worker(t, { mode: 'unconfirmed', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts') });
  await w.ready; w.child.kill('SIGKILL'); await w.exited;
  const results = await Promise.allSettled([recover(f.store, task.id), recover(f.store, task.id)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter(r => r.status === 'rejected').length, 1);
  assert.equal(f.store.events(task.id).filter(e => e.type === 'recovery.reconciled').length, 1);
});

test('una observación fallida conserva el lease y permite reintentar desde el mismo proceso', async t => {
  const f = await fixture(t), task = f.store.create(f.spec);
  const w = worker(t, { mode: 'unconfirmed', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts') });
  await w.ready; w.child.kill('SIGKILL'); await w.exited;
  // Un repo anidado sin commit sigue siendo inobservable para el snapshot (los enlaces ya se admiten).
  const nested = path.join(f.root, 'temporary-repo'); execFileSync('git', ['init', '--quiet', nested]); await writeFile(path.join(nested, 'x.txt'), 'x\n');
  await assert.rejects(recover(f.store, task.id), /submódulos/);
  const run = f.store.run(f.store.task(task.id).latestRun);
  assert.equal(run.recovery.state, 'unresolved'); assert.equal(f.store.task(task.id).status, 'recovering');
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 1);
  assert.throws(() => f.store.consume(run.id, 'model'), /terminado/);
  await rm(nested, { recursive: true, force: true });
  assert.equal((await recover(f.store, task.id)).status, 'recovered');
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

test('verify rechaza evidencia por alias dentro del workspace y cierra su intento si falla el almacén', async t => {
  const f = await fixture(t), task = f.store.create(f.spec);
  const w = worker(t, { mode: 'unconfirmed', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts') });
  await w.ready; w.child.kill('SIGKILL'); await w.exited; await recover(f.store, task.id);
  const oldId = f.store.task(task.id).latestRun, alias = path.join(f.home, 'evidence-alias'); await symlink(f.root, alias);
  await assert.rejects(verifyRecovered(f.store, task.id, { artifacts: alias }), /fuera de los workspaces/);
  assert.equal(f.store.task(task.id).latestRun, oldId);
  const db = new DatabaseSync(path.join(f.home, 'state/knowledge.sqlite')); db.exec('PRAGMA user_version=999'); db.close();
  const result = await verifyRecovered(f.store, task.id, { artifacts: path.join(f.home, 'artifacts') });
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /versi[oó]n/i);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

test('una verificación fallida admite otra comprobación explícita sin perder la base recuperada', async t => {
  const f = await fixture(t), task = f.store.create(f.spec);
  const w = worker(t, { mode: 'unconfirmed', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts') });
  await w.ready; w.child.kill('SIGKILL'); await w.exited; await recover(f.store, task.id);
  const interrupted = f.store.task(task.id).latestRun;
  await writeFile(path.join(f.root, 'sum.mjs'), 'export const sum = (a, b) => a * b;\n');
  const first = await verifyRecovered(f.store, task.id, { artifacts: path.join(f.home, 'artifacts') });
  assert.equal(first.status, 'blocked'); const failedId = first.latestRun;
  await writeFile(path.join(f.root, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n');
  const second = await verifyRecovered(f.store, task.id, { artifacts: path.join(f.home, 'artifacts') });
  assert.equal(second.status, 'completed', second.reason);
  assert.equal(f.store.run(second.latestRun).recoveryOf, failedId);
  assert.equal(f.store.reconciliationOrigin(failedId).id, interrupted);
  assert.equal(f.store.run(second.latestRun).turns, 0); assert.equal(f.store.run(failedId).status, 'failed');
});

for (const unresolved of [false, true]) test(`abandonar workspace borrado desde ${unresolved ? 'recovering/unresolved' : 'running'} libera lease y permite cancelar, pero no verificar`, async t => {
  const f = await fixture(t), task = f.store.create(f.spec);
  const w = worker(t, { mode: 'unconfirmed', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts') });
  await w.ready; w.child.kill('SIGKILL'); await w.exited;
  const runId = f.store.task(task.id).latestRun;
  await rm(f.root, { recursive: true });
  let previousClaim = null;
  if (unresolved) {
    await assert.rejects(recover(f.store, task.id), { code: 'ENOENT' });
    const failed = f.store.run(runId);
    assert.equal(failed.status, 'recovering'); assert.equal(failed.recovery.state, 'unresolved');
    previousClaim = failed.recovery.id;
    assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 1);
  }
  const result = await recover(f.store, task.id, { abandon: true });
  assert.equal(result.status, 'abandoned'); assert.equal(result.task.status, 'blocked');
  assert.equal(result.task.reason, 'Workspace desaparecido; sin evidencia observable');
  const run = f.store.run(runId), receipt = JSON.parse(await readFile(result.evidence, 'utf8'));
  assert.equal(run.status, 'interrupted'); assert.equal(run.reason, result.task.reason);
  assert.equal(result.task.cause, 'interrupted'); assert.equal(run.cause, 'interrupted');
  assert.match(result.task.next, new RegExp(`phantom cancel ${task.id}`)); assert.doesNotMatch(result.task.next, /phantom verify/);
  assert.equal(run.recovery.state, 'abandoned'); assert.equal(run.recovery.previous, previousClaim);
  assert.equal(result.evidence, path.join(run.artifacts, 'recoveries', run.recovery.id, 'report.json'));
  assert.equal(receipt.state, 'abandoned'); assert.equal(receipt.effectsReplayed, false); assert.equal(receipt.modelsCalled, 0);
  const report = receipt.reports[0];
  assert.deepEqual(report.workspace, { path: f.root, exists: false, error: 'ENOENT' });
  assert.equal(report.owner.status, 'gone'); assert.ok(report.processes.every(p => p.quiet));
  assert.equal(report.processes.length, run.processes.length); assert.equal(report.unconfirmedActions.length, 1);
  for (const field of ['snapshot', 'patch', 'diff', 'changed']) assert.equal(Object.hasOwn(report, field), false);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
  assert.equal(f.store.events(task.id).filter(e => e.type === 'recovery.abandoned').length, 1);
  assert.equal(f.store.reconciliationOrigin(runId), null);
  await assert.rejects(verifyRecovered(f.store, task.id), /tarea reconciliada/);
  assert.equal((await recover(f.store, task.id, { abandon: true })).status, 'terminal');
  assert.equal(f.store.cancel(task.id).status, 'cancelled');
});

test('--abandon rechaza un workspace existente y permite recover normal después', async t => {
  const f = await fixture(t), task = f.store.create(f.spec), run = f.store.begin(task.id, await snapshot(f.root), f.root);
  // Una identidad con el mismo PID pero otro inicio representa un owner reutilizado.
  f.store.patchRun(run.id, { owner: { ...processIdentity(), start: '0' } });
  await assert.rejects(recover(f.store, task.id, { abandon: true }), /workspace.*existe; usa recover normal/);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 1);
  assert.equal(f.store.run(run.id).recovery.state, 'unresolved');
  assert.equal(f.store.events(task.id).filter(e => e.type === 'recovery.abandoned').length, 0);
  assert.equal((await recover(f.store, task.id)).status, 'recovered');
});

test('--abandon rechaza owner vivo aunque el workspace haya desaparecido', async t => {
  const f = await fixture(t), task = f.store.create(f.spec), run = f.store.begin(task.id, await snapshot(f.root), f.root);
  await rm(f.root, { recursive: true });
  await assert.rejects(recover(f.store, task.id, { abandon: true }), /controlador activo/);
  assert.equal(f.store.task(task.id).status, 'running'); assert.equal(f.store.run(run.id).recovery, undefined);
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 1);
});

test('--abandon no libera procesos registrados sin quiescencia ni registros antiguos', async t => {
  for (const mode of ['active', 'legacy']) await t.test(mode, async t => {
    const f = await fixture(t), task = f.store.create(f.spec), run = f.store.begin(task.id, await snapshot(f.root), f.root);
    const processes = mode === 'legacy' ? null : [{ id: 'live-process', kind: 'check', protocol: 1, nonce: 'test', authorized: true,
      identity: processIdentity(), journal: path.join(f.home, 'missing-receipt.json') }];
    f.store.patchRun(run.id, { owner: { ...processIdentity(), start: '0' }, processes });
    await rm(f.root, { recursive: true });
    await assert.rejects(recover(f.store, task.id, { abandon: true, waitMs: 0 }), mode === 'legacy' ? /sin registro de procesos/ : /Procesos no reconciliados/);
    assert.equal(f.store.run(run.id).recovery.state, 'unresolved');
    assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 1);
  });
});

test('--abandon exige ausencia y owner inactivo en todos los miembros activos del árbol', async t => {
  const f = await fixture(t), base = await snapshot(f.root);
  const task = f.store.create({ ...f.spec, lane: 'coordinated', scope: ['sum.mjs', 'pending.mjs'], coordination: { maxConcurrency: 1,
    children: ['active', 'pending'].map(key => ({ key, goal: `Resolver ${key}`, scope: [key === 'active' ? 'sum.mjs' : 'pending.mjs'], checks: f.spec.checks, dependencies: [] })) } });
  const parent = f.store.begin(task.id, base, f.root), children = [];
  for (const { key, ...fields } of task.contract.coordination.children) {
    children.push(f.store.createChild(parent.id, key, { ...fields, lane: 'direct', workspace: path.join(f.home, key) }));
  }
  const child = children[0], pending = children[1];
  await mkdir(child.contract.workspace);
  const attempt = f.store.begin(child.id, base, child.contract.workspace);
  f.store.patchRun(parent.id, { owner: { ...processIdentity(), start: '0' } });
  await rm(f.root, { recursive: true });
  await assert.rejects(recover(f.store, task.id, { abandon: true }), /controlador activo/);
  assert.equal(f.store.task(task.id).status, 'running');
  f.store.patchRun(attempt.id, { owner: { ...processIdentity(), start: '0' } });
  await assert.rejects(recover(f.store, task.id, { abandon: true }), /workspace.*existe; usa recover normal/);
  assert.equal(f.store.task(pending.id).status, 'ready');
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 2);
  await rm(child.contract.workspace, { recursive: true });
  const event = f.store.event.bind(f.store);
  f.store.event = (...args) => {
    event(...args);
    if (args[0] === task.id && args[2] === 'recovery.abandoned') throw new Error('Fallo transaccional simulado');
  };
  await assert.rejects(recover(f.store, task.id, { abandon: true }), /Fallo transaccional simulado/);
  f.store.event = event;
  for (const id of [parent.id, attempt.id]) {
    assert.equal(f.store.run(id).status, 'recovering'); assert.equal(f.store.run(id).recovery.state, 'unresolved');
  }
  assert.equal(f.store.task(pending.id).status, 'ready');
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 2);
  assert.equal(f.store.events(child.id).filter(e => e.type === 'recovery.abandoned').length, 0);
  const result = await recover(f.store, child.id, { abandon: true });
  assert.equal(result.task.id, task.id); assert.equal(result.status, 'abandoned');
  for (const id of [parent.id, attempt.id]) {
    const run = f.store.run(id);
    assert.equal(run.status, 'interrupted'); assert.equal(run.recovery.state, 'abandoned');
    assert.equal(f.store.task(run.taskId).status, 'blocked');
    assert.equal(f.store.events(run.taskId).filter(e => e.type === 'recovery.abandoned').length, 1);
  }
  assert.equal(f.store.task(pending.id).status, 'cancelled');
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

async function recoveredWithJudge(t) {
  const f = await fixture(t), task = f.store.create({ ...f.spec, judge: { requirements: ['Suma ambos números'], model: 'claude-code/sonnet', budget: { timeoutMs: 1000, maxTurns: 2 } } });
  const w = worker(t, { mode: 'unconfirmed', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts') });
  await w.ready; w.child.kill('SIGKILL'); await w.exited; await recover(f.store, task.id);
  return { f, task, artifacts: path.join(f.home, 'artifacts') };
}
const verdictOf = status => async ({ items, model }) => ({ verdicts: items.map(item => ({ id: item.id, status, evidence: 'ok' })), summary: 'resumen', model });

test('verify --judge con judge inyectado acepta y completa la tarea recuperada', async t => {
  const { f, task, artifacts } = await recoveredWithJudge(t);
  let calls = 0, seen;
  const run = async input => { calls++; seen = input; return verdictOf('met')(input); };
  const result = await verifyRecovered(f.store, task.id, { artifacts, judge: { run } });
  assert.equal(result.status, 'completed', result.reason); assert.equal(calls, 1);
  assert.equal(seen.model, 'claude-code/sonnet'); assert.match(seen.patch, /a \+ b/);
  const attempt = f.store.run(result.latestRun);
  assert.equal(attempt.judge.passed, true); assert.equal(attempt.judge.snapshot, attempt.result.snapshot);
  assert.deepEqual(f.store.events(task.id).filter(e => e.type.startsWith('judge.')).map(e => e.type), ['judge.started', 'judge.verdict']);
});

test('verify --judge rechazado deja blocked con judge_rejected', async t => {
  const { f, task, artifacts } = await recoveredWithJudge(t);
  const result = await verifyRecovered(f.store, task.id, { artifacts, judge: { run: verdictOf('unmet') } });
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /judge_rejected: .*goal/);
});

test('un error del judge deja blocked con judge_failed', async t => {
  const { f, task, artifacts } = await recoveredWithJudge(t);
  const result = await verifyRecovered(f.store, task.id, { artifacts, judge: { run: async () => { throw new Error('sin red'); } } });
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /judge_failed: sin red/);
});

test('sin la opción judge sigue fallando con judge_required', async t => {
  const { f, task, artifacts } = await recoveredWithJudge(t);
  const result = await verifyRecovered(f.store, task.id, { artifacts });
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /judge_required/);
});

test('un veredicto vigente del mismo snapshot se reutiliza sin invocar al judge', async t => {
  const { f, task, artifacts } = await recoveredWithJudge(t);
  const previous = f.store.run(f.store.task(task.id).latestRun);
  const hash = (await snapshot(f.root)).hash;
  f.store.transaction(() => f.store.saveRun({ ...previous, judge: { passed: true, snapshot: hash, verdicts: [], summary: '' } }));
  let calls = 0;
  const result = await verifyRecovered(f.store, task.id, { artifacts, judge: { run: async () => { calls++; } } });
  assert.equal(result.status, 'completed', result.reason); assert.equal(calls, 0);
});

test('CLI recover --abandon admite el flag y publica el informe sin workspace', async t => {
  const f = await fixture(t), task = f.store.create(f.spec), run = f.store.begin(task.id, await snapshot(f.root), f.root);
  const registered = f.store.reserveProcess(run.id, 'check', path.join(f.home, 'processes'));
  f.store.event(task.id, run.id, 'action.intended', { callID: 'confirmed', tool: 'edit', args: {} });
  f.store.event(task.id, run.id, 'action.observed', { callID: 'confirmed' });
  f.store.patchRun(run.id, { owner: { ...processIdentity(), start: '0' } });
  await rm(f.root, { recursive: true });
  const cli = new URL('../bin/phantom.mjs', import.meta.url).pathname;
  const result = JSON.parse(execFileSync(process.execPath, [cli, 'recover', task.id, '--abandon', '--data', path.dirname(f.store.file), '--json'], { encoding: 'utf8' }));
  assert.equal(result.status, 'abandoned'); assert.equal(result.task.status, 'blocked');
  const receipt = JSON.parse(await readFile(result.evidence, 'utf8'));
  assert.equal(receipt.state, 'abandoned');
  assert.equal(receipt.reports[0].processes[0].id, registered.id); assert.equal(receipt.reports[0].processes[0].quiet, true);
  assert.deepEqual(receipt.reports[0].unconfirmedActions, []);
  assert.equal(f.store.cancel(task.id).status, 'cancelled');
});
