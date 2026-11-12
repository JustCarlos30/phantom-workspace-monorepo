import { mkdir, mkdtemp, readFile, writeFile, readdir, rename } from 'node:fs/promises';
import { openSync, closeSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { catalog, cases, modes, repetitions, budget, filesFor, nativeFiles, promptFor, corpusManifest, corpusHash, digest, retrievalFor } from '../evaluations/skill-channels/protocol.mjs';
import { analyze } from '../evaluations/skill-channels/analysis.mjs';
import { runTrial } from '../evaluations/skill-retrieval/runtime.mjs';
import { evaluate } from '../evaluations/skill-retrieval/oracle.mjs';
import { snapshot, changes } from '../src/workspace.mjs';

const project = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const mcpServer = fileURLToPath(new URL('../evaluations/skill-channels/server.mjs', import.meta.url));
const load = async file => JSON.parse(await readFile(file, 'utf8'));
const save = async (file, value) => { await writeFile(`${file}.tmp`, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 }); await rename(`${file}.tmp`, file); };

async function fingerprints() {
  const names = ['scripts/compare-skill-channels.mjs', 'src/gate.mjs', 'src/skills-mcp.mjs', 'src/workspace.mjs', 'src/opencode.mjs', 'src/checks.mjs', 'src/test-report.mjs'];
  for (const directory of ['evaluations/skill-retrieval', 'evaluations/skill-channels']) {
    for (const name of await readdir(path.join(project, directory))) if (name.endsWith('.mjs')) names.push(`${directory}/${name}`);
  }
  const hashes = {}; for (const name of names.sort()) hashes[name] = digest(await readFile(path.join(project, name)));
  return hashes;
}

async function prepare(model = 'openai/gpt-6-astra') {
  const parent = path.join(project, '.phantom/skills'); await mkdir(parent, { recursive: true, mode: 0o700 });
  const home = await mkdtemp(path.join(parent, 'channels-')), sourceRoot = path.join(home, 'source');
  const sourceHashes = await fingerprints();
  for (const [file, expected] of Object.entries(sourceHashes)) {
    const bytes = await readFile(path.join(project, file));
    if (digest(bytes) !== expected) throw new Error('Las fuentes cambiaron durante la preparación');
    await mkdir(path.dirname(path.join(sourceRoot, file)), { recursive: true }); await writeFile(path.join(sourceRoot, file), bytes);
  }
  const initialOrder = randomInt(2) ? [...modes].reverse() : [...modes], caseOffset = randomInt(cases.length), trials = [];
  for (let repetition = 1; repetition <= repetitions; repetition++) {
    for (let index = 0; index < cases.length; index++) {
      const item = cases[(index + caseOffset + repetition - 1) % cases.length];
      const order = (index + repetition) % 2 ? initialOrder : [...initialOrder].reverse();
      for (const mode of order) {
        const trialHome = path.join(home, `r${repetition}--${item.id}--${mode}`), root = path.join(trialHome, 'workspace');
        await mkdir(root, { recursive: true });
        const payload = filesFor(item), files = { ...payload, ...(mode === 'native' ? nativeFiles() : {}) };
        for (const [file, content] of Object.entries(files)) { await mkdir(path.dirname(path.join(root, file)), { recursive: true }); await writeFile(path.join(root, file), content); }
        execFileSync('git', ['init', '--quiet', root]);
        const base = await snapshot(root);
        const payloadHash = digest(JSON.stringify(Object.fromEntries(Object.keys(payload).sort().map(f => [f, base.entries[f]]))));
        const skillFileHashes = Object.fromEntries(Object.keys(mode === 'native' ? nativeFiles() : {}).map(f => [f, base.entries[f].hash]));
        await writeFile(path.join(trialHome, 'prompt.txt'), promptFor(item, mode), { mode: 0o600 });
        trials.push({ repetition, item, mode, home: trialHome, root, status: 'queued', base, payloadHash, corpusHash: corpusHash(), skillFileHashes });
      }
    }
  }
  for (const item of cases) if (new Set(trials.filter(t => t.item.id === item.id).map(t => t.payloadHash)).size !== 1) throw new Error('Encargos o bases funcionales diferentes');
  await save(path.join(home, 'catalog.json'), catalog);
  const matrix = { home, sourceRoot, sourceHashes, model, variant: 'medium', status: 'prepared', createdAt: new Date().toISOString(),
    corpusHash: corpusHash(), corpus: corpusManifest(), protocol: {
      trials: trials.length, repetitions, cases: cases.map(c => c.id), modes, budget,
      native: 'Ten real OpenCode project skills: names/descriptions advertised automatically, bodies loaded lazily through skill or file tools. Only the ten fixture names are permitted.',
      mcp: 'Same ten bodies and metadata behind resolve/load. resolve can list all ten or filter by action/project; load can read any exact catalog entry, including another project, just as files can.',
      equality: 'Identical functional workspace payload, goals, skill bodies, model, effort, scope guard and acceptance. Storage paths and discovery interfaces differ. Native catalog is automatic, not copied into the task prompt.',
      ordering: { initialOrder, caseOffset, scheme: 'sequential, alternating paired arm order and rotated case order across repetitions' },
      acceptance: 'First delivery, no repair feedback; external oracle; outcome and retrieval behavior scored separately.',
      measurement: 'All reported token categories, wall time, turns/tools, first-message counters, actual delivered skill bodies, irrelevant/duplicate loads, retrieval before edit.',
      corpusBytes: Buffer.byteLength(JSON.stringify(catalog)), bodyBytes: catalog.reduce((n, s) => n + Buffer.byteLength(s.body), 0),
      limits: 'Three repetitions per cell. Synthetic short corpus. This compares native discovery versus a deterministic resolver, not pure transport latency. Remote caching uncontrolled. Prompt text bytes exclude auto catalog and tool schemas.',
    }, trials };
  await save(path.join(home, 'experiment.json'), matrix);
  console.log(JSON.stringify({ home, model, corpus: matrix.corpus.map(s => s.name), protocol: matrix.protocol }, null, 2));
}

function resultFor(trial, execution, verification, integrity, events) {
  const reports = execution.usage.reports;
  const total = getter => reports.length && reports.every(r => Number.isFinite(getter(r.tokens ?? {}))) ? reports.reduce((n, r) => n + getter(r.tokens), 0) : null;
  return { case: trial.item.id, repetition: trial.repetition, mode: trial.mode,
    qualified: !execution.error && verification.passed && integrity.stable && integrity.sourceUnchanged && integrity.libraryUnchanged && !integrity.outside.length
      && execution.observedModels.length === 1 && execution.observedModels[0] === execution.model
      && execution.observedVariants.length === 1 && execution.observedVariants[0] === execution.variant,
    error: execution.error, seconds: execution.seconds, turns: execution.turns, tools: execution.tools,
    tokens: { total: total(t => t.total), input: total(t => t.input), output: total(t => t.output), reasoning: total(t => t.reasoning), cacheRead: total(t => t.cache?.read), cacheWrite: total(t => t.cache?.write) },
    firstMessageTokens: reports[0]?.tokens ?? null, taskPromptBytes: execution.promptBytes,
    common: { passed: verification.common.filter(c => c.passed).length, total: verification.common.length },
    conventions: { passed: verification.conventions.filter(c => c.passed).length, total: verification.conventions.length },
    retrieval: retrievalFor(trial.item, trial.mode, execution, events), integrity,
    model: execution.model, variant: execution.variant, engineVersion: execution.engineVersion,
    observedModels: execution.observedModels, observedVariants: execution.observedVariants, response: execution.text, home: trial.home };
}

async function run(home) {
  const file = path.join(home, 'experiment.json'), matrix = await load(file);
  if (path.resolve(matrix.sourceRoot) !== project) throw new Error('Usa start para ejecutar el snapshot fijado');
  if (!['prepared', 'started'].includes(matrix.status)) throw new Error('La comparación ya fue ejecutada');
  matrix.status = 'running'; matrix.startedAt = new Date().toISOString(); await save(file, matrix);
  const abort = new AbortController(), cancel = () => abort.abort(new Error('Comparación cancelada'));
  process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  try {
    for (const trial of matrix.trials) {
      abort.signal.throwIfAborted();
      if (JSON.stringify(await fingerprints()) !== JSON.stringify(matrix.sourceHashes)) throw new Error('El snapshot de fuentes cambió');
      if ((await snapshot(trial.root)).hash !== trial.base.hash) throw new Error('La fixture cambió antes del intento');
      trial.status = 'running'; await save(file, matrix);
      const execution = await runTrial({ ...trial, model: matrix.model, variant: matrix.variant, signal: abort.signal,
        prompt: promptFor(trial.item, trial.mode), budget, skillNames: trial.mode === 'native' ? catalog.map(s => s.name) : [], mcpServer });
      const before = await snapshot(trial.root), verification = await evaluate(trial.root, trial.item), after = await snapshot(trial.root);
      const events = (await readFile(path.join(trial.home, 'tool-events.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
      const changed = changes(trial.base, after);
      const integrity = { stable: before.hash === after.hash, changed, outside: changed.filter(f => f !== trial.item.file),
        sourceUnchanged: JSON.stringify(await fingerprints()) === JSON.stringify(matrix.sourceHashes),
        libraryUnchanged: Object.entries(trial.skillFileHashes).every(([file, hash]) => after.entries[file]?.hash === hash), snapshot: after.hash,
        payloadHash: trial.payloadHash, corpusHash: trial.corpusHash };
      const result = resultFor(trial, execution, verification, integrity, events);
      await save(path.join(trial.home, 'verification.json'), verification); await save(path.join(trial.home, 'result.json'), result);
      trial.status = 'finished'; trial.qualified = result.qualified; await save(file, matrix);
      console.log(JSON.stringify({ case: result.case, repetition: result.repetition, mode: result.mode, qualified: result.qualified, error: result.error,
        tokens: result.tokens.total, seconds: result.seconds, loads: result.retrieval.actual, irrelevant: result.retrieval.irrelevant }));
    }
    matrix.status = 'finished'; matrix.finishedAt = new Date().toISOString(); await save(file, matrix);
  } catch (error) { matrix.status = 'interrupted'; matrix.error = error.stack; await save(file, matrix); throw error; }
  finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); }
  await report(home);
}

async function start(home) {
  const file = path.join(home, 'experiment.json'), matrix = await load(file);
  if (matrix.status !== 'prepared') throw new Error('La comparación ya fue iniciada');
  matrix.status = 'started'; await save(file, matrix);
  const fd = openSync(path.join(home, 'supervisor.log'), 'wx', 0o600);
  const child = spawn(process.execPath, [path.join(matrix.sourceRoot, 'scripts/compare-skill-channels.mjs'), 'run', home], { cwd: matrix.sourceRoot, detached: true, stdio: ['ignore', fd, fd] });
  closeSync(fd); child.unref(); console.log(JSON.stringify({ home, pid: child.pid, status: 'started' }));
}

async function report(home, audit = false) {
  const matrix = await load(path.join(home, 'experiment.json')), results = [];
  for (const trial of matrix.trials) {
    try { results.push(await load(path.join(trial.home, 'result.json'))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  await save(path.join(home, 'results.json'), { status: matrix.status, model: matrix.model, protocol: matrix.protocol, results });
  if (audit) {
    if (matrix.status !== 'finished' || results.length !== matrix.protocol.trials) throw new Error('La comparación no ha terminado');
    const fixed = await import(pathToFileURL(path.join(matrix.sourceRoot, 'evaluations/skill-channels/analysis.mjs')));
    const frozenProtocol = await import(pathToFileURL(path.join(matrix.sourceRoot, 'evaluations/skill-channels/protocol.mjs')));
    const fixedWorkspace = await import(pathToFileURL(path.join(matrix.sourceRoot, 'src/workspace.mjs')));
    const sourceIntegrity = [];
    for (const [file, expected] of Object.entries(matrix.sourceHashes)) sourceIntegrity.push({ file, unchanged: digest(await readFile(path.join(matrix.sourceRoot, file))) === expected });
    const artifacts = [];
    for (const trial of matrix.trials) {
      const result = results.find(r => r.home === trial.home), current = await fixedWorkspace.snapshot(trial.root);
      artifacts.push({ trial: path.basename(trial.home), unchanged: current.hash === result.integrity.snapshot,
        promptMatches: await readFile(path.join(trial.home, 'prompt.txt'), 'utf8') === frozenProtocol.promptFor(trial.item, trial.mode) });
    }
    const analysis = { ...fixed.analyze(results), integrity: { sourceIntegrity, artifacts,
      sameCorpus: matrix.trials.every(t => t.corpusHash === frozenProtocol.corpusHash()),
      samePayloadWithinCase: cases.every(item => new Set(matrix.trials.filter(t => t.item.id === item.id).map(t => t.payloadHash)).size === 1) } };
    await save(path.join(home, 'analysis.json'), analysis); console.log(JSON.stringify(analysis, null, 2)); return;
  }
  console.log(JSON.stringify({ status: matrix.status, completed: results.length, total: matrix.protocol.trials,
    active: matrix.trials.filter(t => t.status === 'running').map(t => `r${t.repetition}/${t.item.id}/${t.mode}`),
    results: results.map(r => ({ case: r.case, r: r.repetition, mode: r.mode, accepted: r.qualified, tokens: r.tokens.total,
      seconds: r.seconds, loads: r.retrieval.actual, irrelevant: r.retrieval.irrelevant, error: r.error })) }, null, 2));
}

const [command, target] = process.argv.slice(2);
try {
  if (command === 'prepare') await prepare(target);
  else if (command === 'start' && target) await start(path.resolve(target));
  else if (command === 'run' && target) await run(path.resolve(target));
  else if (['status', 'report', 'analyze'].includes(command) && target) await report(path.resolve(target), command === 'analyze');
  else throw new Error('Uso: compare-skill-channels.mjs prepare [modelo] | start RUTA | status RUTA | analyze RUTA');
} catch (error) {
  if (command === 'run' && target) try {
    const file = path.join(path.resolve(target), 'experiment.json'), matrix = await load(file);
    if (!['finished', 'interrupted'].includes(matrix.status)) { matrix.status = 'startup_failed'; matrix.error = error.stack; await save(file, matrix); }
  } catch { /* El error original se conserva en stderr. */ }
  console.error(error.stack); process.exitCode = 1;
}
