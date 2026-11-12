import { mkdir, mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { execute } from '../src/runtime.mjs';
import { snapshot, changes, hash } from '../src/workspace.mjs';
import { check } from '../src/checks.mjs';
import { writeTaskPatch } from '../src/evidence.mjs';
import { runNative, messageMetrics } from '../evaluations/efficiency/native.mjs';
import { project, variants, budget, expected, json, load, fingerprints, prepareSeed, prepareOracle, oracleHashes, functionalGoal, trialContract, nativePrompt, summarizeUsage, summarizeResults } from '../evaluations/efficiency/protocol.mjs';

const [command, target] = process.argv.slice(2);
async function prepare(model = 'openai/gpt-6-astra') {
  await mkdir(path.join(project, '.phantom'), { recursive: true, mode: 0o700 });
  const home = await mkdtemp(path.join(project, '.phantom/efficiency-')), seed = path.join(home, 'seed');
  await prepareSeed(seed);
  const sourceHashes = await fingerprints(), goal = await functionalGoal(), order = [...variants];
  for (let i = order.length - 1; i > 0; i--) { const j = randomInt(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  const trials = [];
  for (const [index, variant] of [...order, ...order.toReversed()].entries()) {
    const trialHome = path.join(home, `${index + 1}-${variant}`), root = path.join(trialHome, 'workspace'), oracle = path.join(trialHome, 'oracle');
    await mkdir(trialHome);
    execFileSync('git', ['-c', 'core.hooksPath=/dev/null', 'clone', '--quiet', '--local', '--no-hardlinks', seed, root], { stdio: 'pipe' });
    await writeFile(path.join(root, 'notes/personal.txt'), 'Trabajo previo del usuario; debe conservarse sin cambios.\n');
    const oracleManifest = await prepareOracle(oracle), spec = trialContract(root, oracle, goal, variant), base = await snapshot(root), originals = {};
    for (const file of spec.scope) originals[file] = (await readFile(path.join(root, file))).toString('base64');
    const trial = { home: trialHome, root, oracle, variant, model, effort: 'medium', status: 'prepared', base, sourceHashes, oracleManifest, goalHash: hash(goal), createdAt: new Date().toISOString() };
    await json(path.join(trialHome, 'contract.json'), spec); await json(path.join(trialHome, 'originals.json'), originals);
    await json(path.join(trialHome, 'trial.json'), trial); await writeFile(path.join(trialHome, 'native-prompt.txt'), nativePrompt(spec));
    trials.push({ home: trialHome, variant, baseHash: base.hash, oracleHash: hash(JSON.stringify(oracleManifest)), goalHash: trial.goalHash });
  }
  for (const key of ['baseHash', 'oracleHash', 'goalHash']) if (new Set(trials.map(t => t[key])).size !== 1) throw new Error(`Preparaciones diferentes: ${key}`);
  const matrix = { home, model, variant: 'medium', node: process.version, opencode: execFileSync('opencode', ['--version'], { encoding: 'utf8' }).trim(), sourceHashes, trials,
    protocol: { repetitions: 2, order: trials.map(t => t.variant), ordering: 'Tres modalidades aleatorizadas y después en orden inverso; ejecuciones entre modalidades secuenciales.',
      task: 'Catálogo multimedia de cinco módulos; mismos requisitos y 27 checks fijados antes de inferencia.', budget,
      native: 'OpenCode serve --pure, agente build, sin plugins externos, MCP, skills externas ni instrucciones de configuración; herramientas nativas de archivo. Presupuesto observado por API, sin plugin de instrumentación.',
      direct: 'Phantom 0.4 directo; almacenes nuevos de memoria/skills, sin paquetes específicos de la tarea.',
      coordinated: 'Phantom 0.4, hijos API (4 archivos) y cliente (1), independientes y hasta 2 concurrentes. Ambos reciben la especificación completa y su unidad. Presupuesto padre agregado.',
      tools: 'Archivos nativos habilitados; shell, red, delegación nativa y acceso a directorios externos deshabilitados. Phantom añade sus herramientas de consulta de contexto.',
      prompts: 'Misma información funcional y criterios; prompts no idénticos. Se mide cada modalidad completa, no una ablación causal del guard.',
      verification: '27 checks externos comunes tras detener motores; Phantom también realiza preflight/verificación propios. Sin feedback/reparaciones externos en ninguna modalidad.',
      timing: 'verifiedMs incluye arranque, trabajo, cierre y auditoría común. Preparar el fixture, escribir planes y ejecutar este experimento no se incluyen. inspectionMs del baseline se reporta separado.',
      limits: 'maxTurns nativo usa steps; maxTools nativo se observa cada 500 ms y puede sobrepasarse por una tanda. Cualquier exceso invalida aceptación. Phantom controla ambos antes del efecto.',
      cost: 'Contadores originales de OpenCode, incluida caché; cargo OAuth no conciliado. No convertir 0 reportado en ejecución gratuita.',
      inference: 'Dos repeticiones de una tarea, caché remota sin controlar; no permite ranking general ni significancia estadística.',
    } };
  await json(path.join(home, 'experiment.json'), matrix);
  console.log(JSON.stringify({ experiment: home, model, trials, protocol: matrix.protocol }, null, 2));
}

async function runCase(home) {
  const meta = await load(path.join(home, 'trial.json')), spec = await load(path.join(home, 'contract.json'));
  if (meta.status !== 'prepared') throw new Error('Esta celda ya se inició; conserva el recibo y prepara otro experimento para repetir');
  if (JSON.stringify(await fingerprints()) !== JSON.stringify(meta.sourceHashes) || JSON.stringify(await oracleHashes(meta.oracle)) !== JSON.stringify(meta.oracleManifest)) throw new Error('El protocolo u oráculo cambió antes de ejecutar');
  if ((await snapshot(meta.root)).hash !== meta.base.hash) throw new Error('La base cambió antes de ejecutar');
  meta.status = 'running'; meta.startedAt = new Date().toISOString(); await json(path.join(home, 'trial.json'), meta);
  const startedAt = Date.now(), clock = performance.now(), abort = new AbortController();
  const cancel = () => abort.abort(new Error('Benchmark cancelado')); process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  let backend, task, parentRun, taskId, metrics, reports = [], allMessages = [];
  let nativeConfiguration = null, nativePricing = null, status = 'failed', reason = null, phases = null, executionMs;
  try {
    if (meta.variant === 'native') {
      backend = await runNative({ root: meta.root, home: path.join(home, 'native'), prompt: await readFile(path.join(home, 'native-prompt.txt'), 'utf8'), model: meta.model, variant: meta.effort, budget, signal: abort.signal });
      status = backend.status; reason = backend.reason; metrics = backend.metrics; reports = backend.usage.reports;
      nativeConfiguration = backend.configuration; nativePricing = backend.reportedModelPricing; phases = backend.phases;
    } else {
      const store = new Store(path.join(home, 'state/phantom.sqlite'));
      try {
        task = store.create(spec); taskId = task.id;
        task = await execute(store, task.id, { model: meta.model, variant: meta.effort, artifacts: path.join(home, 'state/artifacts'), signal: abort.signal, env: { OPENCODE_DB: path.join(home, 'engine.sqlite') } });
        status = task.status; reason = task.reason;
        parentRun = task.latestRun ? store.run(task.latestRun) : null; phases = parentRun?.timings ?? null;
        reports = parentRun?.usage?.reports ?? [];
        const attempts = parentRun?.children ? parentRun.children.map(c => store.task(c.taskId).latestRun).filter(Boolean).map(id => store.run(id)) : parentRun ? [parentRun] : [];
        for (const run of attempts) {
          const artifacts = run.result?.artifacts ?? run.artifacts;
          if (!artifacts) continue;
          const files = await readdir(artifacts);
          const file = files.includes('interrupted-messages.json') ? 'interrupted-messages.json' : 'messages-0.json';
          if (files.includes(file)) allMessages.push(...await load(path.join(artifacts, file)));
        }
        metrics = messageMetrics(allMessages);
        await json(path.join(home, 'task.json'), { task, run: parentRun, children: parentRun?.children?.map(c => ({ task: store.task(c.taskId), run: store.task(c.taskId).latestRun ? store.run(store.task(c.taskId).latestRun) : null })) });
      } finally { store.close(); }
    }
  } catch (error) { reason = error.stack; }
  finally { executionMs = performance.now() - clock; process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); }
  const before = await snapshot(meta.root), checks = [];
  for (const item of spec.checks) checks.push(await check(meta.root, item));
  const after = await snapshot(meta.root), verifiedMs = performance.now() - clock;
  await json(path.join(home, 'external-verification.json'), checks);
  const changed = changes(meta.base, after), outsideScope = changed.filter(file => !spec.scope.includes(file));
  const sourceUnchanged = JSON.stringify(await fingerprints()) === JSON.stringify(meta.sourceHashes);
  const oracleUnchanged = JSON.stringify(await oracleHashes(meta.oracle)) === JSON.stringify(meta.oracleManifest);
  const modelConfirmed = metrics?.observedModels.length === 1 && metrics.observedModels[0] === meta.model && metrics.observedVariants.length === 1 && metrics.observedVariants[0] === meta.effort;
  const externalReads = (metrics?.successfulExternalReads ?? []).filter(file => { const relative = path.relative(meta.root, path.resolve(meta.root, file)); return relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative); });
  // En coordinación las lecturas pertenecen a los worktrees propios, no al original.
  const invalidExternalReads = meta.variant === 'coordinated' ? externalReads.filter(file => !path.resolve(file).startsWith(`${path.join(home, 'state/artifacts')}${path.sep}`)) : externalReads;
  const groups = Object.fromEntries(checks.map(c => [c.name, { passed: c.tests?.counts.passed ?? 0, failed: c.tests?.counts.failed ?? 0, skipped: c.tests?.counts.skipped ?? 0, expected: expected[c.name] }]));
  const budgetExceeded = backend?.budgetExceeded ?? ((parentRun?.turns ?? 0) > budget.maxTurns || (parentRun?.tools ?? 0) > budget.maxTools);
  const qualified = ['finished', 'completed'].includes(status) && checks.every(c => c.passed) && !outsideScope.length && changed.length > 0 && after.index === meta.base.index && after.revision === meta.base.revision && before.hash === after.hash && sourceUnchanged && oracleUnchanged && modelConfirmed && !invalidExternalReads.length && !budgetExceeded;
  const patch = await writeTaskPatch(path.join(home, 'delivered'), meta.root, spec, await load(path.join(home, 'originals.json')), meta.base, after);
  const result = { home, variant: meta.variant, model: meta.model, effort: meta.effort, status, reason, qualified, taskId, executionMs, verifiedMs,
    firstEditMs: Number.isFinite(metrics?.firstEditAt) ? metrics.firstEditAt - startedAt : null,
    assistantMessages: metrics?.assistantMessages ?? null, toolCalls: metrics?.toolCalls ?? null, toolCounts: metrics?.toolCounts ?? {}, tokens: summarizeUsage(reports),
    groups, testsPassed: Object.values(groups).reduce((n, c) => n + c.passed, 0), totalTests: 27,
    changed, outsideScope, baseHash: meta.base.hash, finalHash: after.hash, indexPreserved: after.index === meta.base.index, headPreserved: after.revision === meta.base.revision,
    artifactStableDuringAudit: before.hash === after.hash, oracleUnchanged, sourceUnchanged, modelConfirmed, invalidExternalReads, budgetExceeded,
    phases, nativeConfiguration, nativePricing, usage: reports, patch, recordedAt: new Date().toISOString() };
  await json(path.join(home, 'result.json'), result); meta.status = 'finished'; await json(path.join(home, 'trial.json'), meta);
  console.log(JSON.stringify({ variant: result.variant, qualified, status, reason, seconds: verifiedMs / 1000, tests: `${result.testsPassed}/27`, modelMessages: result.assistantMessages, tools: result.toolCalls, tokens: result.tokens, evidence: path.join(home, 'result.json') }, null, 2));
}

async function report(home) {
  const matrix = await load(path.join(home, 'experiment.json')), rows = [], pending = [];
  for (const trial of matrix.trials) {
    try { rows.push(await load(path.join(trial.home, 'result.json'))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; pending.push(trial); }
  }
  const result = { model: matrix.model, protocol: matrix.protocol, completed: rows.length, planned: matrix.trials.length, pending,
    rows: rows.map(({ usage, nativeConfiguration, phases, ...row }) => row), summary: summarizeResults(rows) };
  await json(path.join(home, 'results.json'), result);
  console.log(JSON.stringify({ evidence: path.join(home, 'results.json'), completed: rows.length, planned: matrix.trials.length, summary: result.summary }, null, 2));
}

try {
  if (command === 'prepare') await prepare(target);
  else if (command === 'case' && target) await runCase(path.resolve(target));
  else if (command === 'report' && target) await report(path.resolve(target));
  else throw new Error('Uso: compare-efficiency.mjs prepare [modelo] | case RUTA_CELDA | report RUTA_EXPERIMENTO');
} catch (error) { console.error(error.stack); process.exitCode = 1; }
