import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { boundedPath, projectIdentity } from './workspace.mjs';
import { checkedArgv, isNodeTest, nodeTestScript, testEvidence } from './test-report.mjs';
import { stopProcess, spawnOwned } from './managed-process.mjs';
import { reduceNodeTestArgv } from './affected-tests.mjs';
import { inspectCaptures } from './visual.mjs';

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

// Un check visual nunca se cachea: su valor son las capturas que produce cada ejecución.
const cacheable = result => !result.retries && !result.visual && (!result.error || (!result.error.startsWith('process_guard') &&
  !['cancelled', 'timeout', 'output_limit'].includes(result.error)));

export const checkOutcome = result => result.passed ? 'passed' : result.error === 'timeout' ? 'timeout' : result.error === 'cancelled' ? 'cancelled' : 'failed';

const BOOLEAN_FLAGS = new Set(['--test', '--test-only', '--test-force-exit', '--no-warnings', '--no-deprecation', '--enable-source-maps', '--expose-gc', '--trace-warnings']);

// Reintento de solo los archivos fallidos de node --test; ante cualquier duda devuelve null (check completo).
function failedFilesSpec(spec, result, root) {
  const files = result.tests?.files;
  if (!root || !isNodeTest(spec.argv) || !Array.isArray(files) || !files.length) return null;
  const failed = files.filter(item => !item.success);
  if (!failed.length || failed.length === files.length || failed.some(item => typeof item.file !== 'string')) return null;
  const flags = [];
  for (const arg of spec.argv.slice(1)) {
    if (!arg.startsWith('-')) continue;
    if (arg === '--' || !(BOOLEAN_FLAGS.has(arg) || /^--[\w-]+=/.test(arg) || /^--(experimental|no)-[\w-]+$/.test(arg))) return null;
    flags.push(arg);
  }
  let cwd;
  try { cwd = path.resolve(realpathSync(root), spec.cwd ?? '.'); } catch { return null; }
  const relative = [];
  for (const item of failed) {
    const file = path.relative(cwd, path.resolve(cwd, item.file));
    if (!file || file === '..' || file.startsWith(`..${path.sep}`) || path.isAbsolute(file)) return null;
    relative.push(file);
  }
  return { files: relative, absolute: failed.map(item => item.file),
    spec: { ...spec, argv: [spec.argv[0], ...flags, ...relative], affected: false, minPassedTests: 1 } };
}

function composeRetry(first, retry, reduced, spec) {
  if (!retry.tests?.files || retry.error && retry.error !== 'test_failures') return { ...retry, argv: first.argv };
  const replaced = new Map(retry.tests.files.map(item => [path.resolve(item.file), item]));
  const files = first.tests.files.map(item => replaced.get(path.resolve(item.file)) ?? item);
  const counts = { tests: 0, passed: 0, failed: 0, cancelled: 0, skipped: 0, todo: 0 };
  for (const item of files) for (const key of Object.keys(counts)) counts[key] += item.counts?.[key] ?? 0;
  const min = spec.minPassedTests ?? 1;
  const error = files.some(item => !item.success) || counts.failed || counts.cancelled ? 'test_failures'
    : counts.passed < min || counts.tests === 0 ? 'insufficient_passing_tests' : null;
  const passed = !error && retry.exitCode === 0 && !retry.signal;
  return { ...first, passed, error: error ?? (passed ? null : retry.error), exitCode: retry.exitCode, signal: retry.signal,
    tests: { ...first.tests, counts, files, passed: !error, error }, retriedArgv: retry.executedArgv,
    stdout: retry.stdout, stderr: retry.stderr, durationMs: (first.durationMs ?? 0) + (retry.durationMs ?? 0) };
}

// Topes derivados de lo medido (ADR 0010): p95 de las últimas corridas aprobadas por 1,5, nunca por debajo del configurado.
export const MEASURED_MIN_SAMPLES = 5, MEASURED_TIMEOUT_CEILING_MS = 30 * 60 * 1000;

export const checkTimingKey = spec => createHash('sha256').update(JSON.stringify({ name: spec.name, argv: spec.argv, cwd: spec.cwd ?? '.' })).digest('hex');

export function measuredTimeout(configuredMs, durations = []) {
  const samples = durations.filter(value => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  if (samples.length < MEASURED_MIN_SAMPLES) return { configuredMs, effectiveMs: configuredMs, source: 'configured', samples: samples.length, p95Ms: null };
  const p95Ms = samples[Math.ceil(samples.length * 0.95) - 1];
  const measured = Math.min(Math.ceil(p95Ms * 1.5), MEASURED_TIMEOUT_CEILING_MS);
  return measured > configuredMs ? { configuredMs, effectiveMs: measured, source: 'measured', samples: samples.length, p95Ms }
    : { configuredMs, effectiveMs: configuredMs, source: 'configured', samples: samples.length, p95Ms };
}

// Historial de duraciones del proyecto en el store; sin store o identidad, cada check usa su tope configurado.
// Medir nunca altera un veredicto: un fallo del historial cae al tope configurado y una escritura fallida se ignora.
export function checkTiming(store, root) {
  if (!store?.checkDurations || !root) return null;
  let project;
  try { project = projectIdentity(root).id; } catch { return null; }
  return {
    plan(spec) {
      try { return measuredTimeout(spec.timeoutMs, store.checkDurations(project, checkTimingKey(spec))); }
      catch { return measuredTimeout(spec.timeoutMs); }
    },
    record(spec, result) {
      const outcome = result.outcome ?? checkOutcome(result);
      if (outcome === 'cancelled' || result.cached) return;
      try { store.recordCheckDuration(project, checkTimingKey(spec), { durationMs: result.durationMs, passed: result.passed === true, outcome }); } catch {}
    },
  };
}

// Un check suelto con el tope efectivo; el resultado declara qué tope se usó y por qué.
export async function measuredCheck(spec, run, timing) {
  const timeout = timing?.plan(spec) ?? measuredTimeout(spec.timeoutMs);
  const result = await run(timeout.effectiveMs === spec.timeoutMs ? spec : { ...spec, timeoutMs: timeout.effectiveMs });
  timing?.record(spec, result);
  return { ...result, timeout };
}

const attempt = (result, spec) => ({ outcome: result.outcome ?? checkOutcome(result), durationMs: result.durationMs ?? null, timeoutMs: spec.timeoutMs, error: result.error ?? null });

// Política de verificación: un timeout se repite con el doble de tope; una falla de pruebas o de salida se repite una vez
// (solo los archivos fallidos si es seguro); si vuelve a fallar se contrasta con la base, sin aceptar nunca la entrega.
// El doble del reintento se aplica sobre el tope efectivo (medido o configurado).
export async function verifyCheck(spec, { run, runBase, root, baseUnavailable, timing } = {}) {
  const configured = spec, timeout = timing?.plan(spec) ?? measuredTimeout(spec.timeoutMs);
  if (timeout.effectiveMs !== spec.timeoutMs) spec = { ...spec, timeoutMs: timeout.effectiveMs };
  const execute = run;
  // Solo las corridas completas del check alimentan su historial; el reintento reducido a archivos fallidos no.
  run = async item => { const result = await execute(item); if (item.argv === spec.argv) timing?.record(configured, result); return result; };
  const first = await run(spec);
  first.outcome ??= checkOutcome(first);
  first.timeout = timeout;
  let final, last = spec;
  if (first.outcome === 'timeout') {
    last = { ...spec, timeoutMs: spec.timeoutMs * 2 };
    final = { ...await run(last), timedOut: true };
  } else if (first.outcome === 'failed' && (first.error === null || first.error === undefined || first.error === 'test_failures')) {
    const reduced = failedFilesSpec(spec, first, root);
    const retry = await run(reduced?.spec ?? spec);
    final = reduced ? composeRetry(first, retry, reduced, spec) : { ...retry };
    if (final.passed) final.flaky = reduced ? reduced.files : [spec.name];
  } else return first;
  final.outcome = checkOutcome(final);
  final.timeout = timeout;
  final.retries = [attempt(first, spec)];
  if (final.passed || final.outcome === 'cancelled') return final;
  if (!runBase) {
    if (baseUnavailable) final.baseUnavailable = baseUnavailable;
    return final;
  }
  try {
    const base = await runBase(last);
    const outcome = base.outcome ?? checkOutcome(base);
    final.base = { passed: Boolean(base.passed), outcome };
    final.failsInBase = !base.passed && outcome !== 'cancelled';
  } catch (error) { final.baseUnavailable = `no se pudo comprobar la base: ${error?.message ?? error}`; }
  final.passed = false;
  return final;
}

const measuredNote = timeout => timeout?.source === 'measured'
  ? ` (tope medido: p95 de ${timeout.p95Ms} ms × 1,5 sobre ${timeout.samples} corridas aprobadas; configurado ${timeout.configuredMs} ms)` : '';

export function checkFailureReason(results) {
  return results.filter(result => !result.passed).map(result => {
    const previous = result.retries?.[0];
    let text;
    if (result.timedOut) {
      const cap = `agotó el tope de tiempo de ${previous.timeoutMs} ms${measuredNote(result.timeout)}`;
      text = result.outcome === 'timeout'
        ? `${cap} y se reintentó con el doble (${previous.timeoutMs * 2} ms) sin terminar`
        : `${cap}; al reintentar con el doble (${previous.timeoutMs * 2} ms) ${result.error === 'test_failures' ? 'hay pruebas que fallan' : `falló (${result.error ?? `salida ${result.exitCode}`})`}`;
    } else if (result.outcome === 'timeout') text = `agotó el tope de tiempo${result.timeout ? ` de ${result.timeout.effectiveMs} ms` : ''}${measuredNote(result.timeout)}`;
    else if (result.error === 'test_failures') text = previous ? 'pruebas que fallan también al repetir' : 'pruebas que fallan';
    else text = result.error ? `falló (${result.error})` : `falló con salida ${result.exitCode}${previous ? ' también al repetir' : ''}`;
    if (result.failsInBase) text += '; el fallo ya estaba en la base';
    else if (result.base?.passed) text += '; en la base sin las entregas pasa';
    else if (result.baseUnavailable) text += `; ${result.baseUnavailable}`;
    return `${result.name}: ${text}`;
  }).join(' | ');
}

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
    ...(result.outcome === 'passed' && !enough ? { outcome: 'failed' } : {}),
    tests: { ...result.tests, baselinePassedTests, minNewPassedTests: spec.minNewPassedTests,
      passed: Boolean(result.tests?.passed && enough), error: result.tests?.error || (enough ? null : 'insufficient_new_tests') } };
}

// Check visual: además de salir 0, cada captura declarada debe existir dentro del workspace, sin enlaces, ser un PNG
// válido no vacío e ignorada por Git. El resultado lleva siempre `visual` (capturas validadas o vacío).
export async function check(root, spec, signal, tracker) {
  const result = await runCheck(root, spec, signal, tracker);
  if (spec.kind !== 'visual') return result;
  if (!result.passed) return { ...result, visual: { captures: [] } };
  const { captures, error } = await inspectCaptures(root, spec.screenshots);
  return error ? { ...result, passed: false, outcome: 'failed', error, visual: { captures: [] } } : { ...result, visual: { captures } };
}

async function runCheck(root, spec, signal, tracker) {
  const { absolute: cwd } = await boundedPath(root, spec.cwd);
  const startedAt = Date.now();
  // npm test / npm run X se resuelve a su node --test solo para poder reducirlo; si no se puede, corre tal cual.
  const script = spec.affected ? nodeTestScript(cwd, spec.argv) : null, source = script ?? spec.argv;
  const plan = spec.affected && isNodeTest(source) ? await reduceNodeTestArgv(realpathSync(root), cwd, source, spec.affectedScope ?? []) : null;
  const affected = plan && { reduced: plan.reduced, files: plan.files, total: plan.total, ...(script ? { script: spec.argv.join(' ') } : {}) };
  const argv = checkedArgv(plan?.argv ?? spec.argv);
  const env = { ...process.env, CI: '1' };
  // Un verificador es un runner independiente, aunque Phantom se pruebe dentro de node:test.
  delete env.NODE_TEST_CONTEXT;
  let managed;
  if (tracker) {
    try { managed = await tracker.prepare({ kind: 'check', command: argv[0], args: argv.slice(1), cwd, env, signal }); }
    catch (error) { return { name: spec.name, argv: spec.argv, executedArgv: argv, cwd: spec.cwd, passed: false, outcome: 'failed', error: `process_guard: ${error.message}`, durationMs: Date.now() - startedAt }; }
  }
  return new Promise(resolve => {
    if (signal?.aborted && !managed) return resolve({ name: spec.name, passed: false, outcome: 'cancelled', error: 'cancelled', durationMs: 0 });
    const child = managed?.child ?? spawnOwned('check', argv[0], argv.slice(1), { cwd, stdio: ['ignore', 'pipe', 'pipe'], detached: true, env });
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
      const tests = isNodeTest(source) ? testEvidence(stdout, affected?.reduced ? 1 : spec.minPassedTests ?? 1) : null;
      if (!error && tests && !tests.passed) error = tests.error;
      const passed = exitCode === 0 && !error && !exitSignal;
      resolve({ name: spec.name, argv: spec.argv, executedArgv: argv, cwd: spec.cwd, passed, outcome: checkOutcome({ passed, error }), exitCode, signal: exitSignal, error, tests, ...(affected ? { affected } : {}), stdout: stdout.slice(0, limit), stderr: stderr.slice(0, limit), durationMs: Date.now() - startedAt });
    };
    if (managed) {
      managed.closed.then(result => done(result.code, result.signal, result));
      try { managed.start(); } catch (failure) { error = `process_guard: ${failure.message}`; stopProcess(child); }
    } else child.once('close', done);
    if (signal?.aborted) abort();
  });
}
