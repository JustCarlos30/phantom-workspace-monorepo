import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fixture } from '../helpers.mjs';
import { coordinationFixture } from '../coordination-helpers.mjs';
import { worker, waitFor } from '../recovery-helpers.mjs';
import { recover, verifyRecovered } from '../../src/recovery.mjs';
import { processStatus } from '../../src/process-identity.mjs';
import { snapshot } from '../../src/workspace.mjs';
import { scriptedProvider } from '../../examples/scripted-provider.mjs';
import { coordinationProvider } from '../../examples/coordinated-provider.mjs';

test('SIGKILL durante preflight detiene engine/check registrados, incluso si ignoran TERM, y no repite el check', { timeout: 30000 }, async t => {
  const f = await fixture(t), marker = path.join(f.home, 'check-effects');
  await writeFile(path.join(f.root, 'slow.mjs'), `import {writeFileSync} from 'node:fs'; writeFileSync(${JSON.stringify(marker)},'ONE_EFFECT'); process.on('SIGTERM',()=>{}); setInterval(()=>{},1000);\n`);
  const task = f.store.create({ ...f.spec, checks: [{ name: 'Espera', argv: [process.execPath, 'slow.mjs'], protect: ['slow.mjs'], timeoutMs: 20000 }] });
  const base = await snapshot(f.root);
  const w = worker(t, { mode: 'execute', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts'), options: { model: 'fixture/model', env: { OPENCODE_DB: path.join(f.home, 'engine.sqlite'), OPENCODE_DISABLE_MODELS_FETCH: '1' } } });
  await w.ready;
  await waitFor(async () => { try { return await readFile(marker, 'utf8'); } catch { return false; } });
  w.child.kill('SIGKILL'); await w.exited;
  const id = f.store.task(task.id).latestRun;
  assert.ok(f.store.run(id).processes.some(p => p.kind === 'engine'));
  const result = await recover(f.store, task.id);
  assert.equal(result.status, 'recovered'); assert.equal(await readFile(marker, 'utf8'), 'ONE_EFFECT');
  assert.equal((await snapshot(f.root)).hash, base.hash);
  assert.ok(f.store.run(id).processes.every(p => p.quiet && (!p.identity || processStatus(p.identity).status !== 'alive')));
  assert.equal(f.store.run(id).turns, 0); assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});

test('OpenCode real: caída después de editar conserva el parche y CLI recover/verify cierra sin otra inferencia', { timeout: 90000 }, async t => {
  const f = await fixture(t), task = f.store.create(f.spec); let w;
  const mock = await scriptedProvider(f.root, 'wait', () => w.child.kill('SIGKILL')); t.after(mock.close);
  w = worker(t, { mode: 'execute', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts'), options: { model: 'fixture/fixture-model', provider: mock.config,
    env: { OPENCODE_DB: path.join(f.home, 'engine.sqlite'), OPENCODE_DISABLE_MODELS_FETCH: '1' } } });
  await w.ready; await w.exited;
  assert.equal(mock.requests.length, 2);
  const id = f.store.task(task.id).latestRun;
  assert.equal(f.store.run(id).status, 'running'); assert.match(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), /a \+ b/);
  const bin = fileURLToPath(new URL('../../bin/phantom.mjs', import.meta.url));
  const cli = async command => JSON.parse((await promisify(execFile)(process.execPath, [bin, command, task.id, '--data', path.join(f.home, 'state'), '--json'], { timeout: 20000 })).stdout);
  const recovered = await cli('recover'); assert.equal(recovered.status, 'recovered');
  const receipt = JSON.parse(await readFile(recovered.evidence, 'utf8'));
  assert.match(await readFile(receipt.reports[0].patch, 'utf8'), /a \+ b/);
  assert.equal(receipt.reports[0].admittedTurns, 2);
  assert.equal(receipt.reports[0].usageStatus, 'unavailable_after_crash');
  const verified = await cli('verify'); assert.equal(verified.task.status, 'completed');
  assert.equal(verified.run.turns, 0); assert.equal(verified.run.mode, 'verification'); assert.equal(mock.requests.length, 2);
  assert.equal(f.store.run(id).status, 'interrupted');
  assert.equal(await readFile(path.join(f.root, 'personal.txt'), 'utf8'), 'Trabajo previo de Carlos\n');
});

test('OpenCode real: recuperar una card drena hijos y conserva sus worktrees sin publicar entregas parciales', { timeout: 120000 }, async t => {
  const f = await coordinationFixture(t), task = f.store.create(f.spec), base = await snapshot(f.root); let w, delivered = 0;
  const mock = await coordinationProvider(request => { if (!request.first && ++delivered === 2) w.child.kill('SIGKILL'); }); t.after(mock.close);
  w = worker(t, { mode: 'execute', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts'), options: { model: 'fixture/fixture-model', provider: mock.config, env: { OPENCODE_DISABLE_MODELS_FETCH: '1' } } });
  await w.ready; await w.exited;
  assert.equal(delivered, 2);
  const id = f.store.task(task.id).latestRun, result = await recover(f.store, task.id);
  assert.equal(result.task.status, 'blocked'); assert.equal((await snapshot(f.root)).hash, base.hash);
  for (const link of f.store.run(id).children) {
    const child = f.store.task(link.taskId); assert.ok(!['ready', 'running', 'verifying', 'recovering'].includes(child.status));
    assert.ok((await snapshot(child.contract.workspace)).hash);
    if (child.latestRun) assert.throws(() => f.store.consume(child.latestRun, 'model'), /terminado/);
  }
  assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
  await assert.rejects(verifyRecovered(f.store, task.id, { artifacts: path.join(f.home, 'artifacts') }), /hijos incompletos/);
});

test('OpenCode real: caída tras publicar permite verificar el conjunto usando las entregas ya completadas', { timeout: 120000 }, async t => {
  const f = await coordinationFixture(t), marker = path.join(f.home, 'published-check-entered');
  const checkFile = path.join(f.root, 'check.mjs');
  await writeFile(checkFile, `${await readFile(checkFile, 'utf8')}\nimport {existsSync,writeFileSync} from 'node:fs';\nif(process.cwd()===${JSON.stringify(f.root)}&&!existsSync(${JSON.stringify(marker)})){writeFileSync(${JSON.stringify(marker)},'entered');await new Promise(()=>{});}\n`);
  // Un handle mantiene vivo el check mientras se interrumpe el controlador.
  await writeFile(checkFile, (await readFile(checkFile, 'utf8')).replace('await new Promise(()=>{});', 'await new Promise(()=>{setInterval(()=>{},1000)});'));
  const task = f.store.create(f.spec), mock = await coordinationProvider(); t.after(mock.close);
  const w = worker(t, { mode: 'execute', taskId: task.id, data: f.store.file, artifacts: path.join(f.home, 'artifacts'), options: { model: 'fixture/fixture-model', provider: mock.config, env: { OPENCODE_DISABLE_MODELS_FETCH: '1' } } });
  await w.ready; await waitFor(async () => { try { return await readFile(marker, 'utf8'); } catch { return false; } }, 60000);
  const oldId = f.store.task(task.id).latestRun, children = f.store.run(oldId).children;
  assert.ok(children.every(c => f.store.task(c.taskId).status === 'completed'));
  const published = await snapshot(f.root); w.child.kill('SIGKILL'); await w.exited;
  const count = mock.requests.length; await recover(f.store, task.id);
  const verified = await verifyRecovered(f.store, task.id, { artifacts: path.join(f.home, 'artifacts') });
  assert.equal(verified.status, 'completed', verified.reason);
  const run = f.store.run(verified.latestRun);
  assert.equal(run.mode, 'verification'); assert.equal(run.recoveryOf, oldId); assert.equal(run.reusedChildrenOf, oldId);
  assert.deepEqual(run.children, children); assert.equal(run.turns, 0); assert.equal(mock.requests.length, count);
  assert.equal(run.evidence.at(-1).stage, 'publication'); assert.equal((await snapshot(f.root)).hash, published.hash);
  assert.equal(f.store.run(oldId).status, 'interrupted'); assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n, 0);
});
