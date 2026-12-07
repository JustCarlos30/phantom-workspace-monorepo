import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { drainQuota, execute } from '../src/runtime.mjs';
import { createQuotaController, executionRoute, quotaStatus } from '../src/quota-controller.mjs';
import { snapshot } from '../src/workspace.mjs';
import { commitBase, fakeClaude, fakeFix, fixture } from './helpers.mjs';

const claude = 'claude-code/fake';
const openCode = 'fixture/model';
const turn = { type: 'turn', message: { id: 'msg_1', model: 'fake', usage: { input_tokens: 3, output_tokens: 2 } } };
const exhausted = { steps: [turn], result: { is_error: true, result: 'rate_limit_error' } };
const fix = { steps: [turn, fakeFix], result: { result: 'Listo' } };
const windows = (percent, resetsAt = null) => ({ available: true, status: 'ok', windows: [{ percent, resetsAt }] });

async function setup(t, { rounds = [exhausted, fix], budget = {}, reroute = false, scope, engines = ['claude-code', 'fixture'] } = {}) {
  await mkdir('/tmp/opencode', { recursive: true });
  const f = await fixture(t);
  await writeFile(path.join(f.root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: [], engines }));
  const git = commitBase(f.root);
  git('config', 'user.name', 'Quota test'); git('config', 'user.email', 'quota@example.invalid');
  const task = f.store.create({ ...f.spec, ...(scope && { scope }), model: claude, budget: { ...f.spec.budget, maxTokens: 20, ...budget } });
  const counter = path.join(f.home, 'attempts');
  const config = { enabledEngines: reroute ? ['claude-code', 'opencode'] : ['claude-code'],
    providers: { 'claude-code': windows(100), opencode: windows(0) },
    equivalents: reroute ? { [`claude-code:${claude}`]: [{ client: 'opencode', model: openCode }] } : {} };
  const calls = { sleeps: [], hold: [], release: 0, reads: 0 };
  let clock = Date.now();
  const abort = new AbortController();
  const quota = { now: () => clock, readLimits() { calls.reads++; return structuredClone(config); },
    sleep: async ms => { calls.sleeps.push(ms); clock += ms; config.providers['claude-code'] = windows(0); },
    inhibitor: { hold: at => calls.hold.push(at), release: () => calls.release++ } };
  const options = fakeClaude(f, [], { quota, signal: abort.signal, env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ rounds, counter }) } });
  return { ...f, task, git, config, quota, options, calls, abort, counter, advance: ms => { clock += ms; } };
}

const waitEvents = f => f.store.events(f.task.id).filter(e => e.type === 'quota.queue').map(e => e.data);

test('execute reanuda en sucesor auditado, conserva checks y cobra el consumo anterior', async t => {
  const f = await setup(t);
  const result = await execute(f.store, f.task.id, f.options);
  assert.equal(result.status, 'completed', result.reason);
  assert.notEqual(result.id, f.task.id);
  assert.deepEqual(result.contract.checks, f.task.contract.checks);
  assert.deepEqual(result.contract.scope, f.task.contract.scope);
  assert.equal(result.contract.budget.maxTokens, 15);
  assert.equal(result.contract.budget.maxTurns, 3);
  assert.ok(result.contract.budget.timeoutMs < f.task.contract.budget.timeoutMs);
  assert.deepEqual(waitEvents(f).map(e => e.state), ['waiting', 'resumed']);
  assert.equal(waitEvents(f).at(-1).nextTaskId, result.id);
  assert.equal(await readFile(f.counter, 'utf8'), '2');
  assert.deepEqual(quotaStatus(f.store), []);
  assert.ok(f.calls.hold.length > 0 && f.calls.release > 0);
});

test('backoff conserva la espera desconocida y se ajusta al reset actualizado', async t => {
  const f = await setup(t);
  f.quota.sleep = async ms => {
    f.calls.sleeps.push(ms); f.advance(ms);
    if (f.calls.sleeps.length === 1) {
      f.config.providers['claude-code'] = windows(100, new Date(f.quota.now() + 1000).toISOString());
    }
    if (f.calls.sleeps.length === 3) f.config.providers['claude-code'] = windows(0);
    assert.ok(f.calls.sleeps.length < 10);
  };
  const result = await execute(f.store, f.task.id, f.options);
  assert.equal(result.status, 'completed', result.reason);
  assert.equal(f.calls.sleeps[0], 5000);
  assert.ok(f.calls.sleeps.some(ms => ms === 30_000));
  const [a, b] = waitEvents(f);
  assert.ok(Date.parse(b.notBefore) - Date.parse(a.notBefore) >= 120_000);
});

test('cancelar la tarea en espera deja la cola detenida sin inferencias nuevas', async t => {
  const f = await setup(t);
  f.quota.sleep = async ms => { f.advance(ms); f.store.cancel(f.task.id); };
  const result = await execute(f.store, f.task.id, f.options);
  assert.equal(result.status, 'cancelled');
  assert.equal(await readFile(f.counter, 'utf8'), '1');
  assert.equal(quotaStatus(f.store)[0].reason, 'quota_authority_changed');
});

test('revocar habilitación en el archivo de límites bloquea la reanudación', async t => {
  const f = await setup(t);
  f.quota.sleep = async ms => { f.advance(ms); f.config.enabledEngines = []; };
  const result = await execute(f.store, f.task.id, f.options);
  assert.equal(result.status, 'blocked');
  assert.equal(quotaStatus(f.store)[0].reason, 'quota_engine_not_enabled');
  assert.equal(await readFile(f.counter, 'utf8'), '1');
});

test('una revisión realizada mientras espera no se reintenta', async t => {
  const f = await setup(t);
  f.quota.sleep = async ms => {
    f.advance(ms);
    await f.store.revise(f.task.id, { ...f.task.contract, variant: 'medium' }, { expectedRevision: 1, reason: 'Decisión del operador' });
  };
  await execute(f.store, f.task.id, f.options);
  assert.equal(quotaStatus(f.store)[0].reason, 'quota_authority_changed');
  assert.equal(await readFile(f.counter, 'utf8'), '1');
});

test('no se concede un turno cuando el presupuesto restante es cero', async t => {
  const f = await setup(t, { budget: { maxTurns: 1 } });
  const result = await execute(f.store, f.task.id, f.options);
  assert.equal(result.status, 'blocked');
  assert.equal(quotaStatus(f.store)[0].reason, 'quota_budget_exhausted_or_unmeasurable');
  assert.equal(f.calls.sleeps.length, 0);
});

test('un sucesor blocked por verificación se conserva sin clasificarlo como cuota', async t => {
  const f = await setup(t, { rounds: [exhausted, { ...fix, steps: [turn] }] });
  const result = await execute(f.store, f.task.id, f.options);
  assert.equal(result.status, 'blocked');
  assert.notEqual(result.id, f.task.id);
  assert.equal(quotaStatus(f.store)[0].finalTaskId, result.id);
  assert.equal(quotaStatus(f.store)[0].phase, 'halted');
  assert.equal((await drainQuota(f.store, f.options))[0].id, result.id);
  assert.equal(await readFile(f.counter, 'utf8'), '2');
});

test('crash antes de encolar se reconstruye desde el run acabado y la cola se deduplica', async t => {
  const f = await setup(t);
  const controller = createQuotaController(f.store, f.quota);
  const before = await snapshot(f.root);
  await assert.rejects(controller.run(f.task.id, () => assert.fail('unexpected attempt'), () => {
    const run = f.store.begin(f.task.id, before, f.root);
    f.store.chargeTokens(run.id, 1);
    f.store.finish(run.id, 'blocked', 'rate_limit_error', { quota: {
      rootTaskId: f.task.id, route: executionRoute(claude), snapshot: before.hash, blocker: { category: 'quota' }, repairs: 0,
    } });
    throw new Error('crash between finish and enqueue');
  }), /crash between finish and enqueue/);
  assert.deepEqual(quotaStatus(f.store), []);
  f.quota.sleep = async () => f.abort.abort();
  await createQuotaController(f.store, { ...f.quota, signal: f.abort.signal }).drain(() => assert.fail('must wait'));
  assert.equal(quotaStatus(f.store).length, 1);
  assert.deepEqual(waitEvents(f).map(e => e.state), ['waiting']);
});

test('reinicio después de reservar no duplica un sucesor ni un intento empezado', async t => {
  const f = await setup(t);
  f.quota.sleep = async () => f.abort.abort();
  await execute(f.store, f.task.id, f.options);
  f.advance(10_000);
  f.config.providers['claude-code'] = windows(0);
  const next = new Store(f.store.file);
  try {
    const controller = createQuotaController(next, { ...f.quota, sleep: async () => { throw new Error('unexpected wait'); } });
    await assert.rejects(controller.drain(async id => {
      const task = next.task(id);
      next.begin(id, await snapshot(task.contract.workspace), task.contract.workspace);
      throw new Error('simulated controller loss');
    }), /simulated controller loss/);
    const [result] = await controller.drain(async () => assert.fail('active lease must not redispatch'));
    assert.equal(result.status, 'running');
    assert.equal(quotaStatus(next)[0].phase, 'halted');
    assert.equal(waitEvents(f).filter(e => e.state === 'resumed').length, 1);
    assert.equal(next.list().length, 2);
  } finally { next.close(); }
});

test('WIP respeta el hook y el rechazo detiene el reroute antes del sucesor', async t => {
  const f = await setup(t, { rounds: [{ ...exhausted, steps: [turn, fakeFix] }], reroute: true });
  const marker = path.join(f.home, 'hook-ran');
  await mkdir(path.join(f.home, 'hooks'));
  await writeFile(path.join(f.home, 'hooks/pre-commit'), `#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(marker)}, 'called');\nprocess.exit(1);\n`, { mode: 0o700 });
  f.git('config', 'core.hooksPath', path.join(f.home, 'hooks'));
  const head = f.git('rev-parse', 'HEAD');
  const result = await execute(f.store, f.task.id, f.options);
  assert.equal(result.status, 'blocked');
  assert.equal(await readFile(marker, 'utf8'), 'called');
  assert.equal(f.git('rev-parse', 'HEAD'), head);
  assert.equal(f.store.list().length, 1);
  assert.equal(quotaStatus(f.store)[0].phase, 'halted');
});

test('los destinos excluyen Codex como cliente y Claude bajo OpenCode', () => {
  for (const model of ['codex/default', 'anthropic/claude-3', 'fixture/claude4', 'CLAUDE-CODE/model']) assert.equal(executionRoute(model), null);
  assert.deepEqual(executionRoute('claude-code/opus'), { client: 'claude-code', model: 'claude-code/opus' });
});

test('WIP audita el hook y drena sus descendientes antes de detener el reroute', async t => {
  const f = await setup(t, { rounds: [{ ...exhausted, steps: [turn, fakeFix] }], reroute: true });
  const marker = path.join(f.home, 'hook-child');
  await mkdir(path.join(f.home, 'hooks'));
  await writeFile(path.join(f.home, 'hooks/pre-commit'), `#!${process.execPath}
const { spawn } = require('node:child_process');
const child = spawn(${JSON.stringify(process.execPath)}, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
require('node:fs').writeFileSync(${JSON.stringify(marker)}, JSON.stringify({ pid: child.pid, owner: process.env.PHANTOM_OWNER }));
child.unref();
`, { mode: 0o700 });
  f.git('config', 'core.hooksPath', path.join(f.home, 'hooks'));
  const result = await execute(f.store, f.task.id, f.options);
  assert.equal(result.status, 'blocked');
  assert.equal(f.store.list().length, 1, 'un hook que deja procesos no permite crear sucesor');
  assert.equal(quotaStatus(f.store)[0].phase, 'halted');
  const child = JSON.parse(await readFile(marker, 'utf8'));
  assert.ok(child.owner.startsWith(path.dirname(f.store.file) + ':'), 'el hook hereda la instancia dueña');
  try {
    const stat = await readFile(`/proc/${child.pid}/stat`, 'utf8');
    assert.equal(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[0], 'Z', 'el descendiente no sigue ejecutándose');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const ended = f.store.events(f.task.id).find(e => e.type === 'quota.process_exited');
  assert.ok(ended?.data.quiet, 'se conserva el recibo de quiescencia');
  assert.ok(ended.data.receipt.owner);
});
