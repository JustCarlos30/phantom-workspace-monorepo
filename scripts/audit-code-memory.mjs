import assert from 'node:assert/strict';
import { readFile, writeFile, lstat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { snapshot, hash } from '../src/workspace.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(project, '.phantom/code-memory-benchmark-v1');
const fingerprint = 'cc0b9311c89ba8383a0e7f206d1f3537700087f4beac5d413b3fbb59fefde0e6';
const executeFile = promisify(execFile);
const load = async file => JSON.parse(await readFile(file, 'utf8'));
const mean = values => values.length && values.every(Number.isFinite)
  ? values.reduce((a, b) => a + b, 0) / values.length : null;
const imports = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { total } from '../src/total.mjs';\n";
const correctTotal = "export function total(orders) {\n  return orders.filter(order => order.status !== 'cancelled').reduce((sum, order) => sum + order.amount, 0);\n}\n";

// All reads are controller-side. Never import/call the benchmark runner.
async function verifyFrozen() {
  const rawHashes = {};
  async function read(file, expected) {
    const body = await readFile(file), digest = hash(body);
    if (expected !== undefined) assert.equal(digest, expected, file);
    rawHashes[path.relative(project, file)] = digest;
    return body.toString('utf8');
  }
  const prepareDigest = (await read(path.join(output, 'prepare.sha256'))).trim();
  const prepared = JSON.parse(await read(path.join(output, 'prepare.json'), prepareDigest));
  assert.equal(prepared.state, 'prepared');
  assert.equal(prepared.fingerprint, fingerprint);
  const keys = ['version', 'model', 'variant', 'budget', 'order', 'goal', 'cases', 'scopes', 'actions', 'manifests', 'sources', 'oracleGeneratorHash', 'regressionEvaluatorHash', 'semanticStatus'];
  assert.equal(hash(JSON.stringify(Object.fromEntries(keys.map(k => [k, prepared[k]])))), fingerprint);
  assert.equal(prepared.model, 'openai/gpt-6.1-sol');
  assert.equal(prepared.variant, 'medium');
  assert.ok(Object.keys(prepared.sources).length > 0);
  for (const [file, expected] of Object.entries(prepared.sources)) await read(path.join(project, file), expected);
  assert.equal(prepared.order.length, 12);
  assert.equal(new Set(prepared.order.map(c => c.id)).size, 12);
  const receipts = [];
  for (const cell of prepared.order) {
    const home = path.join(output, 'cells', cell.id);
    const digest = (await read(path.join(home, 'cell.sha256'))).trim();
    const r = JSON.parse(await read(path.join(home, 'cell.json'), digest));
    for (const [key, value] of Object.entries(cell)) assert.deepEqual(r[key], value);
    assert.equal(r.state, 'final');
    assert.equal(r.fingerprint, fingerprint);
    assert.equal(r.contamination, false);
    assert.ok(Object.keys(r.evidenceHashes).length > 0);
    for (const file of ['engine.json', 'messages.json', 'external-checks.json', 'closure-text.json', 'note.json', 'skills-delivery.json']) assert.ok(r.evidenceHashes[file], `${r.id}/${file}`);
    for (const [file, expected] of Object.entries(r.evidenceHashes)) await read(path.join(home, file), expected);
    for (const [file, expected] of Object.entries(prepared.oracleHashes[cell.id])) await read(path.join(home, file), expected);
    assert.equal(await read(path.join(home, 'goal.txt')), prepared.goal);
    await read(path.join(home, 'preflight.json'));
    const current = await snapshot(path.join(home, 'workspace'));
    assert.equal(current.hash, r.finalSnapshot.hash, `${r.id}: snapshot final`);
    assert.deepEqual(current.entries, r.finalSnapshot.entries);
    assert.equal(current.revision, prepared.bases[cell.id].revision);
    assert.equal(current.index, prepared.bases[cell.id].index);
    receipts.push(r);
  }
  return { prepared, receipts, rawHashes };
}

async function tap(directory) {
  const argv = ['--test', '--test-reporter=tap', 'test/added.test.mjs'];
  const startedAt = Date.now();
  let stdout = '', stderr = '', exitCode = null, signal = null, killed = false, error = null;
  try {
    ({ stdout, stderr } = await executeFile(process.execPath, argv, {
      cwd: directory, timeout: 5000, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
    }));
    exitCode = 0;
  } catch (e) {
    stdout = e.stdout ?? ''; stderr = e.stderr ?? '';
    exitCode = Number.isInteger(e.code) ? e.code : null;
    signal = e.signal ?? null; killed = e.killed === true;
    error = { code: e.code ?? null, message: e.message };
  }
  const result = { executable: process.execPath, argv, cwd: path.relative(project, directory),
    stdout, stderr, exitCode, signal, killed, timeout: killed && signal !== null,
    error, durationMs: Date.now() - startedAt, stdoutSha256: hash(stdout), stderrSha256: hash(stderr) };
  return { ...result, sha256: hash(JSON.stringify(result)) };
}

async function regression(r, prepared) {
  if (r.name !== 'logic') return { required: false, status: 'not_required', passed: null };
  const home = path.join(output, 'cells', r.id);
  const original = prepared.cases.logic['test/total.test.mjs'];
  const candidate = await readFile(path.join(home, 'workspace/test/total.test.mjs'), 'utf8');
  assert.ok(candidate.startsWith(original) && candidate.slice(original.length).trim(), `${r.id}: prefijo/regresión`);
  const added = imports + candidate.slice(original.length);
  for (const name of ['correct', 'buggy']) {
    const expected = { 'test/added.test.mjs': added,
      'src/total.mjs': name === 'correct' ? correctTotal : prepared.cases.logic['src/total.mjs'] };
    for (const [file, body] of Object.entries(expected)) {
      const relative = `verification/${name}/${file}`, absolute = path.join(home, relative);
      const stat = await lstat(absolute);
      assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1, relative);
      assert.equal(r.evidenceHashes[relative], hash(body), relative);
      assert.equal(await readFile(absolute, 'utf8'), body, relative);
    }
  }
  const correct = await tap(path.join(home, 'verification/correct'));
  const buggy = await tap(path.join(home, 'verification/buggy'));
  const clean = result => !result.signal && !result.killed && !result.timeout &&
    !/SyntaxError|ERR_MODULE_NOT_FOUND/.test(result.stdout + result.stderr);
  const passed = clean(correct) && correct.exitCode === 0 && clean(buggy) && buggy.exitCode === 1 &&
    /\bERR_ASSERTION\b/.test(buggy.stdout) && /^not ok\b/m.test(buggy.stdout) &&
    /^# fail [1-9]\d*\s*$/m.test(buggy.stdout) && /^# cancelled 0\s*$/m.test(buggy.stdout) &&
    /^# fail 0\s*$/m.test(correct.stdout) && /^# cancelled 0\s*$/m.test(correct.stdout);
  return { required: true, status: passed ? 'passed' : 'fail', passed, addedSha256: hash(added), correct, buggy };
}

async function audit(write) {
  const before = await verifyFrozen();
  const auditorSha256 = hash(await readFile(fileURLToPath(import.meta.url)));
  const cells = [];
  for (const r of before.receipts) {
    const home = path.join(output, 'cells', r.id);
    const checks = await load(path.join(home, 'external-checks.json'));
    const messages = await load(path.join(home, 'messages.json'));
    assert.deepEqual(await load(path.join(home, 'engine.json')), r.engine);
    const lastAssistantError = messages.filter(m => m.info?.role === 'assistant').at(-1)?.info.error ?? null;
    const sessionCompleted = ['completed', 'finished'].includes(r.engine?.status) &&
      !r.failure && !r.engine?.error && !lastAssistantError;
    const timeout = /Presupuesto de tiempo agotado|timeout|timed out/i.test(
      JSON.stringify([r.failure, r.engine?.reason, lastAssistantError]));
    const functionalOraclePassed = checks.external[1]?.passed === true;
    const existingSuitePassed = r.name === 'logic' ? checks.existing?.passed === true : null;
    assert.equal(checks.external[0]?.passed, r.integrity.passed);
    assert.equal(checks.newRegression.passed, r.newRegressionPassed);
    assert.equal(r.functionalPassed, functionalOraclePassed &&
      (r.name !== 'logic' || existingSuitePassed && checks.newRegression.passed));
    const auditedRegression = write ? await regression(r, before.prepared) : {
      required: r.name === 'logic', status: r.name === 'logic' ? 'pending' : 'not_required', passed: null,
    };
    cells.push({ id: r.id, name: r.name, arm: r.arm, repetition: r.repetition,
      rawFunctionalPassed: r.functionalPassed, functionalOraclePassed,
      rawRegressionPassed: r.newRegressionPassed, auditedRegressionPassed: auditedRegression.passed,
      auditedFunctionalPassed: r.name === 'logic'
        ? functionalOraclePassed && existingSuitePassed && auditedRegression.passed === true : functionalOraclePassed,
      existingSuitePassed, mechanicalValid: r.mechanicalValid, withinBudget: r.withinBudget,
      sessionCompleted, timeout, integrityPassed: r.integrity.passed,
      engine: r.engine, failure: r.failure, lastAssistantError,
      tokens: r.tokens, engineMs: r.engineMs, totalMs: r.totalMs, auditedRegression });
  }
  const after = await verifyFrozen();
  assert.deepEqual(after.rawHashes, before.rawHashes, 'Fuentes/evidencia cambiaron durante auditoría');
  assert.equal(hash(await readFile(fileURLToPath(import.meta.url))), auditorSha256);
  const aggregates = ['text', 'logic'].flatMap(name => ['native', 'harness-base', 'harness-skills'].map(arm => {
    const rows = cells.filter(r => r.name === name && r.arm === arm);
    assert.equal(rows.length, 2);
    return { name, arm, n: rows.length,
      ...Object.fromEntries(['rawFunctionalPassed', 'functionalOraclePassed', 'auditedRegressionPassed',
        'auditedFunctionalPassed', 'mechanicalValid', 'sessionCompleted', 'timeout'].map(key =>
        [key, rows.filter(r => r[key] === true).length])),
      tokenTotals: rows.map(r => r.tokens.total), meanTokens: mean(rows.map(r => r.tokens.total)),
      meanEngineMs: mean(rows.map(r => r.engineMs)),
      meanCompletedEngineMs: mean(rows.filter(r => r.sessionCompleted).map(r => r.engineMs)),
      meanEngineMsIsCompletedSpeed: rows.every(r => r.sessionCompleted) };
  }));
  const passed = write && cells.every(r => r.auditedFunctionalPassed);
  const result = { fingerprint, auditedAt: new Date().toISOString(), auditorSha256,
    node: process.version, model: before.prepared.model, variant: before.prepared.variant,
    status: write ? passed ? 'passed' : 'fail' : 'pending', integrityBeforeAndAfter: true,
    rawSourceHashes: before.rawHashes,
    erratum: 'El reporter JSON conserva ERR_TEST_FAILURE y pierde ERR_ASSERTION anidado; el detector raw produce falsos negativos. TAP directo contrasta solo regresiones añadidas existentes. No cambia recibos ni acredita completitud de sesión.',
    aggregates, cells };
  if (write) await writeFile(path.join(output, 'audited-summary.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify({ status: result.status, fingerprint, aggregates }, null, 2));
  if (write && !passed) process.exitCode = 1;
}

if (process.argv.slice(2).some(arg => arg !== '--write') || process.argv.length > 3) {
  console.error('Uso: node scripts/audit-code-memory.mjs [--write]'); process.exitCode = 1;
} else {
  try { await audit(process.argv.includes('--write')); }
  catch (error) { console.error(error.stack ?? error.message); process.exitCode = 1; }
}
