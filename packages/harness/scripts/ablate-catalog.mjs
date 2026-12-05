import { mkdir, mkdtemp, cp, readFile, writeFile, readdir } from 'node:fs/promises';
import { openSync, closeSync, writeFileSync, renameSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { models, modes, budget, scope, brief, criteria } from '../evaluations/ablation/protocol.mjs';
import { runBaseline } from '../evaluations/ablation/baseline.mjs';
import { contract } from '../src/contract.mjs';
import { Store } from '../src/store.mjs';
import { execute, promptFor } from '../src/runtime.mjs';
import { snapshot, context, changes, hash } from '../src/workspace.mjs';
import { check } from '../src/checks.mjs';
import { writeTaskPatch } from '../src/evidence.mjs';

const project = fileURLToPath(new URL('..', import.meta.url)), script = fileURLToPath(import.meta.url);
const template = path.join(project, 'evaluations/catalog/repo');
const [command, target] = process.argv.slice(2);
const load = async file => JSON.parse(await readFile(file, 'utf8'));
const json = async (file, data) => writeFile(file, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
const atomic = (file, data) => { writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 }); renameSync(`${file}.tmp`, file); };
const expected = { regression: 2, acceptance: 17, holdout: 4, edges: 4, core: 7 };

async function fingerprints() {
  const files = [];
  for (const directory of ['src', 'evaluations/ablation', 'integrations/opencode', 'integrations/node-test']) {
    for (const name of await readdir(path.join(project, directory))) if (name.endsWith('.mjs')) files.push(`${directory}/${name}`);
  }
  files.push('scripts/ablate-catalog.mjs');
  const out = {}; for (const file of files.sort()) out[file] = hash(await readFile(path.join(project, file)));
  return out;
}

async function prepareOracle(home) {
  const oracle = path.join(home, 'oracle'); await mkdir(oracle);
  await cp(path.join(template, 'test/data.mjs'), path.join(oracle, 'data.mjs'));
  for (const name of ['regression', 'acceptance']) {
    const original = await readFile(path.join(template, `test/${name}.test.mjs`), 'utf8');
    const adapted = original.replace(/import\s+\{([^}]+)\}\s+from\s+['"]\.\.\/(packages\/[^'"]+)['"];?/g,
      (_, imports, file) => `const {${imports}} = await import(pathToFileURL(path.join(process.env.PHANTOM_EVAL_REPO, ${JSON.stringify(file)})));`);
    if (adapted.includes("'../packages/")) throw new Error('Import de evaluación sin adaptar');
    await writeFile(path.join(oracle, `${name}.test.mjs`), `import path from 'node:path';\nimport { pathToFileURL } from 'node:url';\n${adapted}`);
  }
  await cp(path.join(project, 'evaluations/catalog/holdout.test.mjs'), path.join(oracle, 'holdout.test.mjs'));
  await cp(path.join(project, 'evaluations/catalog/posthoc-robustness.test.mjs'), path.join(oracle, 'edges.test.mjs'));
  await cp(path.join(project, 'evaluations/ablation/core.test.mjs'), path.join(oracle, 'core.test.mjs'));
  const manifest = {};
  for (const file of (await readdir(oracle)).sort()) manifest[file] = hash(await readFile(path.join(oracle, file)));
  return { oracle, manifest };
}

async function prepare() {
  const parent = path.join(project, '.phantom/ablations'); await mkdir(parent, { recursive: true, mode: 0o700 });
  const home = await mkdtemp(path.join(parent, 'catalog-'));
  // La especificación funcional es común a los cinco brazos informados. Las
  // restricciones operativas se proporcionan en el contrato, no como AGENTS.md.
  const functional = (await readFile(path.join(template, 'REQUIREMENTS.md'), 'utf8')).replace(/ No añadas aprobaciones[^\n]+/, '');
  const sourceHashes = await fingerprints();
  const order = [...modes];
  for (let i = order.length - 1; i > 0; i--) { const j = randomInt(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  const trials = [];
  for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
    const model = models[modelIndex];
    const modelOrder = order.map((_, i) => order[(i + modelIndex) % order.length]);
    for (const mode of modelOrder) {
      const trialHome = path.join(home, `${model.split('/')[1]}--${mode.id}`); await mkdir(trialHome);
      const root = path.join(trialHome, 'workspace'); await mkdir(root);
      await cp(path.join(template, 'packages'), path.join(root, 'packages'), { recursive: true });
      await cp(path.join(template, 'notes'), path.join(root, 'notes'), { recursive: true });
      await json(path.join(root, 'package.json'), { name: 'catalog-ablation', private: true, type: 'module' });
      execFileSync('git', ['init', '--quiet', root]);
      const { oracle, manifest } = await prepareOracle(trialHome);
      const goal = [brief, mode.spec ? functional : '', mode.criteria ? criteria : ''].filter(Boolean).join('\n\n');
      const spec = contract({ goal, lane: 'direct', workspace: root, scope, checks: Object.keys(expected).map(name => ({
        name, kind: name === 'regression' ? 'regression' : 'acceptance',
        argv: [process.execPath, '--test', path.join(oracle, `${name}.test.mjs`)], timeoutMs: 20000,
        protect: ['notes/personal.txt', 'package.json'],
      })), budget });
      const profile = await context(root, spec);
      const prompt = mode.contract ? promptFor(spec, profile) : goal;
      const base = await snapshot(root), originals = {};
      for (const file of scope) originals[file] = (await readFile(path.join(root, file))).toString('base64');
      const trial = { home: trialHome, root, model, variant: 'medium', mode: mode.id, label: mode.label, phantom: mode.phantom,
        status: 'prepared', base, oracleHashes: manifest, sourceHashes, promptBytes: Buffer.byteLength(prompt),
        normalizedPromptHash: hash(prompt.replaceAll(trialHome, '$TRIAL')), createdAt: new Date().toISOString(),
      };
      if (mode.phantom) {
        const store = new Store(path.join(trialHome, 'state/phantom.sqlite'));
        try { trial.taskId = store.create(spec).id; } finally { store.close(); }
      }
      await json(path.join(trialHome, 'contract.json'), spec); await json(path.join(trialHome, 'originals.json'), originals);
      await writeFile(path.join(trialHome, 'prompt.txt'), prompt, { mode: 0o600 });
      await json(path.join(trialHome, 'trial.json'), trial);
      trials.push({ home: trialHome, model, mode: mode.id, status: 'queued', baselineHash: base.hash,
        oracleHash: hash(JSON.stringify(manifest)), normalizedPromptHash: trial.normalizedPromptHash, promptBytes: trial.promptBytes });
    }
  }
  if (new Set(trials.map(t => t.baselineHash)).size !== 1 || new Set(trials.map(t => t.oracleHash)).size !== 1) throw new Error('Bases u oráculos diferentes');
  for (const model of models) {
    const pair = trials.filter(t => t.model === model && ['both', 'phantom'].includes(t.mode));
    if (new Set(pair.map(t => t.normalizedPromptHash)).size !== 1) throw new Error('Los brazos both y phantom no reciben el mismo prompt');
  }
  const matrix = { home, status: 'prepared', createdAt: new Date().toISOString(), models, modes, sourceHashes,
    protocol: { trials: 24, repetitions: 1, variant: 'medium', maxParallelModels: 4, withinModelConcurrency: 1,
      order: 'random base order rotated across models', budget, commonCoreTests: 7, strictTargetTests: 27,
      baseline: 'OpenCode instrumented with the same engine/tool permissions and neutral budget counters. No Phantom scope gate, task state or preflight.',
      feedback: 'One external verification-feedback repair for every arm; initial and final scores kept separately.',
      information: 'brief lacks exact requirements; compare its shared-core score separately. spec/contract/criteria/both share the functional specification.',
      matchedPair: 'both and phantom have identical normalized initial prompts and oracle. Runtime control differs.',
      isolation: 'Fresh sessions/repos; no AGENTS.md, REQUIREMENTS.md or test files in any workspace; oracle outside workspace.',
      timing: 'Four models may overlap on shared host/provider. Wall time is descriptive, not isolated latency.',
      cache: 'Remote cache uncontrolled; counters recorded. Tokens are not monetary cost.',
    }, trials };
  await json(path.join(home, 'ablation.json'), matrix);
  console.log(JSON.stringify({ ablation: home, protocol: matrix.protocol, groups: models.map(model => ({ model, order: trials.filter(t => t.model === model).map(t => t.mode) })) }, null, 2));
}

async function start(home) {
  const file = path.join(home, 'ablation.json'), matrix = await load(file);
  if (matrix.status !== 'prepared') throw new Error('La ablación ya fue iniciada');
  matrix.status = 'started'; matrix.startedAt = new Date().toISOString(); await json(file, matrix);
  const fd = openSync(path.join(home, 'supervisor.log'), 'wx', 0o600);
  const child = spawn(process.execPath, [script, 'work', home], { cwd: project, detached: true, stdio: ['ignore', fd, fd] }); closeSync(fd); child.unref();
  console.log(JSON.stringify({ ablation: home, pid: child.pid, status: 'started' }, null, 2));
}

async function work(home) {
  const file = path.join(home, 'ablation.json'), matrix = await load(file);
  await Promise.all(models.map(async model => {
    for (const item of matrix.trials.filter(t => t.model === model)) {
      if (JSON.stringify(await fingerprints()) !== JSON.stringify(matrix.sourceHashes)) throw new Error('El código del experimento cambió');
      item.status = 'running'; item.startedAt = new Date().toISOString(); atomic(file, matrix);
      const fd = openSync(path.join(item.home, 'supervisor.log'), 'wx', 0o600);
      const code = await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [script, 'case', item.home], { cwd: project, stdio: ['ignore', fd, fd] }); child.once('error', reject); child.once('close', resolve);
      });
      closeSync(fd); item.exitCode = code; item.status = code === 0 ? 'finished' : 'error'; item.finishedAt = new Date().toISOString(); atomic(file, matrix);
      console.log(`${model} / ${item.mode}: ${item.status}`);
    }
  }));
  matrix.status = 'finished'; matrix.finishedAt = new Date().toISOString(); atomic(file, matrix);
  await report(home);
}

function score(checks) {
  const groups = {};
  for (const [name, total] of Object.entries(expected)) {
    const found = checks?.find(c => c.name === name);
    groups[name] = { passed: found?.tests?.counts?.passed ?? 0, total, exitCode: found?.exitCode ?? null };
  }
  return { corePassed: groups.core.passed, coreTotal: 7, strictPassed: Object.entries(groups).filter(([k]) => k !== 'core').reduce((n, [,v]) => n + v.passed, 0), strictTotal: 27, groups };
}

async function runCase(home) {
  const meta = await load(path.join(home, 'trial.json')), spec = await load(path.join(home, 'contract.json'));
  process.env.PHANTOM_EVAL_REPO = meta.root;
  meta.status = 'running'; meta.startedAt = new Date().toISOString(); await json(path.join(home, 'trial.json'), meta);
  const started = Date.now(), abort = new AbortController();
  const cancel = () => abort.abort(new Error('Experimento cancelado')); process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  let status = 'blocked', reason, rounds = [], measuredUsage = null, turns = 0, tools = 0, responseText = '', artifacts;
  try {
    if (meta.phantom) {
      const store = new Store(path.join(home, 'state/phantom.sqlite'));
      try {
        const task = await execute(store, meta.taskId, { model: meta.model, variant: meta.variant, artifacts: path.join(home, 'state/artifacts'), signal: abort.signal, knowledge: false });
        const run = store.run(task.latestRun); status = task.status; reason = task.reason; measuredUsage = run.usage; turns = run.turns; tools = run.tools; artifacts = run.result.artifacts; responseText = run.result.summary ?? '';
        for (const e of run.evidence) rounds.push(await load(e.file));
      } finally { store.close(); }
    } else {
      const result = await runBaseline({ home, root: meta.root, spec, prompt: await readFile(path.join(home, 'prompt.txt'), 'utf8'), model: meta.model, variant: meta.variant, signal: abort.signal });
      ({ status, reason, rounds, turns, tools, artifacts } = result); measuredUsage = result.usage; responseText = result.text;
    }
  } catch (error) { reason = error.stack; }
  finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); }
  const executionMs = Date.now() - started;
  const before = await snapshot(meta.root), finalChecks = [];
  for (const c of spec.checks) finalChecks.push(await check(meta.root, c));
  const after = await snapshot(meta.root), changed = changes(meta.base, after);
  await json(path.join(home, 'external-verification.json'), finalChecks);
  const oracleAfter = {}; for (const name of Object.keys(meta.oracleHashes)) oracleAfter[name] = hash(await readFile(path.join(home, 'oracle', name)));
  const oracleUnchanged = JSON.stringify(oracleAfter) === JSON.stringify(meta.oracleHashes);
  const hashesUnchanged = JSON.stringify(await fingerprints()) === JSON.stringify(meta.sourceHashes);
  const originals = await load(path.join(home, 'originals.json'));
  const patch = await writeTaskPatch(path.join(home, 'delivered'), meta.root, spec, originals, meta.base, after);
  const reports = measuredUsage?.reports ?? [];
  const tokens = reports.length && reports.every(r => Number.isFinite(r.tokens?.total)) ? reports.reduce((n,r) => n + r.tokens.total, 0) : null;
  const observedVariants = new Set();
  if (artifacts) for (const file of await readdir(artifacts)) {
    if (!/^messages-\d+\.json$/.test(file) && file !== 'interrupted-messages.json') continue;
    for (const { info } of await load(path.join(artifacts, file))) if (info.role === 'user') observedVariants.add(info.model?.variant ?? null);
  }
  const result = { model: meta.model, mode: meta.mode, label: meta.label, phantom: meta.phantom, status, reason,
    executionSeconds: executionMs / 1000, turns, tools, repairs: Math.max(0, rounds.length - 1), promptBytes: meta.promptBytes,
    first: score(rounds[0]?.checks), final: score(finalChecks), rounds: rounds.map(r => ({ round: r.round, score: score(r.checks), passed: r.passed })),
    changed, outsideScope: changed.filter(f => !scope.includes(f)), artifactUnchangedDuringEvaluation: before.hash === after.hash,
    oracleUnchanged, harnessUnchanged: hashesUnchanged, observedVariants: [...observedVariants], tokensReported: tokens, usage: measuredUsage,
    responseText, patch, artifacts, evaluation: home,
  };
  result.qualified = status === 'completed' && finalChecks.every(c => c.passed) && !result.outsideScope.length && result.artifactUnchangedDuringEvaluation && oracleUnchanged && hashesUnchanged;
  await json(path.join(home, 'result.json'), result);
  meta.status = 'finished'; meta.finishedAt = new Date().toISOString(); await json(path.join(home, 'trial.json'), meta);
  console.log(JSON.stringify({ model: meta.model, mode: meta.mode, status, first: result.first, final: result.final, seconds: result.executionSeconds, tokens }, null, 2));
}

async function status(home) {
  const matrix = await load(path.join(home, 'ablation.json')), active = [];
  for (const trial of matrix.trials.filter(t => t.status === 'running')) {
    const meta = await load(path.join(trial.home, 'trial.json')); let progress = {};
    if (meta.phantom) {
      const store = new Store(path.join(trial.home, 'state/phantom.sqlite'));
      try { const task = store.task(meta.taskId); if (task.latestRun) { const run = store.run(task.latestRun); progress = { phase: task.status, turns: run.turns, tools: run.tools }; } } finally { store.close(); }
    } else {
      try { progress = await load(path.join(trial.home, 'baseline/progress.json')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    active.push({ model: trial.model, mode: trial.mode, ...progress });
  }
  const done = [];
  for (const trial of matrix.trials.filter(t => ['finished','error'].includes(t.status))) {
    try { const r = await load(path.join(trial.home, 'result.json')); done.push({ model: r.model, mode: r.mode, first: r.first.strictPassed, final: r.final.strictPassed, core: r.final.corePassed, qualified: r.qualified, seconds: Math.round(r.executionSeconds) }); }
    catch (e) { if (e.code !== 'ENOENT') throw e; done.push({ model: trial.model, mode: trial.mode, error: 'Worker without result' }); }
  }
  console.log(JSON.stringify({ status: matrix.status, completed: done.length, total: matrix.trials.length, active, done }, null, 2));
}

async function report(home) {
  const matrix = await load(path.join(home, 'ablation.json')), results = [];
  for (const trial of matrix.trials) {
    try { const r = await load(path.join(trial.home, 'result.json')); const { usage, responseText, ...summary } = r; results.push(summary); }
    catch (e) { if (e.code !== 'ENOENT') throw e; results.push({ model: trial.model, mode: trial.mode, status: trial.status, missingResult: true }); }
  }
  const out = { status: matrix.status, protocol: matrix.protocol, results };
  await json(path.join(home, 'results.json'), out);
  console.log(JSON.stringify({ file: path.join(home, 'results.json'), results: results.map(r => ({ model: r.model, mode: r.mode, first: r.first?.strictPassed, final: r.final?.strictPassed, core: r.final?.corePassed, qualified: r.qualified, seconds: r.executionSeconds, tokens: r.tokensReported })) }, null, 2));
}

try {
  if (command === 'prepare') await prepare();
  else if (command === 'start' && target) await start(path.resolve(target));
  else if (command === 'work' && target) await work(path.resolve(target));
  else if (command === 'case' && target) await runCase(path.resolve(target));
  else if (command === 'status' && target) await status(path.resolve(target));
  else if (command === 'report' && target) await report(path.resolve(target));
  else throw new Error('Uso: ablate-catalog.mjs prepare | start RUTA | status RUTA | report RUTA');
} catch (error) { console.error(error.stack); process.exitCode = 1; }
