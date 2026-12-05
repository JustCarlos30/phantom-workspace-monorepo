import { mkdir, mkdtemp, cp, readFile, writeFile, readdir } from 'node:fs/promises';
import { openSync, closeSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../src/store.mjs';
import { execute } from '../src/runtime.mjs';
import { snapshot, changes, hash } from '../src/workspace.mjs';
import { check } from '../src/checks.mjs';

const script = fileURLToPath(import.meta.url);
const project = fileURLToPath(new URL('..', import.meta.url));
const [command, target, variant] = process.argv.slice(2);
const json = async (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
const load = async home => JSON.parse(await readFile(path.join(home, 'evaluation.json'), 'utf8'));

async function prepare() {
  const parent = path.join(project, '.phantom/evaluations'); await mkdir(parent, { recursive: true, mode: 0o700 });
  const home = await mkdtemp(path.join(parent, 'catalog-'));
  const root = path.join(home, 'workspace');
  await cp(path.join(project, 'evaluations/catalog/repo'), root, { recursive: true });
  const git = spawnSync('git', ['init', '--quiet', root], { encoding: 'utf8' });
  if (git.status !== 0) throw new Error(git.stderr);
  const holdout = path.join(home, 'holdout.test.mjs'); await cp(path.join(project, 'evaluations/catalog/holdout.test.mjs'), holdout);
  const scope = ['packages/shared/src/errors.mjs', 'packages/shared/src/cursor.mjs', 'packages/catalog/src/query.mjs', 'packages/api/src/handler.mjs', 'packages/client/src/client.mjs'];
  const protect = ['AGENTS.md', 'REQUIREMENTS.md', 'package.json', 'test/data.mjs', 'test/regression.test.mjs', 'test/acceptance.test.mjs', 'notes/personal.txt'];
  const store = new Store(path.join(home, 'state/phantom.sqlite'));
  try {
    const task = store.create({
      goal: 'Implementar la feature completa de catálogo multimedia descrita en REQUIREMENTS.md: filtros, cursor ligado a snapshot/filtros, API HTTP y cliente paginado con errores explícitos, cancelación y detección de bucles. Inspecciona las firmas y requisitos antes de editar. Preserva /health y notes/personal.txt. Es un encargo multifichero acoplado con alcance definido, ejecutado por un solo agente; no delegues.',
      lane: 'direct', workspace: root, scope,
      checks: [
        { name: 'Regresiones existentes', kind: 'regression', argv: [process.execPath, '--test', '--test-reporter=tap', 'test/regression.test.mjs'], protect, timeoutMs: 20000 },
        { name: 'Aceptación catálogo/API/cliente', kind: 'acceptance', argv: [process.execPath, '--test', '--test-reporter=tap', 'test/acceptance.test.mjs'], protect, timeoutMs: 20000 },
      ],
      budget: { timeoutMs: 480000, maxTurns: 18, maxTools: 50, maxRepairs: 1 },
    });
    const source = {};
    for (const name of await readdir(path.join(project, 'src'))) if (name.endsWith('.mjs')) source[`src/${name}`] = hash(await readFile(path.join(project, 'src', name)));
    for (const name of ['integrations/opencode/guard.mjs', 'integrations/node-test/reporter.mjs', 'scripts/evaluate-catalog.mjs']) source[name] = hash(await readFile(path.join(project, name)));
    const metadata = {
      status: 'prepared', home, root, holdout, taskId: task.id, model: target ?? 'openai/gpt-6-astra', variant: variant ?? null, createdAt: new Date().toISOString(),
      baseline: await snapshot(root), holdoutHash: hash(await readFile(holdout)), harnessHashes: source,
    };
    await json(path.join(home, 'evaluation.json'), metadata);
    await json(path.join(home, 'contract.json'), task.contract);
    console.log(JSON.stringify({ evaluation: home, taskId: task.id, model: metadata.model, variant: metadata.variant, scope, budget: task.contract.budget }, null, 2));
  } finally { store.close(); }
}

async function start(home) {
  const meta = await load(home);
  if (meta.status !== 'prepared') throw new Error(`La evaluación está ${meta.status}; prepara otra para comparar desde la misma base`);
  const fd = openSync(path.join(home, 'supervisor.log'), 'wx', 0o600);
  const child = spawn(process.execPath, [script, 'work', home], { cwd: project, stdio: ['ignore', fd, fd], detached: true });
  closeSync(fd); child.unref();
  meta.status = 'started'; meta.pid = child.pid; meta.startedAt = new Date().toISOString();
  await json(path.join(home, 'evaluation.json'), meta);
  console.log(JSON.stringify({ evaluation: home, taskId: meta.taskId, pid: child.pid, status: 'started' }, null, 2));
}

async function work(home) {
  const meta = await load(home);
  const store = new Store(path.join(home, 'state/phantom.sqlite'));
  const started = Date.now();
  const abort = new AbortController();
  const cancel = () => abort.abort(new Error('Evaluación cancelada por supervisor'));
  process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  let task, fatal;
  try {
    console.log(`Ejecutando ${meta.taskId} con ${meta.model}`);
    try {
      task = await execute(store, meta.taskId, { model: meta.model, variant: meta.variant, artifacts: path.join(home, 'state/artifacts'), signal: abort.signal });
    } catch (error) { fatal = error.message; task = store.task(meta.taskId); }
    const run = task.latestRun ? store.run(task.latestRun) : null;
    const external = spawnSync(process.execPath, ['--test', '--test-reporter=tap', meta.holdout], {
      cwd: meta.root, env: { ...process.env, PHANTOM_EVAL_REPO: meta.root }, encoding: 'utf8', timeout: 30000, maxBuffer: 2 * 1024 * 1024,
    });
    await writeFile(path.join(home, 'holdout.tap'), external.stdout ?? '', { mode: 0o600 });
    await writeFile(path.join(home, 'holdout.stderr'), external.stderr ?? '', { mode: 0o600 });
    const final = await snapshot(meta.root);
    const events = store.events(task.id);
    const actions = events.filter(e => e.type === 'action.intended');
    const checked = run?.evidence.at(-1);
    const spec = task.contract;
    const toolCounts = {};
    for (const event of actions) toolCounts[event.data.tool] = (toolCounts[event.data.tool] ?? 0) + 1;
    const protectedChanges = changes(meta.baseline, final).filter(file => !spec.scope.includes(file));
    const summary = {
      taskId: task.id, runId: run?.id ?? null, model: meta.model, variant: meta.variant ?? null, status: task.status, reason: fatal ?? task.reason,
      elapsedMs: Date.now() - started, turns: run?.turns ?? 0, tools: run?.tools ?? 0, toolCounts,
      changed: changes(meta.baseline, final), protectedChanges, holdoutUnchanged: meta.holdoutHash === hash(await readFile(meta.holdout)),
      checks: checked?.checks ?? [], rounds: run?.evidence.map(e => ({ round: e.round, passed: e.passed, snapshot: e.snapshot })) ?? [],
      independent: { exitCode: external.status, error: external.error?.message ?? null, passed: external.status === 0, tests: Number(external.stdout?.match(/# tests (\d+)/)?.[1] ?? 0), passes: Number(external.stdout?.match(/# pass (\d+)/)?.[1] ?? 0) },
      rejections: events.filter(e => e.type === 'control.rejected').map(e => ({ at: e.at, ...e.data })),
      usage: run?.usage ?? null, finalSnapshot: final.hash, artifacts: run?.result?.artifacts ?? null,
      sourceHashesBefore: meta.harnessHashes,
    };
    await json(path.join(home, 'summary.json'), summary);
    const current = await load(home); current.status = 'finished'; current.finishedAt = new Date().toISOString();
    await json(path.join(home, 'evaluation.json'), current);
    console.log(JSON.stringify(summary, null, 2));
  } finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); store.close(); }
}

async function status(home) {
  const meta = await load(home);
  const store = new Store(path.join(home, 'state/phantom.sqlite'));
  try {
    const task = store.task(meta.taskId), run = task.latestRun ? store.run(task.latestRun) : null;
    const events = store.events(task.id);
    console.log(JSON.stringify({ evaluation: meta.status, taskId: task.id, status: task.status, reason: task.reason, runId: run?.id, turns: run?.turns, tools: run?.tools,
      recent: events.slice(-10).map(e => ({ at: e.at, type: e.type, tool: e.data.tool, file: e.data.args?.filePath ?? e.data.args?.path, reason: e.data.reason, passed: e.data.passed })),
    }, null, 2));
  } finally { store.close(); }
}

async function audit(home) {
  const meta = await load(home);
  if (meta.status !== 'finished') throw new Error('Espera al desenlace de la evaluación antes de auditar');
  const store = new Store(path.join(home, 'state/phantom.sqlite'));
  try {
    const task = store.task(meta.taskId), before = await snapshot(meta.root);
    const results = [];
    for (const spec of task.contract.checks) results.push(await check(meta.root, spec));
    const empty = await check(meta.root, {
      name: 'Negative: all tests filtered', cwd: '.', timeoutMs: 5000,
      argv: [process.execPath, '--test', '--test-name-pattern=does-not-match', 'test/regression.test.mjs'],
    });
    const card = store.create({ ...task.contract, lane: 'coordinated', goal: 'Sonda: comprobar admisión de trabajo coordinado' });
    let admissionError;
    try { store.begin(card.id, before, meta.root); } catch (error) { admissionError = error.message; }
    const cardStatusAfterAdmission = store.task(card.id).status;
    store.cancel(card.id);
    const after = await snapshot(meta.root);
    const audit = {
      at: new Date().toISOString(), originalTask: task.id, artifactUnchanged: before.hash === after.hash,
      checks: results, emptyTestsProbe: empty,
      coordinatedProbe: { cardId: card.id, admissionError, statusAfterAdmission: cardStatusAfterAdmission, finalStatus: 'cancelled' },
    };
    const file = path.join(home, `audit-${Date.now()}.json`); await json(file, audit);
    console.log(JSON.stringify({ file, artifactUnchanged: audit.artifactUnchanged, checks: results.map(r => ({ name: r.name, passed: r.passed, tests: r.tests?.counts })), emptyTestsProbe: { passed: empty.passed, error: empty.error, tests: empty.tests?.counts }, coordinatedProbe: audit.coordinatedProbe }, null, 2));
  } finally { store.close(); }
}

try {
  if (command === 'prepare') await prepare();
  else if (command === 'start' && target) await start(path.resolve(target));
  else if (command === 'work' && target) await work(path.resolve(target));
  else if (command === 'status' && target) await status(path.resolve(target));
  else if (command === 'audit' && target) await audit(path.resolve(target));
  else throw new Error('Uso: evaluate-catalog.mjs prepare [modelo] [esfuerzo] | start RUTA | status RUTA | audit RUTA');
} catch (error) { console.error(error.stack); process.exitCode = 1; }
