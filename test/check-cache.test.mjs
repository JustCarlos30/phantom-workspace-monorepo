import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { checkCacheKey, createCheckCache, dependencyFingerprint } from '../src/checks.mjs';
import { execute } from '../src/runtime.mjs';
import { snapshot } from '../src/workspace.mjs';

const fixed = 'export const sum = (a, b) => a + b;\n';
const options = f => ({ model: 'fixture/fixture-model', artifacts: path.join(f.home, 'artifacts'), startupMode: 'serial',
  knowledge: false, skills: false, env: { OPENCODE_DB: path.join(f.home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' } });

// Protocolo scripted de tdd-preflight: una escritura autorizada y una respuesta final.
async function scriptedWrite(t, root) {
  let turn = 0;
  const server = createServer(async (req, res) => {
    for await (const _chunk of req) { /* consumir la petición */ }
    const tool = turn++ === 0;
    const delta = tool ? { role: 'assistant', tool_calls: [{ index: 0, id: 'call_fix', type: 'function', function: {
      name: 'edit', arguments: JSON.stringify({ filePath: path.join(root, 'sum.mjs'), oldString: 'a - b', newString: 'a + b' }),
    } }] } : { role: 'assistant', content: 'Suma corregida.' };
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const chunk = (delta, finish_reason = null, extra = {}) => `data: ${JSON.stringify({ id: `fixture-${turn}`, object: 'chat.completion.chunk', created: 1,
      model: 'fixture-model', choices: [{ index: 0, delta, finish_reason }], ...extra })}\n\n`;
    res.write(chunk(delta));
    res.write(chunk({}, tool ? 'tool_calls' : 'stop', { usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } }));
    res.end('data: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return { provider: { fixture: {
    npm: '@ai-sdk/openai-compatible', name: 'Cache fixture', options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' },
    models: { 'fixture-model': { name: 'Fixture', tool_call: true, limit: { context: 32768, output: 2048 }, cost: { input: 0, output: 0 } } },
  } } };
}

function countedCheck(f) {
  const counter = path.join(f.home, 'check-runs.txt');
  return { ...f.spec.checks[0], argv: [process.execPath, '--input-type=module', '-e',
    `import { appendFileSync } from 'node:fs'; appendFileSync(${JSON.stringify(counter)}, 'run\\n'); await import('./check.mjs');`] };
}

const executions = async f => (await readFile(path.join(f.home, 'check-runs.txt'), 'utf8')).trim().split('\n').length;

test('cache key ignores revision/index and tracks content, modes and check execution inputs', () => {
  const base = { entries: { 'sum.mjs': { hash: 'content', mode: 0o644 } }, revision: 'a', index: 'first', hash: 'snapshot-a' };
  const spec = { name: 'sum', argv: ['node', '--test', 'sum.test.mjs'], cwd: '.', timeoutMs: 5000, minPassedTests: 1 };
  const key = checkCacheKey(base, spec);
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.equal(checkCacheKey({ ...base, revision: 'b', index: 'second', hash: 'snapshot-b' }, spec), key);
  assert.equal(checkCacheKey(base, { ...spec, kind: 'regression', minNewPassedTests: 10 }), key);
  for (const entry of [{ hash: 'changed', mode: 0o644 }, { hash: 'content', mode: 0o755 }]) {
    assert.notEqual(checkCacheKey({ ...base, entries: { 'sum.mjs': entry } }, spec), key);
  }
  for (const extra of [{ name: 'other' }, { argv: [...spec.argv, '--test-only'] }, { cwd: 'test' }, { timeoutMs: 6000 }, { minPassedTests: 2 }]) {
    assert.notEqual(checkCacheKey(base, { ...spec, ...extra }), key);
  }
  const entries = { z: { hash: 'z', mode: 0o644 }, a: { hash: 'a', mode: 0o644 } };
  assert.equal(checkCacheKey({ entries }, spec), checkCacheKey({ entries: { a: entries.a, z: entries.z } }, spec));
});

test('cache persists raw results and provenance with private permissions', async t => {
  const f = await fixture(t), directory = path.join(f.home, 'cache');
  const cache = createCheckCache(directory), key = checkCacheKey(await snapshot(f.root), f.spec.checks[0]);
  assert.equal(await cache.get(key), null);
  const rawResult = { name: 'sum', passed: false, error: 'insufficient_passing_tests', tests: { counts: { passed: 0 } }, stdout: 'report', stderr: '' };
  const provenance = { runId: 'run-first', at: '2026-11-13T00:00:00.000Z' };
  await cache.put(key, rawResult, provenance);
  assert.deepEqual(await createCheckCache(directory).get(key), { rawResult, provenance });
  assert.equal((await stat(directory)).mode & 0o777, 0o700);
  assert.equal((await stat(path.join(directory, `${key}.json`))).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(directory), [`${key}.json`]);
  await writeFile(path.join(directory, `${key}.json`), '{partial');
  assert.equal(await cache.get(key), null);
});

test('cache excludes timeout, process_guard, cancellation and output limits', async t => {
  const f = await fixture(t), cache = createCheckCache(path.join(f.home, 'cache'));
  for (const error of ['timeout', 'process_guard: x', 'process_guard', 'cancelled', 'output_limit']) {
    const key = checkCacheKey({ entries: {} }, { name: error });
    await cache.put(key, { passed: false, error }, { runId: 'run', at: 'now' });
    assert.equal(await cache.get(key), null, error);
  }
  const key = checkCacheKey({ entries: {} }, { name: 'success' });
  await cache.put(key, { passed: true, error: null }, { runId: 'run', at: 'now' });
  assert.equal((await cache.get(key)).rawResult.passed, true);
});

test('successive tasks on the same base reuse preflight raw results', { timeout: 120000 }, async t => {
  const f = await fixture(t), original = await readFile(path.join(f.root, 'sum.mjs'), 'utf8');
  const checks = [countedCheck(f)];
  const first = f.store.create({ ...f.spec, checks });
  const result = await execute(f.store, first.id, { ...options(f), provider: await scriptedWrite(t, f.root) });
  assert.equal(result.status, 'completed', result.reason);
  assert.equal(await executions(f), 2);
  await writeFile(path.join(f.root, 'sum.mjs'), original);
  const second = f.store.create({ ...f.spec, checks });
  const next = await execute(f.store, second.id, { ...options(f), provider: await scriptedWrite(t, f.root) });
  assert.equal(next.status, 'completed', next.reason);
  const run = f.store.run(next.latestRun), firstRun = f.store.run(result.latestRun);
  const events = f.store.events(second.id).filter(e => e.type === 'checks.cache_hit');
  assert.deepEqual(events.map(e => e.data), [{ stage: 'preflight', checks: [checks[0].name] }]);
  const baseline = JSON.parse(await readFile(path.join(run.artifacts, 'baseline-checks.json'), 'utf8'));
  assert.equal(baseline[0].cached.runId, firstRun.id);
  assert.equal(baseline[0].cached.key, checkCacheKey(firstRun.base, f.store.task(first.id).contract.checks[0]));
  assert.ok(Number.isFinite(Date.parse(baseline[0].cached.at)));
  assert.equal(baseline[0].passed, false, 'un fallo crudo cacheado sigue siendo un fallo');
  assert.equal(await executions(f), 3, 'solo se ejecuta la verificación final en la segunda tarea');
  assert.equal(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), fixed);
});

test('git commit derives evidence from verification without executing checks again', { timeout: 90000 }, async t => {
  const f = await fixture(t);
  const git = (...args) => execFileSync('git', args, { cwd: f.root, encoding: 'utf8' }).trim();
  git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
  git('add', '.'); git('commit', '-qm', 'base');
  const checks = [countedCheck(f)];
  const task = f.store.create({ ...f.spec, checks, git: { message: 'Verified sum fix' } });
  const result = await execute(f.store, task.id, { ...options(f), provider: await scriptedWrite(t, f.root) });
  assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun);
  const receipt = JSON.parse(await readFile(path.join(run.artifacts, 'git-verification.json'), 'utf8'));
  const verified = JSON.parse(await readFile(path.join(run.artifacts, 'verification-0.json'), 'utf8'));
  assert.equal(receipt.stage, 'commit');
  assert.deepEqual(receipt.reusedFrom, { round: 0, snapshot: verified.snapshot, reason: 'commit_content_identical' });
  assert.equal(receipt.stable, true); assert.equal(receipt.passed, true);
  assert.deepEqual(receipt.checks, verified.checks);
  assert.equal(receipt.snapshot, (await snapshot(f.root)).hash);
  assert.equal(run.evidence.at(-1).stage, 'commit');
  assert.equal(await executions(f), 2, 'preflight y verificación; el commit no ejecuta checks');
  const before = JSON.parse(await readFile(path.join(run.artifacts, 'snapshot-0.json'), 'utf8'));
  const after = await snapshot(f.root), spec = f.store.task(task.id).contract.checks[0];
  assert.notEqual(before.hash, after.hash);
  assert.equal(checkCacheKey(before, spec), checkCacheKey(after, spec));
  const entry = await createCheckCache(path.join(f.home, 'artifacts', 'check-cache')).get(checkCacheKey(after, spec));
  assert.deepEqual(entry.rawResult, verified.checks[0]);
});

test('PHANTOM_CHECK_CACHE=0 disables reads and writes via run env or process.env', async t => {
  for (const source of ['run', 'process']) await t.test(source, async t => {
    const f = await fixture(t), opts = options(f);
    const task = f.store.create({ ...f.spec, checks: [{ ...countedCheck(f), kind: 'regression' }] });
    const spec = f.store.task(task.id).contract.checks[0], base = await snapshot(f.root);
    const cache = createCheckCache(path.join(opts.artifacts, 'check-cache')), key = checkCacheKey(base, spec);
    const provenance = { runId: 'seed', at: '2026-11-13T00:00:00.000Z' };
    await cache.put(key, { name: spec.name, passed: true, error: null }, provenance);
    const previous = process.env.PHANTOM_CHECK_CACHE;
    if (source === 'run') opts.env.PHANTOM_CHECK_CACHE = '0';
    else process.env.PHANTOM_CHECK_CACHE = '0';
    let result;
    try { result = await execute(f.store, task.id, { ...opts, binary: '/bin/false' }); }
    finally {
      if (previous === undefined) delete process.env.PHANTOM_CHECK_CACHE;
      else process.env.PHANTOM_CHECK_CACHE = previous;
    }
    assert.equal(result.status, 'blocked');
    assert.match(result.reason, /regresión previa/);
    assert.equal(await executions(f), 1);
    assert.equal(f.store.events(task.id).some(e => e.type === 'checks.cache_hit'), false);
    const baseline = JSON.parse(await readFile(path.join(f.store.run(result.latestRun).artifacts, 'baseline-checks.json'), 'utf8'));
    assert.equal(baseline[0].cached, undefined);
    assert.deepEqual((await cache.get(key)).provenance, provenance, 'la entrada existente no se sobrescribe');
  });
});

test('preflight does not cache checks that modify the workspace', async t => {
  const f = await fixture(t), opts = options(f);
  const task = f.store.create({ ...f.spec, checks: [{ name: 'mutating check', argv: [process.execPath, '-e',
    "require('node:fs').appendFileSync('sum.mjs', '// changed by check\\n')"] }] });
  const base = await snapshot(f.root), spec = f.store.task(task.id).contract.checks[0];
  const result = await execute(f.store, task.id, { ...opts, binary: '/bin/false' });
  assert.equal(result.status, 'blocked');
  assert.match(result.reason, /comprobaciones iniciales modificaron/);
  const cache = createCheckCache(path.join(opts.artifacts, 'check-cache'));
  assert.equal(await cache.get(checkCacheKey(base, spec)), null);
  assert.equal(await cache.get(checkCacheKey(await snapshot(f.root), spec)), null);
});

async function cacheFixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'phantom-check-cache-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('cache key tracks installed lockfiles in both check cwd and root', async t => {
  const root = await cacheFixture(t), cwd = 'package';
  await mkdir(path.join(root, cwd));
  const base = { entries: {} }, spec = { name: 'deps', cwd };
  const absent = checkCacheKey(base, spec, root);
  for (const directory of [root, path.join(root, cwd)]) {
    const modules = path.join(directory, 'node_modules');
    await mkdir(modules);
    const lock = path.join(modules, '.package-lock.json');
    await writeFile(lock, '{"version":1}');
    const before = checkCacheKey(base, spec, root);
    assert.notEqual(before, absent);
    const fingerprint = dependencyFingerprint(root, cwd);
    assert.equal(fingerprint[directory === root ? 'root' : 'cwd'],
      createHash('sha256').update('{"version":1}').digest('hex'));
    assert.equal(checkCacheKey(base, spec, fingerprint), before);
    await writeFile(lock, '{"version":2}');
    assert.notEqual(checkCacheKey(base, spec, root), before);
  }
});

test('cache key follows node_modules symlinks to the installed lockfile', async t => {
  const home = await cacheFixture(t), root = path.join(home, 'worktree'), installed = path.join(home, 'installed');
  await mkdir(root); await mkdir(installed);
  await symlink(installed, path.join(root, 'node_modules'), 'dir');
  const lock = path.join(installed, '.package-lock.json');
  await writeFile(lock, 'first');
  const base = { entries: {} }, spec = { cwd: '.' }, key = checkCacheKey(base, spec, root);
  assert.equal(dependencyFingerprint(root, '.').root, createHash('sha256').update('first').digest('hex'));
  await writeFile(lock, 'other');
  assert.notEqual(checkCacheKey(base, spec, root), key);
});

test('cache key stays compatible and stable without node_modules', async t => {
  const root = await cacheFixture(t), base = { entries: {} }, spec = { cwd: '.' };
  assert.equal(dependencyFingerprint(root, '.'), null);
  const key = checkCacheKey(base, spec);
  assert.equal(checkCacheKey(base, spec, root), key);
  await writeFile(path.join(root, 'ignored-file'), 'unrelated');
  assert.equal(checkCacheKey(base, spec, root), key);
});

test('dependency fallback records node_modules mtime and realpath without a lockfile', async t => {
  const home = await cacheFixture(t), root = path.join(home, 'worktree'), installed = path.join(home, 'installed');
  await mkdir(root); await mkdir(installed);
  const modules = path.join(root, 'node_modules');
  await symlink(installed, modules, 'dir');
  const base = { entries: {} }, spec = { cwd: '.' };
  const first = checkCacheKey(base, spec, root);
  assert.deepEqual(dependencyFingerprint(root, '.').root, {
    mtimeMs: (await stat(installed)).mtimeMs, realpath: await realpath(installed),
  });
  await utimes(installed, new Date('2020-01-01'), new Date('2020-01-01'));
  const second = checkCacheKey(base, spec, root);
  assert.notEqual(second, first);
  const other = path.join(home, 'other');
  await mkdir(other);
  await utimes(other, new Date('2020-01-01'), new Date('2020-01-01'));
  await rm(modules); await symlink(other, modules, 'dir');
  assert.notEqual(checkCacheKey(base, spec, root), second);
});

test('cache keeps output tails and full test counts without mutating the raw result', async t => {
  const root = await cacheFixture(t), cache = createCheckCache(root);
  const key = checkCacheKey({ entries: {} }, { name: 'long output' });
  const rawResult = { passed: true, error: null, stdout: 'a'.repeat(20000) + 'stdout tail',
    stderr: 'b'.repeat(20000) + 'stderr tail', tests: { counts: { passed: 12345, failed: 0, skipped: 6 } } };
  const original = structuredClone(rawResult), provenance = { runId: 'run', at: 'now' };
  await cache.put(key, rawResult, provenance);
  const entry = await cache.get(key);
  assert.deepEqual(entry.rawResult, { ...original, stdout: original.stdout.slice(-16384),
    stderr: original.stderr.slice(-16384), truncated: true });
  assert.deepEqual(entry.provenance, provenance);
  assert.deepEqual(rawResult, original);
});

test('cache honors custom output limits and marks truncation only when needed', async t => {
  const root = await cacheFixture(t), key = checkCacheKey({ entries: {} }, {});
  const cache = createCheckCache(root, { maxOutput: 4 });
  await cache.put(key, { passed: true, stdout: '1234', stderr: '123' }, { runId: 'run' });
  assert.equal((await cache.get(key)).rawResult.truncated, undefined);
  await cache.put(key, { passed: true, stdout: '12345', stderr: '123' }, { runId: 'run' });
  assert.deepEqual((await cache.get(key)).rawResult, { passed: true, stdout: '2345', stderr: '123', truncated: true });
  const empty = createCheckCache(root, { maxOutput: 0 });
  await empty.put(key, { passed: true, stdout: 'text', stderr: '' }, { runId: 'run' });
  assert.deepEqual((await empty.get(key)).rawResult, { passed: true, stdout: '', stderr: '', truncated: true });
});

test('cache prunes oldest mtimes and retains the most recent maxEntries files', async t => {
  const root = await cacheFixture(t), cache = createCheckCache(root, { maxEntries: 3 });
  const keys = Array.from({ length: 5 }, (_, i) => checkCacheKey({ entries: {} }, { name: `entry-${i}` }));
  await writeFile(path.join(root, 'unrelated.tmp'), 'keep');
  // Deliberately use a different mtime order from insertion and filename order.
  for (const [i, year] of [[0, 2022], [1, 2020], [2, 2021]]) {
    await cache.put(keys[i], { passed: true }, { runId: `run-${i}` });
    await utimes(path.join(root, `${keys[i]}.json`), new Date(`${year}-01-01`), new Date(`${year}-01-01`));
  }
  await cache.put(keys[3], { passed: true }, { runId: 'run-3' });
  assert.deepEqual((await readdir(root)).filter(name => name.endsWith('.json')).sort(),
    [keys[0], keys[2], keys[3]].map(key => `${key}.json`).sort());
  await cache.put(keys[4], { passed: true }, { runId: 'run-4' });
  assert.deepEqual((await readdir(root)).filter(name => name.endsWith('.json')).sort(),
    [keys[0], keys[3], keys[4]].map(key => `${key}.json`).sort());
  assert.equal(await cache.get(keys[1]), null);
  assert.equal(await readFile(path.join(root, 'unrelated.tmp'), 'utf8'), 'keep');
  await createCheckCache(root, { maxEntries: 0 }).put(keys[4], { passed: true }, { runId: 'run-4' });
  assert.deepEqual((await readdir(root)).filter(name => name.endsWith('.json')), []);
});
