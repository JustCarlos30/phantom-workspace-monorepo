import { mkdir, mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { openSync, closeSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../src/store.mjs';
import { hash } from '../src/workspace.mjs';

const script = fileURLToPath(import.meta.url), project = fileURLToPath(new URL('..', import.meta.url));
const evaluator = path.join(project, 'scripts/evaluate-catalog.mjs');
const [command, target] = process.argv.slice(2);
const models = ['openai/gpt-6.1-sol', 'openai/gpt-6.1-terra', 'openai/gpt-6-luna', 'openai/gpt-6-astra'];
const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const writeJson = async (file, data) => writeFile(file, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });

async function prepare() {
  const parent = path.join(project, '.phantom/comparisons'); await mkdir(parent, { recursive: true, mode: 0o700 });
  const home = await mkdtemp(path.join(parent, 'catalog-'));
  const order = [...models];
  for (let i = order.length - 1; i > 0; i--) { const j = randomInt(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  const trials = [];
  for (const model of order) {
    const prepared = JSON.parse(execFileSync(process.execPath, [evaluator, 'prepare', model, 'medium'], { cwd: project, encoding: 'utf8' }));
    const meta = await readJson(path.join(prepared.evaluation, 'evaluation.json'));
    const contract = await readJson(path.join(meta.home, 'contract.json'));
    trials.push({ model, variant: 'medium', evaluation: meta.home, taskId: meta.taskId, status: 'queued',
      baselineHash: meta.baseline.hash, holdoutHash: meta.holdoutHash, harnessHash: hash(JSON.stringify(meta.harnessHashes)),
      contractHash: hash(JSON.stringify({ ...contract, workspace: '$WORKSPACE' })),
    });
  }
  for (const key of ['baselineHash', 'holdoutHash', 'harnessHash', 'contractHash']) {
    if (new Set(trials.map(t => t[key])).size !== 1) throw new Error(`La comparación no tiene ${key} idéntico`);
  }
  const matrix = { home, status: 'prepared', createdAt: new Date().toISOString(), node: process.version,
    opencode: execFileSync('opencode', ['--version'], { encoding: 'utf8' }).trim(),
    protocol: { repetitions: 1, concurrency: 1, variant: 'medium', order: 'randomized_once_and_recorded',
      budget: { timeoutMs: 480000, maxTurns: 18, maxTools: 50, maxRepairs: 1 },
      generations: 'Sol/Terra 6.1; Luna/Astra 6', cache: 'Fresh sessions and workspaces; remote cache state is not controlled. Record reported usage.',
      qualification: 'Diagnostic comparison on one task, not a general model ranking.' }, trials };
  await writeJson(path.join(home, 'comparison.json'), matrix);
  console.log(JSON.stringify({ comparison: home, protocol: matrix.protocol, trials }, null, 2));
}

async function start(home) {
  const file = path.join(home, 'comparison.json'), matrix = await readJson(file);
  if (matrix.status !== 'prepared') throw new Error(`La comparación está ${matrix.status}`);
  const log = openSync(path.join(home, 'supervisor.log'), 'wx', 0o600);
  matrix.status = 'started'; matrix.startedAt = new Date().toISOString(); await writeJson(file, matrix);
  const child = spawn(process.execPath, [script, 'work', home], { cwd: project, detached: true, stdio: ['ignore', log, log] });
  closeSync(log); child.unref();
  console.log(JSON.stringify({ comparison: home, pid: child.pid, status: 'started' }, null, 2));
}

async function work(home) {
  const file = path.join(home, 'comparison.json'), matrix = await readJson(file);
  for (const trial of matrix.trials) {
    trial.status = 'running'; trial.startedAt = new Date().toISOString(); await writeJson(file, matrix);
    const metaFile = path.join(trial.evaluation, 'evaluation.json'), meta = await readJson(metaFile);
    for (const [name, expected] of Object.entries(meta.harnessHashes)) {
      if (hash(await readFile(path.join(project, name))) !== expected) throw new Error(`El harness cambió antes de ejecutar ${trial.model}: ${name}`);
    }
    meta.status = 'started'; meta.startedAt = trial.startedAt; await writeJson(metaFile, meta);
    const log = openSync(path.join(trial.evaluation, 'supervisor.log'), 'wx', 0o600);
    const exitCode = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [evaluator, 'work', trial.evaluation], { cwd: project, stdio: ['ignore', log, log] });
      child.once('error', reject); child.once('close', resolve);
    });
    closeSync(log); trial.exitCode = exitCode; trial.finishedAt = new Date().toISOString();
    trial.harnessUnchanged = true;
    for (const [name, expected] of Object.entries(meta.harnessHashes)) {
      if (hash(await readFile(path.join(project, name))) !== expected) trial.harnessUnchanged = false;
    }
    trial.status = exitCode === 0 ? 'finished' : 'error'; await writeJson(file, matrix);
    console.log(`${trial.model}: worker ${trial.status}`);
  }
  matrix.status = 'finished'; matrix.finishedAt = new Date().toISOString(); await writeJson(file, matrix);
  await report(home);
}

async function status(home) {
  const matrix = await readJson(path.join(home, 'comparison.json'));
  const trials = [];
  for (const item of matrix.trials) {
    const store = new Store(path.join(item.evaluation, 'state/phantom.sqlite'));
    try {
      const task = store.task(item.taskId), run = task.latestRun ? store.run(task.latestRun) : null;
      const last = store.events(task.id).at(-1);
      trials.push({ model: item.model, worker: item.status, task: task.status, turns: run?.turns ?? 0, tools: run?.tools ?? 0,
        elapsedSeconds: run ? Math.round((Date.parse(run.endedAt ?? new Date().toISOString()) - Date.parse(run.startedAt)) / 1000) : 0,
        lastEvent: last?.type, lastEventAt: last?.at, reason: task.reason });
    } finally { store.close(); }
  }
  console.log(JSON.stringify({ status: matrix.status, trials }, null, 2));
}

async function report(home) {
  const matrix = await readJson(path.join(home, 'comparison.json'));
  const results = [];
  for (const trial of matrix.trials) {
    let summary;
    try { summary = await readJson(path.join(trial.evaluation, 'summary.json')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; results.push({ model: trial.model, status: trial.status, summaryMissing: true }); continue; }
    const reports = summary.usage?.reports ?? [];
    const reported = key => reports.length && reports.every(r => Number.isFinite(r.tokens?.[key])) ? reports.reduce((n, r) => n + r.tokens[key], 0) : null;
    const checksPassed = summary.checks.reduce((n, c) => n + (c.tests?.counts.passed ?? 0), 0);
    const checksFailed = summary.checks.reduce((n, c) => n + (c.tests?.counts.failed ?? 0), 0);
    const meta = await readJson(path.join(trial.evaluation, 'evaluation.json'));
    const hashMatches = trial.harnessUnchanged === true && trial.harnessHash === hash(JSON.stringify(summary.sourceHashesBefore));
    const observedVariants = new Set();
    if (summary.artifacts) {
      for (const name of await readdir(summary.artifacts)) {
        if (!/^messages-\d+\.json$/.test(name) && name !== 'interrupted-messages.json') continue;
        const messages = await readJson(path.join(summary.artifacts, name));
        for (const { info } of messages) if (info.role === 'user') observedVariants.add(info.model?.variant ?? null);
      }
    }
    const effortConfirmed = observedVariants.size === 1 && observedVariants.has(trial.variant);
    const row = { model: trial.model, variant: trial.variant, status: summary.status,
      observedVariants: [...observedVariants], effortConfirmed,
      acceptedByOriginalChecks: summary.status === 'completed' && summary.independent.passed && !summary.protectedChanges.length && summary.holdoutUnchanged && hashMatches && effortConfirmed,
      elapsedSeconds: Number((summary.elapsedMs / 1000).toFixed(2)), turns: summary.turns, tools: summary.tools, toolCounts: summary.toolCounts,
      repairs: Math.max(0, summary.rounds.length - 1), declaredPassed: checksPassed, declaredFailed: checksFailed,
      independentPassed: summary.independent.passes, independentTotal: summary.independent.tests,
      changedModules: summary.changed.length, protectedChanges: summary.protectedChanges, rejections: summary.rejections,
      reportedTokens: { total: reported('total'), input: reported('input'), output: reported('output'), reasoning: reported('reasoning'),
        cacheRead: reports.length && reports.every(r => Number.isFinite(r.tokens?.cache?.read)) ? reports.reduce((n, r) => n + r.tokens.cache.read, 0) : null },
      reportedModels: [...new Set(reports.map(r => `${r.provider}/${r.model}`))],
      monetaryCharge: 'Not determined; OAuth usage is not a reconciled invoice.',
      baselineHash: meta.baseline.hash, harnessHashMatches: hashMatches, reason: summary.reason, evaluation: trial.evaluation, taskId: trial.taskId,
    };
    results.push(row);
  }
  const comparison = { protocol: matrix.protocol, verdictScope: 'original_23_checks; subsequent review is in posthoc.json', status: matrix.status, results };
  await writeJson(path.join(home, 'results.json'), comparison);
  console.log(JSON.stringify(comparison, null, 2));
}

try {
  if (command === 'prepare') await prepare();
  else if (command === 'start' && target) await start(path.resolve(target));
  else if (command === 'work' && target) await work(path.resolve(target));
  else if (command === 'status' && target) await status(path.resolve(target));
  else if (command === 'report' && target) await report(path.resolve(target));
  else throw new Error('Uso: compare-catalog.mjs prepare | start RUTA | status RUTA | report RUTA');
} catch (error) { console.error(error.stack); process.exitCode = 1; }
