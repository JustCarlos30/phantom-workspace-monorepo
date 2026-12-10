import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { commitBase, fakeFix, fixture } from './helpers.mjs';
import { quotaStatus } from '../src/quota-controller.mjs';

const cli = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
const fakeClaude = new URL('./fake-claude.mjs', import.meta.url).href;
// Un alias real: la admisión rechaza alias de Claude desconocidos aunque el binario sea falso.
const model = 'claude-code/haiku';
const turn = { type: 'turn', message: { id: 'msg_1', model: 'fake', usage: { input_tokens: 3, output_tokens: 2 } } };
const fix = { steps: [turn, fakeFix] };
const blocked = { steps: [turn], result: { is_error: true, result: 'rate_limit_error' } };
const provider = percent => ({ available: true, status: 'ok', windows: [{ percent, resetsAt: null }] });

async function setup(t, { reroute = false, openCodeQuota = false, rounds = [blocked, fix] } = {}) {
  await mkdir('/tmp/opencode', { recursive: true });
  const f = await fixture(t);
  const bin = path.join(f.home, 'bin'), counter = path.join(f.home, 'attempts'), limits = path.join(f.home, 'limits.json');
  await mkdir(bin);
  const executable = (name, text) => writeFile(path.join(bin, name), `#!${process.execPath}\n${text}`, { mode: 0o700 });
  await executable('claude', `process.env.FAKE_CLAUDE_SCRIPT = ${JSON.stringify(JSON.stringify({ rounds, counter }))}; import(${JSON.stringify(fakeClaude)});`);
  await executable('systemd-inhibit', 'process.exit(1);');
  await executable('opencode', `
const { createServer } = require('node:http');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const counter = ${JSON.stringify(counter)}, simulateQuota = ${openCodeQuota};
const session = 'quota-fixture';
const control = async (endpoint, data = {}) => {
  const r = await fetch(process.env.PHANTOM_CONTROL_URL + endpoint, {
    method: 'POST', headers: { Authorization: 'Bearer ' + process.env.PHANTOM_CONTROL_TOKEN },
    body: JSON.stringify({ sessionID: session, model: 'model', ...data }) });
  if (!r.ok) throw Error(await r.text());
};
const messages = [];
const server = createServer(async (req, res) => {
  const route = new URL(req.url, 'http://localhost').pathname;
  let value = {};
  try {
    if (route === '/global/health') value = { version: 'quota-fixture' };
    else if (route === '/agent') { await control('/ready'); value = []; }
    else if (route === '/provider') value = { all: [{ id: 'fixture', models: { model: {} } }], connected: ['fixture'] };
    else if (route === '/session') value = { id: session };
    else if (route.endsWith('/message') && req.method === 'GET') value = messages;
    else if (route.endsWith('/message')) {
      for await (const chunk of req) {}
      await control('/model');
      value = { info: { id: 'fixture', role: 'assistant', tokens: { input: 2, output: 1 } }, parts: [{ type: 'text', text: 'Listo' }] };
      if (simulateQuota && !existsSync(counter)) {
        writeFileSync(counter, '1');
        value.info.error = { name: 'APIError', data: { statusCode: 429, message: 'rate_limit_error' } };
      } else if (simulateQuota) {
        writeFileSync(counter, '2');
        await control('/before', { callID: 'edit', tool: 'edit', args: { filePath: 'sum.mjs', oldString: 'a - b', newString: 'a + b' } });
        writeFileSync('sum.mjs', readFileSync('sum.mjs', 'utf8').replace('a - b', 'a + b'));
        await control('/after', { callID: 'edit', tool: 'edit', output: 'edited' });
      }
      messages.push(value);
    }
    res.end(JSON.stringify(value));
  } catch (e) { res.statusCode = 500; res.end(e.message); }
});
server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port));`);
  await writeFile(path.join(f.root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: [], engines: ['claude-code', 'fixture'] }));
  const git = commitBase(f.root);
  git('config', 'user.name', 'Quota CLI test'); git('config', 'user.email', 'quota@example.invalid');
  async function setQuota(percent) {
    await writeFile(limits, JSON.stringify({ enabledEngines: reroute ? ['claude-code', 'opencode'] : [openCodeQuota ? 'opencode' : 'claude-code'],
      providers: { 'claude-code': provider(percent), opencode: provider(openCodeQuota ? percent : 0) },
      equivalents: reroute ? { [`claude-code:${model}`]: [{ client: 'opencode', model: 'fixture/model' }] } : {} }));
  }
  await setQuota(100);
  const children = [];
  t.after(async () => { for (const child of children) child.kill('SIGKILL'); await Promise.allSettled(children.map(c => c.done)); });
  function launch(args, withLimits = true) {
    const child = spawn(process.execPath, [cli, ...args, '--data', path.dirname(f.store.file), '--json', ...(withLimits ? ['--quota-limits', limits] : [])], {
      cwd: f.home, env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push(child);
    child.done = new Promise((resolve, reject) => {
      let stdout = '', stderr = '';
      child.stdout.on('data', chunk => { stdout += chunk; }); child.stderr.on('data', chunk => { stderr += chunk; });
      child.once('error', reject); child.once('close', (code, signal) => resolve({ code, stdout, stderr, signal }));
    });
    return child;
  }
  async function waiting(child) {
    for (let i = 0; i < 300; i++) {
      if (child.exitCode !== null) assert.fail((await child.done).stderr);
      const entry = quotaStatus(f.store).find(e => e.waiting);
      if (entry) return entry;
      await delay(25);
    }
    assert.fail('no se publicó una espera durable');
  }
  return { ...f, launch, waiting, setQuota, counter, git };
}

function json(result, code = 0) {
  assert.equal(result.code, code, result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}

test('CLI do permanece activo, refresca el archivo y vuelve con evidencia aceptada', { timeout: 30_000 }, async t => {
  const f = await setup(t);
  const child = f.launch(['do', 'Corregir suma', '--workspace', f.root, '--scope', 'sum.mjs', '--protect', 'check.mjs',
    '--check', JSON.stringify([process.execPath, 'check.mjs']), '--model', model]);
  const entry = await f.waiting(child);
  assert.equal(child.exitCode, null);
  const status = json(await f.launch(['quota', 'status'], false).done);
  assert.equal(status[0].taskId, entry.taskId);
  const rejected = await f.launch(['run', entry.taskId, '--model', model], false).done;
  assert.equal(rejected.code, 1);
  assert.match(rejected.stderr, /quota drain/);
  await f.setQuota(0);
  const result = json(await child.done);
  assert.equal(result.task.status, 'completed');
  assert.equal(result.run.evidence.at(-1).passed, true);
  assert.notEqual(result.task.id, entry.taskId);
});

test('SIGKILL en espera seguido de dos quota drain recupera un único sucesor', { timeout: 30_000 }, async t => {
  const f = await setup(t);
  const task = f.store.create({ ...f.spec, model });
  const first = f.launch(['run', task.id]);
  await f.waiting(first);
  first.kill('SIGKILL');
  assert.equal((await first.done).signal, 'SIGKILL');
  await f.setQuota(0);
  const drains = await Promise.all([f.launch(['quota', 'drain']).done, f.launch(['quota', 'drain']).done]);
  const [a, b] = drains.map(output => json(output)[0]);
  assert.equal(a.task.status, 'completed');
  assert.equal(a.run.id, b.run.id);
  assert.equal(await readFile(f.counter, 'utf8'), '2');
  assert.equal(f.store.list().length, 2);
  const events = f.store.events(task.id).filter(e => e.type === 'quota.queue');
  assert.deepEqual(events.map(e => e.data.state), ['waiting', 'resumed']);
});

test('reroute CLI hace commit WIP con hooks y acredita el diff original sin tocar otros archivos', { timeout: 30_000 }, async t => {
  const f = await setup(t, { reroute: true, rounds: [{ ...blocked, steps: [turn, fakeFix] }] });
  const hook = path.join(f.home, 'hook-called');
  await mkdir(path.join(f.home, 'hooks'));
  await writeFile(path.join(f.home, 'hooks/pre-commit'), `#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(hook)}, 'yes');\n`, { mode: 0o700 });
  f.git('config', 'core.hooksPath', path.join(f.home, 'hooks'));
  const task = f.store.create({ ...f.spec, model });
  const result = json(await f.launch(['run', task.id]).done);
  assert.equal(result.task.status, 'completed');
  assert.equal(result.task.contract.model, 'fixture/model');
  assert.deepEqual(result.run.result.changed, ['sum.mjs']);
  assert.equal(await readFile(hook, 'utf8'), 'yes');
  assert.equal(f.git('show', '--name-only', '--format=', 'HEAD'), 'sum.mjs');
  assert.equal(f.git('status', '--porcelain'), '');
  assert.deepEqual(f.store.events(task.id).filter(e => e.type === 'quota.queue').map(e => e.data.state), ['rerouted', 'resumed']);
});

test('OpenCode HTTP 429 estructurado encola y reanuda por la ruta original', { timeout: 30_000 }, async t => {
  const f = await setup(t, { openCodeQuota: true });
  const task = f.store.create({ ...f.spec, model: 'fixture/model' });
  const child = f.launch(['run', task.id]);
  const entry = await f.waiting(child);
  assert.deepEqual(entry.from, { client: 'opencode', model: 'fixture/model' });
  await f.setQuota(0);
  const result = json(await child.done);
  assert.equal(result.task.status, 'completed');
  assert.equal(result.task.contract.model, 'fixture/model');
  assert.equal(await readFile(f.counter, 'utf8'), '2');
});
