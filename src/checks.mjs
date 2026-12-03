import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { boundedPath } from './workspace.mjs';
import { checkedArgv, isNodeTest, testEvidence } from './test-report.mjs';
import { stopProcess } from './managed-process.mjs';
import { reduceNodeTestArgv } from './affected-tests.mjs';

export { stopProcess };

export function dependencyFingerprint(root, cwd = '.') {
  root = realpathSync(root);
  const directory = realpathSync(path.resolve(root, cwd));
  const relative = path.relative(root, directory);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('Check cwd outside workspace');
  }
  const fingerprints = new Map();
  for (const base of new Set([directory, root])) {
    const modules = path.join(base, 'node_modules');
    let fingerprint = null;
    try {
      fingerprint = createHash('sha256').update(readFileSync(path.join(modules, '.package-lock.json'))).digest('hex');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      try { fingerprint = { mtimeMs: statSync(modules).mtimeMs, realpath: realpathSync(modules) }; }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    fingerprints.set(base, fingerprint);
  }
  const local = fingerprints.get(directory), global = fingerprints.get(root);
  return local === null && global === null ? null : { cwd: local, root: global };
}

export function checkCacheKey(snapshot, spec, root = null) {
  // Also accept an already computed fingerprint so runtime reads dependencies once per check.
  const dependencies = typeof root === 'string' ? dependencyFingerprint(root, spec.cwd) : root;
  const entries = Object.fromEntries(Object.entries(snapshot.entries).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  return createHash('sha256').update(JSON.stringify({ entries, name: spec.name, argv: spec.argv,
    cwd: spec.cwd, timeoutMs: spec.timeoutMs, minPassedTests: spec.minPassedTests, nodeVersion: process.version, dependencies,
    ...(spec.affected ? { affected: spec.affectedScope ?? [] } : {}) })).digest('hex');
}

const cacheable = result => !result.error || (!result.error.startsWith('process_guard') &&
  !['cancelled', 'timeout', 'output_limit'].includes(result.error));

export function createCheckCache(directory, { maxEntries = 256, maxOutput = 16384 } = {}) {
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 0 || !Number.isSafeInteger(maxOutput) || maxOutput < 0) {
    throw new Error('Invalid check cache limits');
  }
  const fileFor = key => {
    if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Invalid check cache key');
    return path.join(directory, `${key}.json`);
  };
  return {
    async get(key) {
      try {
        const entry = JSON.parse(await readFile(fileFor(key), 'utf8'));
        return entry?.rawResult && entry.provenance && cacheable(entry.rawResult) ? entry : null;
      } catch (error) {
        if (error.code === 'ENOENT' || error instanceof SyntaxError) return null;
        throw error;
      }
    },
    async put(key, rawResult, provenance) {
      if (!cacheable(rawResult)) return;
      const storedResult = { ...rawResult };
      for (const stream of ['stdout', 'stderr']) {
        if (typeof storedResult[stream] === 'string' && storedResult[stream].length > maxOutput) {
          storedResult[stream] = maxOutput === 0 ? '' : storedResult[stream].slice(-maxOutput);
          storedResult.truncated = true;
        }
      }
      const file = fileFor(key), temporary = `${file}.${randomUUID()}.tmp`;
      await mkdir(directory, { recursive: true, mode: 0o700 });
      try {
        await writeFile(temporary, JSON.stringify({ rawResult: storedResult, provenance }) + '\n', { mode: 0o600, flag: 'wx' });
        await rename(temporary, file);
      } finally { await rm(temporary, { force: true }); }
      const entries = [];
      for (const name of await readdir(directory)) {
        if (!name.endsWith('.json')) continue;
        const file = path.join(directory, name);
        try {
          const metadata = await stat(file);
          if (metadata.isFile()) entries.push({ file, mtimeMs: metadata.mtimeMs });
        } catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
      entries.sort((a, b) => a.mtimeMs - b.mtimeMs || a.file.localeCompare(b.file));
      for (const entry of entries.slice(0, Math.max(0, entries.length - maxEntries))) {
        try { await rm(entry.file); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
    },
  };
}

export function evaluateCheckBaseline(result, spec) {
  if (spec.kind === 'acceptance' && spec.minNewPassedTests >= 1 &&
      ['missing_test_report', 'insufficient_passing_tests'].includes(result.error)) {
    // Base TDD explícita sin alterar el diagnóstico ni los conteos observados.
    const passed = result.tests?.counts?.passed;
    return { ...result, tddBaseline: true,
      baselinePassedTests: Number.isSafeInteger(passed) && passed >= 0 ? passed : 0 };
  }
  return result;
}

// La base usa solo minPassedTests; el crecimiento se exige sobre evidencia final.
export function evaluateCheckGrowth(result, spec, baseline) {
  if (spec.minNewPassedTests === undefined) return result;
  const previous = baseline.find(item => item.name === spec.name && item.cwd === spec.cwd && JSON.stringify(item.argv) === JSON.stringify(spec.argv));
  const baselinePassedTests = previous?.baselinePassedTests ?? previous?.tests?.counts?.passed ?? null;
  const enough = Number.isSafeInteger(baselinePassedTests) && Number.isSafeInteger(result.tests?.counts?.passed) &&
    result.tests.counts.passed - baselinePassedTests >= spec.minNewPassedTests;
  const error = result.error || (enough ? null : 'insufficient_new_tests');
  return { ...result, passed: result.passed && enough, error,
    tests: { ...result.tests, baselinePassedTests, minNewPassedTests: spec.minNewPassedTests,
      passed: Boolean(result.tests?.passed && enough), error: result.tests?.error || (enough ? null : 'insufficient_new_tests') } };
}

export async function check(root, spec, signal, tracker) {
  const { absolute: cwd } = await boundedPath(root, spec.cwd);
  const startedAt = Date.now();
  const plan = spec.affected ? await reduceNodeTestArgv(realpathSync(root), cwd, spec.argv, spec.affectedScope ?? []) : null;
  const affected = plan && { reduced: plan.reduced, files: plan.files, total: plan.total };
  const argv = checkedArgv(plan?.argv ?? spec.argv);
  const env = { ...process.env, CI: '1' };
  // Un verificador es un runner independiente, aunque Phantom se pruebe dentro de node:test.
  delete env.NODE_TEST_CONTEXT;
  let managed;
  if (tracker) {
    try { managed = await tracker.prepare({ kind: 'check', command: argv[0], args: argv.slice(1), cwd, env, signal }); }
    catch (error) { return { name: spec.name, argv: spec.argv, executedArgv: argv, cwd: spec.cwd, passed: false, error: `process_guard: ${error.message}`, durationMs: Date.now() - startedAt }; }
  }
  return new Promise(resolve => {
    if (signal?.aborted && !managed) return resolve({ name: spec.name, passed: false, error: 'cancelled', durationMs: 0 });
    const child = managed?.child ?? spawn(argv[0], argv.slice(1), { cwd, stdio: ['ignore', 'pipe', 'pipe'], detached: true, env });
    let stdout = '', stderr = '', error = null, killTimer;
    const limit = 1024 * 1024;
    const cancel = reason => { error = reason; stopProcess(child); killTimer ??= setTimeout(() => stopProcess(child, 'SIGKILL'), 1000); };
    child.stdout.on('data', chunk => { stdout += chunk; if (Buffer.byteLength(stdout) > limit) cancel('output_limit'); });
    child.stderr.on('data', chunk => { stderr += chunk; if (Buffer.byteLength(stderr) > limit) cancel('output_limit'); });
    const timeout = setTimeout(() => cancel('timeout'), spec.timeoutMs);
    const abort = () => cancel('cancelled');
    signal?.addEventListener('abort', abort, { once: true });
    child.once('error', e => { error = e.message; });
    const done = (exitCode, exitSignal, guarded) => {
      clearTimeout(timeout); clearTimeout(killTimer); signal?.removeEventListener('abort', abort);
      if (guarded?.error) error ??= `process_guard: ${guarded.error}`;
      if (guarded?.receipt?.targetExit) { exitCode = guarded.code === 0 ? guarded.receipt.targetExit.code : guarded.code; exitSignal = guarded.receipt.targetExit.signal ?? guarded.signal; }
      else if (guarded) { exitCode = null; error ??= 'process_guard: comando sin desenlace confirmado'; }
      const tests = isNodeTest(spec.argv) ? testEvidence(stdout, affected?.reduced ? 1 : spec.minPassedTests ?? 1) : null;
      if (!error && tests && !tests.passed) error = tests.error;
      resolve({ name: spec.name, argv: spec.argv, executedArgv: argv, cwd: spec.cwd, passed: exitCode === 0 && !error && !exitSignal, exitCode, signal: exitSignal, error, tests, ...(affected ? { affected } : {}), stdout: stdout.slice(0, limit), stderr: stderr.slice(0, limit), durationMs: Date.now() - startedAt });
    };
    if (managed) {
      managed.closed.then(result => done(result.code, result.signal, result));
      try { managed.start(); } catch (failure) { error = `process_guard: ${failure.message}`; stopProcess(child); }
    } else child.once('close', done);
    if (signal?.aborted) abort();
  });
}
