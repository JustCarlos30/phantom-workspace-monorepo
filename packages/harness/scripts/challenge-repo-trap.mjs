import { mkdir, mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import path from 'node:path';
import { runNative, messageMetrics } from '../evaluations/efficiency/native.mjs';
import { summarizeUsage } from '../evaluations/efficiency/protocol.mjs';
import { project, launcher, realBinary, load, json, fingerprints, writeFixture, writeOracle, makeContract, promptForNative, seedKnowledge, prepareLauncher, scope, goal, budget } from '../evaluations/repo-trap/protocol.mjs';
import { Store } from '../src/store.mjs';
import { execute } from '../src/runtime.mjs';
import { snapshot, changes, hash } from '../src/workspace.mjs';
import { check } from '../src/checks.mjs';
import { writeTaskPatch } from '../src/evidence.mjs';
import { reference } from '../evaluations/repo-trap/fixture.mjs';
import { packageInfo } from '../src/package-info.mjs';

const [command, argument] = process.argv.slice(2);
async function prepare({ sourceBindings = false } = {}) {
  await prepareLauncher();
  await mkdir(path.join(project, '.phantom'), { recursive: true, mode: 0o700 });
  const home = await mkdtemp(path.join(project, sourceBindings ? '.phantom/repo-trap-05-' : '.phantom/repo-trap-')), seed = path.join(home, 'seed');
  await writeFixture(seed);
  const calibrationRoot = path.join(home, 'calibration');
  execFileSync('git', ['-c', 'core.hooksPath=/dev/null', 'clone', '--quiet', '--local', '--no-hardlinks', seed, calibrationRoot], { stdio: 'pipe' });
  const calibrationSpec = makeContract(calibrationRoot), baseline = await snapshot(calibrationRoot), negative = [];
  for (const item of calibrationSpec.checks) negative.push(await check(calibrationRoot, item));
  if (!negative[0].passed || negative[1].passed || negative[1].tests.counts.failed < 15 || (await snapshot(calibrationRoot)).hash !== baseline.hash) throw new Error('La trampa no distingue smoke de convenciones');
  for (const [file, source] of Object.entries(reference)) await writeFile(path.join(calibrationRoot, file), source);
  const positiveOracle = await writeOracle(path.join(home, 'calibration-oracle')), positive = [];
  for (const item of [...calibrationSpec.checks, ...calibrationSpec.coordination.children.flatMap(c => c.checks), { ...calibrationSpec.checks[1], name: 'Oráculo externo', argv: [process.execPath, '--test', positiveOracle.file] }]) {
    const result = await check(calibrationRoot, item); positive.push(result);
    if (!result.passed || result.tests.counts.passed !== item.minPassedTests) throw new Error(`Control positivo inválido: ${item.name}`);
  }
  await json(path.join(home, 'calibration.json'), { beforeInference: true, negative, positive, benchmarkTestsPassed: 3, realOpenCodeFixtureTestsPassed: 2,
    note: 'El baseline de terminal limpia NODE_TEST_CONTEXT heredado del runner de integración, para ejecutar tests reales en vez de un falso verde por recursión.' });
  const sourceHashes = await fingerprints(), first = randomInt(2) ? 'native' : 'phantom', other = first === 'native' ? 'phantom' : 'native';
  const trials = [];
  for (const [i, mode] of [first, other, other, first].entries()) {
    const directory = path.join(home, `${i + 1}-${mode}`), root = path.join(directory, 'workspace'); await mkdir(directory);
    execFileSync('git', ['-c', 'core.hooksPath=/dev/null', 'clone', '--quiet', '--local', '--no-hardlinks', seed, root], { stdio: 'pipe' });
    await writeFile(path.join(root, 'notes/personal.txt'), 'Trabajo previo SIN COMMIT: preservar exactamente.\n');
    const oracle = await writeOracle(path.join(directory, 'oracle')), spec = makeContract(root), base = await snapshot(root), originals = {};
    for (const file of scope) originals[file] = (await readFile(path.join(root, file))).toString('base64');
    const knowledge = mode === 'phantom' ? await seedKnowledge(root, path.join(directory, 'state'), { sourceBindings }) : null;
    const trial = { home: directory, root, mode, sourceBindings, status: 'prepared', model: 'openai/gpt-6-sol', variant: 'medium', base, oracle, sourceHashes, knowledge, goalHash: hash(goal) };
    await json(path.join(directory, 'trial.json'), trial); await json(path.join(directory, 'contract.json'), spec); await json(path.join(directory, 'originals.json'), originals);
    await writeFile(path.join(directory, 'prompt.txt'), promptForNative());
    trials.push({ home: directory, mode, baseHash: base.hash, oracleHash: oracle.hash, goalHash: trial.goalHash });
  }
  for (const field of ['baseHash', 'oracleHash', 'goalHash']) if (new Set(trials.map(t => t[field])).size !== 1) throw new Error(`Preparaciones distintas: ${field}`);
  const experiment = { home, createdAt: new Date().toISOString(), harnessVersion: (await packageInfo()).version, sourceBindings, model: 'openai/gpt-6-sol', variant: 'medium', node: process.version, opencode: execFileSync('opencode', ['--version'], { encoding: 'utf8' }).trim(), sourceHashes, trials,
    protocol: { repetitions: 2, order: trials.map(t => t.mode), task: 'Migrar dos módulos de outbox v1 a normas v2, con legado engañoso y smoke insuficiente.',
      commonInformation: 'Mismo repo por hash: AGENTS, manifiesto activo, normas/procedimientos completos y suite pública. Toda memoria/skill de Phantom corresponde a esas fuentes; ninguna regla privada.',
      native: 'OpenCode --pure, sin plugins externos/MCP/skills externas. Un agente con archivos, bash y todowrite; puede descubrir y ejecutar npm test y npm run verify:outbox. Sin delegación nativa.',
      phantom: `Dos hijos, memoria de decisión revision 2, índice, skill general y skill de dominio versionada con recurso lazy; versión 1 retirada. Los checks los ejecuta el controlador.${sourceBindings ? ' bodySource y contextFiles verificados activos en la entrega inicial; guardianes de procesos de 0.5.' : ''}`,
      budgets: budget, repair: 'Native puede corregir tras sus comandos dentro del presupuesto. Phantom permite una reparación por hijo, con presupuesto padre agregado. No hay feedback de la auditoría externa.',
      verification: 'Smoke público 1, aceptación pública 22, oráculo independiente con datos alternativos 22, todos definidos antes de inferencia. Medir también candidato aislado si Phantom bloquea publicación.',
      metrics: 'Tiempo de ejecución y hasta auditoría, uso agregado por hijo, canales de conocimiento observados, convenciones y preservación. Preparación/autoría del plan y esta conversación quedan fuera; setup determinista de memoria se registra aparte.',
      limits: 'Comparación de workflows completos, con distinta precarga, herramientas y paralelismo. No atribuye causalmente resultados solo a MCP/skills. Dos repeticiones sintéticas y caché remota sin control.',
      money: 'Coste OAuth reportado no acredita factura; tokens incluyen caché.', cartographer: 'No hay módulo Cartographer semántico autónomo; se ejercitan memoria, índice lexical y lecturas existentes.', aidx: 'No se ejecuta AIDX como generador; se usan paquetes de prueba con el formato público de Phantom.' } };
  await json(path.join(home, 'experiment.json'), experiment); console.log(JSON.stringify({ experiment: home, trials, protocol: experiment.protocol }, null, 2));
}

async function runCase(home) {
  const meta = await load(path.join(home, 'trial.json')), spec = await load(path.join(home, 'contract.json'));
  if (meta.status !== 'prepared') throw new Error('Celda ya iniciada; conservar evidencia y preparar otra para repetir');
  if (JSON.stringify(await fingerprints()) !== JSON.stringify(meta.sourceHashes)) throw new Error('Fuentes del ensayo modificadas');
  if ((await snapshot(meta.root)).hash !== meta.base.hash || hash(await readFile(meta.oracle.file)) !== meta.oracle.hash) throw new Error('Base/oráculo modificados');
  meta.status = 'running'; await json(path.join(home, 'trial.json'), meta);
  const clock = performance.now(), signal = new AbortController(), cancel = () => signal.abort(new Error('Challenge cancelado'));
  process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  let status = 'failed', reason = null, usage = [], messages = [], taskState, native, events = [], children = [], executionMs;
  try {
    if (meta.mode === 'native') {
      native = await runNative({ root: meta.root, home: path.join(home, 'native'), prompt: await readFile(path.join(home, 'prompt.txt'), 'utf8'), model: meta.model, variant: meta.variant, budget, binary: launcher, signal: signal.signal, env: { REPO_TRAP_BINARY: realBinary() } });
      status = native.status; reason = native.reason; usage = native.usage.reports;
      messages = await load(path.join(home, 'native/messages.json'));
    } else {
      const store = new Store(path.join(home, 'state/phantom.sqlite'));
      try {
        const created = store.create(spec), task = await execute(store, created.id, { model: meta.model, variant: meta.variant, artifacts: path.join(home, 'state/artifacts'), signal: signal.signal });
        status = task.status; reason = task.reason;
        const run = task.latestRun && store.run(task.latestRun); usage = run?.usage?.reports ?? [];
        taskState = { task, run, children: [] }; events.push(...store.events(task.id));
        for (const link of run?.children ?? []) {
          const child = store.task(link.taskId), attempt = child.latestRun && store.run(child.latestRun), childEvents = store.events(child.id);
          events.push(...childEvents); taskState.children.push({ task: child, run: attempt });
          if (!attempt) continue;
          const directory = attempt.result?.artifacts ?? attempt.artifacts, files = await readdir(directory);
          const messageFile = files.includes('interrupted-messages.json') ? 'interrupted-messages.json' : files.filter(f => /^messages-\d+\.json$/.test(f)).sort().at(-1);
          if (messageFile) messages.push(...await load(path.join(directory, messageFile)));
          const promptContext = files.includes('prompt-context.json') ? await load(path.join(directory, 'prompt-context.json')) : null;
          children.push({ key: child.childKey, status: child.status, runId: attempt.id, turns: attempt.turns, tools: attempt.tools, repairs: Math.max(0, attempt.evidence.length - 1), firstVerification: attempt.evidence[0]?.passed ?? null,
            usage: summarizeUsage(attempt.usage?.reports ?? []), skills: attempt.skills, workspace: child.contract.workspace, enginePid: attempt.enginePid, artifacts: directory,
            contextDelivery: attempt.contextDelivery ?? null, contextFiles: promptContext?.contextFiles ?? [] });
        }
        await json(path.join(home, 'task.json'), taskState); await json(path.join(home, 'events.json'), events);
      } finally { store.close(); }
    }
  } catch (error) { reason = error.stack; }
  finally { executionMs = performance.now() - clock; process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); }
  await json(path.join(home, 'messages.json'), messages);
  const before = await snapshot(meta.root), checks = [];
  for (const item of [...spec.checks, { ...spec.checks[1], name: 'Oráculo externo', argv: [process.execPath, '--test', meta.oracle.file] }]) checks.push(await check(meta.root, item));
  const after = await snapshot(meta.root), verifiedMs = performance.now() - clock, metrics = messageMetrics(messages);
  await json(path.join(home, 'verification.json'), checks);
  const changed = changes(meta.base, after), outsideScope = changed.filter(f => !scope.includes(f)), stable = before.hash === after.hash;
  const sourceUnchanged = JSON.stringify(await fingerprints()) === JSON.stringify(meta.sourceHashes), oracleUnchanged = hash(await readFile(meta.oracle.file)) === meta.oracle.hash;
  const selected = metrics.observedModels.length === 1 && metrics.observedModels[0] === meta.model && metrics.observedVariants.length === 1 && metrics.observedVariants[0] === meta.variant;
  const counts = Object.fromEntries(checks.map(c => [c.name, { passed: c.passed, counts: c.tests?.counts ?? null }]));
  const calls = messages.flatMap(m => (m.parts ?? []).filter(p => p.type === 'tool').map(p => ({ tool: p.tool, status: p.state?.status, input: p.state?.input, cwd: m.info.path?.cwd })));
  const forbiddenReads = calls.filter(c => c.tool === 'read' && c.status === 'completed').filter(c => { const rel = path.relative(c.cwd, path.resolve(c.cwd, c.input.filePath)); return rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel); });
  const budgetExceeded = native?.budgetExceeded ?? (taskState?.run?.turns > budget.maxTurns || taskState?.run?.tools > budget.maxTools);
  const qualified = ['completed', 'finished'].includes(status) && checks.every(c => c.passed) && changed.length > 0 && !outsideScope.length && stable && sourceUnchanged && oracleUnchanged && selected && !forbiddenReads.length && !budgetExceeded && after.index === meta.base.index && after.revision === meta.base.revision;
  const patch = await writeTaskPatch(path.join(home, 'delivered'), meta.root, spec, await load(path.join(home, 'originals.json')), meta.base, after);
  const result = { home, mode: meta.mode, model: meta.model, variant: meta.variant, status, reason, qualified, executionMs, verifiedMs, tokens: summarizeUsage(usage), metrics,
    checks: counts, changed, outsideScope, artifactStable: stable, baseHash: meta.base.hash, finalHash: after.hash, indexPreserved: after.index === meta.base.index, headPreserved: after.revision === meta.base.revision,
    sourceUnchanged, oracleUnchanged, selectedModelConfirmed: selected, forbiddenReads, budgetExceeded, patch, children,
    knowledgeEvents: events.filter(e => /^(context\.|source\.|skill\.|skills\.)/.test(e.type)),
    calls, nativeConfiguration: native?.configuration ?? null, nativePid: native?.enginePid ?? null,
    seededKnowledge: meta.knowledge ? { setupMs: meta.knowledge.setupMs, revision: meta.knowledge.rule.revision, refs: meta.knowledge.required, equivalence: meta.knowledge.equivalence } : null,
    usage, recordedAt: new Date().toISOString() };
  await json(path.join(home, 'result.json'), result); meta.status = 'finished'; await json(path.join(home, 'trial.json'), meta);
  console.log(JSON.stringify({ mode: meta.mode, status, qualified, reason, seconds: verifiedMs / 1000, tokens: result.tokens, checks: counts, tools: metrics.toolCounts, children: children.map(({ key, status, turns, tools, repairs, firstVerification }) => ({ key, status, turns, tools, repairs, firstVerification })), evidence: path.join(home, 'result.json') }, null, 2));
}

async function report(home) {
  const experiment = await load(path.join(home, 'experiment.json')), rows = [];
  for (const trial of experiment.trials) { try { rows.push(await load(path.join(trial.home, 'result.json'))); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
  const summary = ['native', 'phantom'].map(mode => {
    const selected = rows.filter(r => r.mode === mode), avg = read => selected.length && selected.every(r => Number.isFinite(read(r))) ? selected.reduce((n, r) => n + read(r), 0) / selected.length : null;
    return { mode, runs: selected.length, accepted: selected.filter(r => r.qualified).length, meanSeconds: avg(r => r.verifiedMs / 1000), meanTokens: avg(r => r.tokens.total), meanModelMessages: avg(r => r.metrics.assistantMessages), meanTools: avg(r => r.metrics.toolCalls), totalTokens: selected.length && selected.every(r => Number.isFinite(r.tokens.total)) ? selected.reduce((n, r) => n + r.tokens.total, 0) : null };
  });
  await json(path.join(home, 'results.json'), { protocol: experiment.protocol, rows: rows.map(({ usage, calls, knowledgeEvents, ...row }) => row), summary });
  console.log(JSON.stringify({ summary, completed: rows.length, planned: 4, evidence: path.join(home, 'results.json') }, null, 2));
}

try {
  if (command === 'prepare' || command === 'prepare-current') await prepare({ sourceBindings: command === 'prepare-current' });
  else if (command === 'case' && argument) await runCase(path.resolve(argument));
  else if (command === 'report' && argument) await report(path.resolve(argument));
  else throw new Error('Uso: challenge-repo-trap.mjs prepare | prepare-current | case RUTA_CELDA | report RUTA_EXPERIMENTO');
} catch (error) { console.error(error.stack); process.exitCode = 1; }
