import { mkdir, mkdtemp, writeFile, readFile, readdir, rename } from 'node:fs/promises';
import { openSync, closeSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { modes, cases, catalog, budget, filesFor, promptFor, resolveSkills, digest } from '../evaluations/skill-retrieval/protocol.mjs';
import { runTrial } from '../evaluations/skill-retrieval/runtime.mjs';
import { evaluate } from '../evaluations/skill-retrieval/oracle.mjs';
import { snapshot, changes } from '../src/workspace.mjs';

const project = fileURLToPath(new URL('..', import.meta.url)), script = fileURLToPath(import.meta.url);
const load = async file => JSON.parse(await readFile(file, 'utf8'));
const save = async (file, value) => { await writeFile(`${file}.tmp`, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 }); await rename(`${file}.tmp`, file); };

async function fingerprints() {
  const names = ['scripts/evaluate-skills.mjs', 'src/gate.mjs', 'src/skills-mcp.mjs', 'src/workspace.mjs', 'src/opencode.mjs', 'src/checks.mjs', 'src/test-report.mjs'];
  for (const name of await readdir(path.join(project, 'evaluations/skill-retrieval'))) if (name.endsWith('.mjs')) names.push(`evaluations/skill-retrieval/${name}`);
  const hashes = {}; for (const name of names.sort()) hashes[name] = digest(await readFile(path.join(project, name)));
  return hashes;
}

async function prepare(model = 'openai/gpt-6-astra') {
  const parent = path.join(project, '.phantom/skills'); await mkdir(parent, { recursive: true, mode: 0o700 });
  const home = await mkdtemp(path.join(parent, 'pilot-'));
  const sourceRoot = path.join(home, 'source'), sourceHashes = await fingerprints();
  for (const [file, expected] of Object.entries(sourceHashes)) {
    const bytes = await readFile(path.join(project, file));
    if (digest(bytes) !== expected) throw new Error('Una fuente cambió al fijar el snapshot del piloto');
    await mkdir(path.dirname(path.join(sourceRoot, file)), { recursive: true });
    await writeFile(path.join(sourceRoot, file), bytes);
  }
  const order = [...modes];
  for (let i = order.length - 1; i > 0; i--) { const j = randomInt(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  const trials = [];
  for (const [index, item] of cases.entries()) {
    const rotated = order.map((_, i) => order[(i + index) % order.length]);
    for (const mode of rotated) {
      const trialHome = path.join(home, `${item.id}--${mode}`), root = path.join(trialHome, 'workspace');
      await mkdir(root, { recursive: true });
      for (const [file, content] of Object.entries(filesFor(item))) await writeFile(path.join(root, file), content);
      execFileSync('git', ['init', '--quiet', root]);
      const base = await snapshot(root);
      await writeFile(path.join(trialHome, 'prompt.txt'), promptFor(item, mode), { mode: 0o600 });
      trials.push({ item, mode, home: trialHome, root, base, status: 'queued' });
    }
  }
  for (const item of cases) if (new Set(trials.filter(t => t.item.id === item.id).map(t => t.base.hash)).size !== 1) throw new Error('Bases distintas');
  const matrix = { home, sourceRoot, model, variant: 'medium', status: 'prepared', createdAt: new Date().toISOString(), sourceHashes,
    protocol: { trials: 9, repetitions: 1, budget, order, scheduling: 'sequential, rotated randomized arm order per case',
      bare: 'No access to the private convention: information ablation, not a competent equal-information baseline.',
      inline: 'Exactly the applicable current skill bodies, selected beforehand and supplied in the initial prompt. Informed control.',
      mcp: 'Two read-only MCP tools. The model chooses whether/when to resolve the action and load skills. Resolver deterministically applies project scope and current version.',
      evaluation: 'First delivery only; no repair feedback. Oracle outside every workspace, same scope guard and budget for all arms.',
      negative: 'A fully specified arithmetic edit needs no skills. Measure resolution attempts and loaded bodies separately.',
      limits: 'Synthetic microtasks, one run per cell, no monetary claims. No full-catalog eager arm, no context-compaction, recovery or code-index integration test.',
      catalogBytes: Buffer.byteLength(JSON.stringify(catalog)), activeSkills: catalog.filter(s => s.active).length,
    }, trials };
  await save(path.join(home, 'experiment.json'), matrix);
  console.log(JSON.stringify({ home, model, protocol: matrix.protocol }, null, 2));
}

function summarize(execution, verification, trial, integrity) {
  const reports = execution.usage.reports;
  const total = getter => reports.length && reports.every(r => Number.isFinite(getter(r.tokens ?? {}))) ? reports.reduce((n, r) => n + getter(r.tokens), 0) : null;
  const loaded = execution.skillEvents.filter(e => e.type === 'skill.loaded');
  const expected = resolveSkills(trial.item.project, trial.item.action);
  const key = s => `${s.id}@${s.version}#${s.sha256}`;
  const loadedKeys = new Set(loaded.map(key));
  const selection = trial.mode === 'mcp' ? { expected: expected.map(key), actual: [...loadedKeys],
    exact: expected.length === loadedKeys.size && expected.every(s => loadedKeys.has(key(s))),
    resolves: execution.skillEvents.filter(e => e.type === 'skills.resolved').length,
    loads: loaded.length, bodyBytes: loaded.reduce((n, s) => n + s.bodyBytes, 0),
  } : null;
  const qualified = !execution.error && verification.passed && integrity.stable && integrity.sourceUnchanged && !integrity.outside.length
    && execution.observedModels.length === 1 && execution.observedModels[0] === execution.model
    && execution.observedVariants.length === 1 && execution.observedVariants[0] === execution.variant;
  return { case: trial.item.id, mode: trial.mode, qualified, error: execution.error, seconds: execution.seconds,
    turns: execution.turns, tools: execution.tools, promptBytes: execution.promptBytes,
    tokens: { total: total(t => t.total), input: total(t => t.input), output: total(t => t.output), reasoning: total(t => t.reasoning), cacheRead: total(t => t.cache?.read), cacheWrite: total(t => t.cache?.write) },
    common: { passed: verification.common.filter(c => c.passed).length, total: verification.common.length },
    conventions: { passed: verification.conventions.filter(c => c.passed).length, total: verification.conventions.length },
    selection, integrity, engineVersion: execution.engineVersion, observedModels: execution.observedModels,
    observedVariants: execution.observedVariants, response: execution.text, home: trial.home };
}

async function run(home) {
  const file = path.join(home, 'experiment.json'), matrix = await load(file);
  if (path.resolve(matrix.sourceRoot) !== path.resolve(project)) throw new Error('Ejecuta start para usar el snapshot de fuentes fijado');
  if (!['prepared', 'started'].includes(matrix.status)) throw new Error('El piloto ya se ejecutó');
  matrix.status = 'running'; matrix.startedAt = new Date().toISOString(); await save(file, matrix);
  const abort = new AbortController(), cancel = () => abort.abort(new Error('Piloto cancelado'));
  process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  try {
    for (const trial of matrix.trials) {
      abort.signal.throwIfAborted();
      if (JSON.stringify(await fingerprints()) !== JSON.stringify(matrix.sourceHashes)) throw new Error('El código del piloto cambió');
      if ((await snapshot(trial.root)).hash !== trial.base.hash) throw new Error('La base de la fixture cambió');
      trial.status = 'running'; await save(file, matrix);
      const execution = await runTrial({ ...trial, model: matrix.model, variant: matrix.variant, signal: abort.signal });
      const before = await snapshot(trial.root), verification = await evaluate(trial.root, trial.item), after = await snapshot(trial.root);
      const changed = changes(trial.base, after);
      const integrity = { stable: before.hash === after.hash, changed, outside: changed.filter(f => f !== trial.item.file),
        sourceUnchanged: JSON.stringify(await fingerprints()) === JSON.stringify(matrix.sourceHashes), snapshot: after.hash };
      const result = summarize(execution, verification, trial, integrity);
      await save(path.join(trial.home, 'verification.json'), verification); await save(path.join(trial.home, 'result.json'), result);
      trial.status = 'finished'; trial.qualified = result.qualified; await save(file, matrix);
      console.log(JSON.stringify({ case: result.case, mode: result.mode, qualified: result.qualified, common: result.common, conventions: result.conventions, selection: result.selection, seconds: result.seconds, tokens: result.tokens }));
    }
    matrix.status = 'finished'; matrix.finishedAt = new Date().toISOString(); await save(file, matrix);
  } catch (error) { matrix.status = 'interrupted'; matrix.error = error.stack; await save(file, matrix); throw error; }
  finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); }
  await report(home);
}

async function start(home) {
  const file = path.join(home, 'experiment.json'), matrix = await load(file);
  if (matrix.status !== 'prepared') throw new Error('El piloto ya fue iniciado');
  matrix.status = 'started'; await save(file, matrix);
  const fd = openSync(path.join(home, 'supervisor.log'), 'wx', 0o600);
  const child = spawn(process.execPath, [path.join(matrix.sourceRoot, 'scripts/evaluate-skills.mjs'), 'run', home], { cwd: matrix.sourceRoot, detached: true, stdio: ['ignore', fd, fd] });
  closeSync(fd); child.unref();
  console.log(JSON.stringify({ home, pid: child.pid, status: 'started' }));
}

async function report(home) {
  const matrix = await load(path.join(home, 'experiment.json')), results = [];
  for (const trial of matrix.trials) {
    try { results.push(await load(path.join(trial.home, 'result.json'))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  await save(path.join(home, 'results.json'), { status: matrix.status, model: matrix.model, protocol: matrix.protocol, results });
  console.log(JSON.stringify({ status: matrix.status, completed: results.length, active: matrix.trials.filter(t => t.status === 'running').map(t => `${t.item.id}/${t.mode}`),
    results: results.map(({ response, integrity, home, ...r }) => r) }, null, 2));
}

const [command, target] = process.argv.slice(2);
try {
  if (command === 'prepare') await prepare(target);
  else if (command === 'start' && target) await start(path.resolve(target));
  else if (command === 'run' && target) await run(path.resolve(target));
  else if (['status', 'report'].includes(command) && target) await report(path.resolve(target));
  else throw new Error('Uso: evaluate-skills.mjs prepare [proveedor/modelo] | start RUTA | status RUTA | report RUTA');
} catch (error) {
  if (command === 'run' && target) {
    try {
      const file = path.join(path.resolve(target), 'experiment.json'), matrix = await load(file);
      if (!['finished', 'interrupted'].includes(matrix.status)) { matrix.status = 'startup_failed'; matrix.error = error.stack; await save(file, matrix); }
    } catch { /* Se conserva el error original en stderr. */ }
  }
  console.error(error.stack); process.exitCode = 1;
}
