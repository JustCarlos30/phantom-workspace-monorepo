import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runNative } from '../evaluations/efficiency/native.mjs';
import { scriptedProvider } from '../examples/scripted-provider.mjs';
import { Store } from '../src/store.mjs';
import { execute } from '../src/runtime.mjs';

const binary = process.argv[2] ?? 'opencode';
const version = execFileSync(binary, ['--version'], { encoding: 'utf8', timeout: 10_000 }).trim();
const home = await mkdtemp(path.join(tmpdir(), 'phantom-quota-benchmark-'));
const resetMs = 4_000, model = 'fixture/fixture-model', budget = { timeoutMs: 35_000, maxTurns: 8, maxTools: 8, maxRepairs: 0 };
const goal = 'Corrige sum.mjs para sumar a y b (no modifiques check.mjs).';

async function trial(directory, arm) {
  const root = path.join(directory, 'repo');
  await mkdir(root, { recursive: true });
  execFileSync('git', ['init', '--quiet', root]);
  await writeFile(path.join(root, 'sum.mjs'), 'export const sum = (a, b) => a - b;\n');
  await writeFile(path.join(root, 'check.mjs'), `import assert from 'node:assert/strict'; import { sum } from './sum.mjs'; assert.equal(sum(2, 3), 5);\n`);
  await writeFile(path.join(root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: [], engines: ['fixture'] }));
  const mock = await scriptedProvider(root);
  const config = mock.config, endpoint = config.provider.fixture.options.baseURL;
  let resetAt, requests = 0, responses429 = 0;
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      requests++;
      resetAt ??= Date.now() + resetMs;
      if (Date.now() < resetAt) {
        responses429++;
        res.writeHead(429, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: { message: 'Synthetic rate_limit_error', type: 'rate_limit_error', code: 'rate_limit_error' } }));
      }
      const forwarded = await fetch(endpoint + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: Buffer.concat(chunks) });
      res.writeHead(forwarded.status, { 'Content-Type': forwarded.headers.get('content-type') });
      for await (const chunk of forwarded.body) res.write(chunk);
      res.end();
    } catch { res.destroy(); }
  });
  let store;
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    config.provider.fixture.options.baseURL = `http://127.0.0.1:${server.address().port}/v1`;
    const env = { HOME: directory, XDG_DATA_HOME: directory, XDG_STATE_HOME: directory, XDG_CACHE_HOME: directory,
      OPENCODE_DB: path.join(directory, 'engine.sqlite'), OPENCODE_DISABLE_MODELS_FETCH: '1', OPENCODE_DISABLE_LSP_DOWNLOAD: '1' };
    const started = performance.now();
    let status, reason, transitions = null, nativePure = null, accepted = null;
    if (arm === 'native') {
      const result = await runNative({ root, home: path.join(directory, 'native'), prompt: goal, model, variant: 'low', budget, provider: config, env, binary });
      ({ status, reason } = result);
      nativePure = result.configuration?.pureFlag ?? null;
    } else {
      store = new Store(path.join(directory, 'state/phantom.sqlite'));
      const task = store.create({ goal, model, variant: 'low', lane: 'direct', workspace: root, scope: ['sum.mjs'], budget,
        checks: [{ name: 'Suma', argv: [process.execPath, 'check.mjs'], protect: ['check.mjs'] }] });
      const signal = AbortSignal.timeout(budget.timeoutMs + resetMs + 10_000);
      const result = await execute(store, task.id, { binary, provider: config, artifacts: path.join(directory, 'artifacts'), env, signal,
        quota: { readLimits: () => ({ enabledEngines: ['opencode'], equivalents: {}, providers: { opencode: {
          available: true, status: 'ok', windows: [{ percent: resetAt && Date.now() < resetAt ? 100 : 0, resetsAt: null }],
        } } }), inhibitor: { hold() {}, release() {} } } });
      ({ status, reason } = result);
      transitions = store.list().flatMap(item => store.events(item.id)).filter(e => e.type === 'quota.queue').sort((a, b) => a.seq - b.seq).map(e => e.data.state);
      accepted = result.status === 'completed';
    }
    const elapsedMs = Math.round(performance.now() - started);
    let checkPassed = false;
    try { execFileSync(process.execPath, ['check.mjs'], { cwd: root, stdio: 'ignore', timeout: 5_000 }); checkPassed = true; } catch { /* A failed check is an observed outcome. */ }
    return { arm, status, reason, elapsedMs, requests, responses429, checkPassed, accepted, transitions, nativePure };
  } finally {
    store?.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await mock.close();
  }
}

const rows = [];
for (const arm of ['native', 'harness', 'harness', 'native']) {
  const directory = await mkdtemp(path.join(home, 'trial-'));
  rows.push(await trial(directory, arm));
}
console.log(JSON.stringify({ fixture: 'synthetic local provider; no real quota', version, home, resetMs, rows }, null, 2));
