import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, lstatSync, readlinkSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { CASES, COMMON_RULE, BASE_COMMIT, MAIN_REPO, caseById } from '../evaluations/adr/cases.mjs';
import { applyPatch, capturePatch, changedFiles, cleanupRun, createShadow, prepareDeps, prepareWorkspace, runOracle, runVisibleChecks } from '../evaluations/adr/protocol.mjs';
import { lintContract } from '../src/contract.mjs';
import { priceTable } from '../src/pricing.mjs';
import {
  ARMS, DEFAULTS, SUBAGENT_TOOL, armAArgv, armAPrompt, buildContract, buildSteps, evaluateOutcome, executeRun, formatDryRun, parseArgs, planRuns, renderSummary, runBenchmark, runPaths, runValidate,
  timeoutFor,
} from '../scripts/benchmark-adr.mjs';
import { loadModels, summarize, TASK_ID_PLACEHOLDER } from '../scripts/benchmark-routing.mjs';

// Ningún test lanza modelos reales: `runProcess` es falso y simula claude/phantom escribiendo (o no) en un clon real del repo de main.
const hasMain = existsSync(path.join(MAIN_REPO, '.git'));
// CLI falsas y propias de los tests: no dependen de dónde esté el checkout ni de que exista el worktree de línea base.
const BASELINE_CLI = '/fake/phantom-baseline/packages/harness/bin/phantom.mjs', ROUTING_CLI = '/fake/phantom-routing/packages/harness/bin/phantom.mjs';
const scratch = async t => { const dir = await mkdtemp(path.join(tmpdir(), 'phantom-adr-test-')); t.after(() => rm(dir, { recursive: true, force: true })); return dir; };
const models = await loadModels();
const prices = priceTable(models.doc);
const base = (overrides = {}) => ({ out: '/tmp/x', cases: CASES.map(item => item.id), arms: [...ARMS], reps: 1, dryRun: false, validate: false, keepWorkspaces: false, timeoutMs: null, maxRuns: 12,
  claudeBin: 'claude', baselineCli: BASELINE_CLI, routingCli: ROUTING_CLI, ...overrides });

const haikuReport = { messageId: 'm1', model: 'claude-haiku-5-5', provider: 'claude-code', tokens: { input: 1000, output: 200, cache: { read: 5000, write: 300 } }, cost: null };
const sonnetReport = { messageId: 'm2', model: 'claude-sonnet-5-5', provider: 'claude-code', tokens: { input: 2000, output: 400, cache: { read: 10000, write: 600 } }, cost: null };
const harnessJson = ({ status = 'completed', used = ['claude-code/haiku'], reports = [haikuReport], extra = {} } = {}) => ({
  task: { id: 'task_1', status }, run: { id: 'run_1', requestedModel: used[0], finalModel: used.at(-1), models: used.map((model, round) => ({ round, rung: round, model, variant: 'medium', tokens: 10 })), repairs: 0, escalations: used.length - 1,
    usage: { source: 'claude_code_stream_usage', reports, estimatedCost: 0.01 }, result: { summary: 'Listo' }, ...extra } });
const claudeJson = (extra = {}) => ({ type: 'result', subtype: 'success', is_error: false, result: 'Hecho', num_turns: 5, total_cost_usd: 0.05,
  usage: { input_tokens: 10, output_tokens: 300, cache_read_input_tokens: 7000, cache_creation_input_tokens: 900 },
  modelUsage: { 'claude-sonnet-5-5': { inputTokens: 10, outputTokens: 300, cacheReadInputTokens: 7000, cacheCreationInputTokens: 900, costUSD: 0.05 } }, ...extra });

/** Ejecutor falso: `handler(call)` puede responder y escribir en el workspace; por omisión todo sale con código 0. */
function fakeProcess({ handler } = {}) {
  const calls = [];
  const runProcess = async call => {
    calls.push(call);
    const custom = await handler?.(call, calls);
    if (custom) return { stdout: '', stderr: '', timedOut: false, durationMs: 5, code: 0, ...custom };
    const verb = call.argv[0] === 'claude' ? 'claude' : call.argv[2];
    if (verb === 'create') return { stdout: JSON.stringify({ id: 'task_1', status: 'ready' }), stderr: '', code: 0, timedOut: false, durationMs: 3 };
    if (verb === 'events') return { stdout: '[]', stderr: '', code: 0, timedOut: false, durationMs: 3 };
    if (verb === 'show') return { stdout: JSON.stringify({ id: 'task_1', status: 'completed', run: null }), stderr: '', code: 0, timedOut: false, durationMs: 3 };
    if (verb === 'claude') return { stdout: JSON.stringify(claudeJson()), stderr: '', code: 0, timedOut: false, durationMs: 40 };
    if (verb === 'run') return { stdout: JSON.stringify(harnessJson()), stderr: '', code: 0, timedOut: false, durationMs: 40 };
    return { stdout: '', stderr: '', code: 0, timedOut: false, durationMs: 4 }; // checks visibles y oráculo: pasan
  };
  return { runProcess, calls };
}

// ---------- argumentos y plan ----------
test('parseArgs aplica valores por defecto, exige --out y valida tareas, brazos y límites', () => {
  const parsed = parseArgs(['--out', '/tmp/o']);
  assert.deepEqual([parsed.cases, parsed.arms, parsed.reps, parsed.dryRun, parsed.validate, parsed.keepWorkspaces, parsed.maxRuns, parsed.timeoutMs], [['t1', 't2', 'ka', 'kb'], ['A', 'B', 'C'], 1, false, false, false, DEFAULTS.maxRuns, null]);
  const all = parseArgs(['--out', '/tmp/o', '--cases', 'kb,t1', '--arms', 'C,B', '--reps', '2', '--dry-run', '--keep-workspaces', '--timeout-ms', '5000', '--max-runs', '7']);
  assert.deepEqual([all.cases, all.arms, all.reps, all.dryRun, all.keepWorkspaces, all.timeoutMs, all.maxRuns], [['kb', 't1'], ['C', 'B'], 2, true, true, 5000, 7]);
  assert.equal(parseArgs(['--out', '/tmp/o', '--validate']).validate, true);
  assert.throws(() => parseArgs([]), /--out DIR es obligatorio/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--cases', '1']), /--cases admite/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--cases', 't1,t1']), /--cases admite/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--arms', 'D']), /--arms admite/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--reps', '0']), /--reps requiere/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--dry-run', '--validate']), /excluyentes/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--dry-run', '--dry-run']), /Flag repetido/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--model', 'x']), /Flag desconocido/);
  assert.throws(() => parseArgs(['--out', '/tmp/o', '--max-runs']), /Falta el valor/);
  assert.equal(timeoutFor(base(), caseById('t1')), 1200000);
  assert.equal(timeoutFor(base(), caseById('ka')), 2400000);
  assert.equal(timeoutFor(base({ timeoutMs: 5000 }), caseById('ka')), 5000);
});

test('--max-runs aborta antes de crear nada ni lanzar procesos', async t => {
  const out = path.join(await scratch(t), 'salida'), { runProcess, calls } = fakeProcess();
  await assert.rejects(runBenchmark(base({ out, maxRuns: 5 }), { runProcess, models, log: () => {} }), /12 ejecuciones y supera --max-runs 5/);
  assert.equal(calls.length, 0);
  assert.equal(existsSync(out), false);
});

// ---------- tareas ----------
test('las cuatro tareas llevan la regla común en cada objetivo, alcances de hijos disjuntos que cubren el del padre y los topes de §2', () => {
  assert.deepEqual(CASES.map(item => item.id), ['t1', 't2', 'ka', 'kb']);
  for (const caseDef of CASES) {
    assert.ok(caseDef.goal.endsWith(COMMON_RULE), `${caseDef.id}: regla común`);
    assert.ok(caseDef.checks.every(check => check.timeoutMs > 0 && check.timeoutMs <= 300000), 'timeoutMs por check');
    assert.equal(caseDef.spendCapUsd, caseDef.lane === 'coordinated' ? 6 : 3);
    assert.ok(caseDef.judge.requirements.length && caseDef.judge.budget.maxTurns === 16 && caseDef.judge.budget.maxTokens === 150000);
    if (caseDef.coordination) {
      assert.equal(caseDef.coordination.maxConcurrency, 3);
      assert.equal(caseDef.coordination.children.length, 3);
      assert.ok(caseDef.coordination.children.every(child => child.goal.endsWith(COMMON_RULE) && child.budget.maxTurns === 24 && child.budget.maxTools === 80 && child.budget.maxRepairs === 1 && child.budget.maxTokens === 400000 && child.budget.timeoutMs === 600000));
      const files = caseDef.coordination.children.flatMap(child => child.scope);
      assert.equal(new Set(files).size, files.length, `${caseDef.id}: alcances disjuntos`);
      assert.deepEqual([...files].sort(), [...caseDef.scope].sort());
      assert.deepEqual([caseDef.budget.timeoutMs, caseDef.budget.maxTokens, caseDef.budget.maxRepairs], [1800000, 1500000, 0]);
      assert.equal(caseDef.shell, undefined, 'coordinated no admite shell (contract-schema.mjs:210)');
    } else assert.ok(caseDef.shell.commands.length === 2 && caseDef.checks.length === 1);
  }
  assert.deepEqual(caseById('t1').budget, { timeoutMs: 900000, maxTurns: 40, maxTools: 150, maxRepairs: 2, maxTokens: 600000 });
  assert.equal(caseById('t2').budget.maxTokens, 500000);
  assert.deepEqual(caseById('t1').shell.commands, ['node --test packages/harness/test/routing.test.mjs', 'node --test packages/harness/test/routing-classification.test.mjs']);
});

test('B y C reciben el mismo contrato salvo el modelo; C lleva escalera en el ejecutor o en cada hijo y B fija el judge', () => {
  for (const caseDef of CASES) {
    const b = buildContract(caseDef, 'B', '/w', models), c = buildContract(caseDef, 'C', '/w', models);
    for (const key of ['goal', 'lane', 'scope', 'checks', 'budget', 'shell']) assert.deepEqual(b[key], c[key], `${caseDef.id}: ${key}`);
    assert.deepEqual([b.judge.model, b.judge.variant, c.judge.model, c.judge.variant], ['claude-code/sonnet', 'medium', 'claude-code/sonnet', 'medium']);
    assert.deepEqual(b.judge.budget, c.judge.budget);
    assert.equal(b.escalation, undefined);
    assert.equal(b.model, undefined, 'B fija el modelo en `run`, no en el contrato');
    if (caseDef.coordination) {
      assert.equal(b.coordination.maxConcurrency, 3);
      assert.ok(c.coordination.children.every(child => child.model === 'claude-code/haiku' && child.escalation.ladder.length === 2));
      assert.ok(b.coordination.children.every(child => child.model === undefined && child.escalation === undefined));
      assert.deepEqual(b.coordination.children.map(child => [child.key, child.scope, child.checks]), c.coordination.children.map(child => [child.key, child.scope, child.checks]));
    } else assert.deepEqual(c.escalation.ladder.map(rung => rung.model), ['claude-code/haiku', 'claude-code/sonnet']);
  }
  assert.throws(() => buildContract(caseById('t1'), 'C', '/w', null), /requiere el plan/);
  assert.throws(() => buildContract(caseById('t1'), 'A', '/w', models), /no aplica/);
});

test('los contratos de B y C superan la admisión sobre un clon real de la base (política incluida)', { skip: !hasMain }, async t => {
  const out = await scratch(t);
  for (const caseDef of CASES) {
    const workspace = await prepareWorkspace(`lint-${caseDef.id}`, path.join(out, caseDef.id, 'workspace'));
    for (const arm of ['B', 'C']) {
      const input = buildContract(caseDef, arm, workspace, models);
      const { errors } = await lintContract(input, undefined, { models: arm === 'C' ? models.plan : null });
      assert.deepEqual(errors, [], `${caseDef.id}/${arm}`);
    }
    for (const file of caseDef.newFiles) assert.equal(existsSync(path.join(workspace, file)), false, `${file} es nuevo`);
    for (const file of caseDef.scope.filter(item => !caseDef.newFiles.includes(item))) assert.ok(existsSync(path.join(workspace, file)), `${file} existe en la base`);
  }
  // T2 toca worktrees.mjs (judgeRequired): sin judge la política rechaza el contrato.
  const t2 = await prepareWorkspace('lint-t2-nojudge', path.join(out, 'nojudge', 'workspace'));
  const { judge, ...without } = buildContract(caseById('t2'), 'B', t2, models);
  assert.match((await lintContract(without)).errors.join('\n'), /judge obligatorio por política/);
  assert.deepEqual((await lintContract(buildContract(caseById('t1'), 'B', t2, models))).errors, []);
});

// ---------- comandos ----------
test('el brazo A usa --max-budget-usd por tarea, sin configuración del usuario, y Agent solo en las coordinadas con la lista de subtareas', () => {
  const single = armAArgv(caseById('t1')), coordinated = armAArgv(caseById('ka'));
  for (const argv of [single, coordinated]) {
    for (const [flag, value] of [['--model', 'sonnet'], ['--output-format', 'json'], ['--permission-mode', 'dontAsk'], ['--setting-sources', ''], ['--settings', '{}'], ['--effort', 'medium']]) assert.equal(argv[argv.indexOf(flag) + 1], value, flag);
    for (const flag of ['-p', '--no-session-persistence', '--strict-mcp-config', '--disable-slash-commands']) assert.ok(argv.includes(flag), flag);
  }
  assert.equal(single[single.indexOf('--max-budget-usd') + 1], '3');
  assert.equal(coordinated[coordinated.indexOf('--max-budget-usd') + 1], '6');
  assert.equal(single[single.indexOf('--tools') + 1], 'Read,Edit,Write,Glob,Grep,Bash');
  assert.equal(coordinated[coordinated.indexOf('--tools') + 1], `Read,Edit,Write,Glob,Grep,Bash,${SUBAGENT_TOOL}`);
  assert.equal(coordinated[coordinated.indexOf('--allowedTools') + 1], `Read,Edit,Write,Glob,Grep,Bash(node --test *),Bash(npm test*),Bash(npm run typecheck*),${SUBAGENT_TOOL}`);
  assert.ok(!single[single.indexOf('--allowedTools') + 1].includes('git'), 'sin git');
  const prompt = armAPrompt(caseById('ka'));
  for (const key of ['gate', 'titles', 'alerts']) assert.match(prompt, new RegExp(`\\d\\. ${key}\\n`));
  assert.match(prompt, /export function createNoticeGate/);
  assert.match(prompt, /npm test -w phantom-desktop\n  npm run typecheck -w phantom-desktop/);
  assert.match(armAPrompt(caseById('t1')), /^Haz que el planificador de `phantom route`/);
  assert.match(armAPrompt(caseById('t1')), /Alcance: solo puedes modificar packages\/harness\/src\/routing\.mjs, packages\/harness\/test\/routing-classification\.test\.mjs/);
  assert.doesNotMatch(armAPrompt(caseById('t1')), /Subtareas/);
});

test('C pasa --models a create y a run, B no; los dos usan --data y PHANTOM_HOME propios y ninguno copia el archivo de modelos', () => {
  const out = '/o', modelsFile = '/o/phantom.models.json';
  for (const caseDef of CASES) {
    const paths = runPaths(out, `${caseDef.id}-x`);
    const b = buildSteps({ caseDef, arm: 'B', paths, models, modelsFile, options: base() }), c = buildSteps({ caseDef, arm: 'C', paths, models, modelsFile, options: base() });
    assert.deepEqual(b.map(step => step.name), ['create', 'run']);
    assert.deepEqual(c.map(step => step.name), ['create', 'run']);
    assert.ok(c.every(step => step.argv.includes('--models') && step.argv[step.argv.indexOf('--models') + 1] === modelsFile));
    assert.ok(b.every(step => !step.argv.includes('--models')));
    assert.ok(c.every(step => !step.argv.includes('--model') && !step.argv.includes('--variant')), 'C no fija modelo: lo resuelve el contrato');
    assert.ok(b[1].argv.includes('--model') && b[1].argv.includes('--variant') && b[1].argv.at(-1) === '--json');
    assert.ok([...b, ...c].every(step => step.argv.includes('--data') && step.argv.includes(paths.data) && step.env.PHANTOM_HOME === paths.data && step.cwd === paths.workspace));
    assert.equal(b[0].argv[1], BASELINE_CLI);
    assert.equal(c[0].argv[1], ROUTING_CLI);
    assert.ok(!JSON.stringify([...b, ...c].map(step => step.contract?.content)).includes('phantom.models.json'));
  }
  assert.throws(() => buildSteps({ caseDef: caseById('t1'), arm: 'C', paths: runPaths(out, 'x'), models }), /archivo de modelos/);
});

test('--dry-run imprime los comandos de las 12 ejecuciones sin ejecutar ni escribir nada', async t => {
  const out = path.join(await scratch(t), 'salida'), { runProcess, calls } = fakeProcess(), lines = [];
  await runBenchmark(base({ out, dryRun: true }), { runProcess, models, log: line => lines.push(line) });
  assert.equal(calls.length, 0);
  assert.equal(existsSync(out), false);
  const text = lines.join('\n');
  assert.match(text, /Plan de 12 ejecuciones/);
  const commands = text.split('\n').filter(line => line.startsWith('$ '));
  assert.equal(commands.filter(line => line.includes('claude -p')).length, 4);
  assert.equal(commands.filter(line => line.includes(BASELINE_CLI)).length, 8);
  assert.equal(commands.filter(line => line.includes(ROUTING_CLI)).length, 8);
  assert.ok(commands.filter(line => line.includes(ROUTING_CLI)).every(line => line.includes(`--models ${out}/phantom.models.json`)));
  assert.ok(commands.filter(line => line.includes(BASELINE_CLI)).every(line => !line.includes('--models')));
  assert.ok(commands.every(line => line.includes('/runs/')));
  assert.equal(commands.filter(line => line.includes('--max-budget-usd 6')).length, 2);
  assert.match(text, /"shell":\{"commands":\["node --test packages\/harness\/test\/routing\.test\.mjs"/);
  assert.match(text, /"escalation":\{"ladder":\[\{"model":"claude-code\/haiku"/);
  assert.equal(planRuns({ cases: ['t1', 't2'], arms: ARMS, reps: 1 }).length, 6);
  assert.equal(formatDryRun(planRuns({ cases: ['t1'], arms: ['A'], reps: 1 }), { out: '/o', options: base(), models }).includes('PHANTOM_HOME=/o/runs/t1-A-r1/data'), true);
});

// ---------- protocolo ----------
test('prepareWorkspace clona --shared en la rama bench/<id> sobre la base, sin remoto ni worktrees en el repo de main, y la sombra enlaza dependencias de solo lectura', { skip: !hasMain }, async t => {
  const out = await scratch(t);
  const worktreesBefore = execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: MAIN_REPO, encoding: 'utf8' });
  const deps = { nodeModules: path.join(out, 'deps/node_modules'), desktopNodeModules: path.join(out, 'deps/desktop_node_modules') };
  await mkdir(path.join(deps.nodeModules, '@types'), { recursive: true });
  await mkdir(path.join(deps.nodeModules, '.bin'), { recursive: true });
  await mkdir(deps.desktopNodeModules, { recursive: true });
  const workspace = await prepareWorkspace('t1-B-r1', path.join(out, 'w'), { deps });
  const git = (...args) => execFileSync('git', args, { cwd: workspace, encoding: 'utf8' }).trim();
  assert.equal(git('rev-parse', 'HEAD'), BASE_COMMIT);
  assert.equal(git('branch', '--show-current'), 'bench/t1-B-r1');
  assert.equal(git('remote'), '');
  assert.equal(git('status', '--porcelain'), '', 'node_modules sombra ignorado por Git');
  assert.equal(execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: MAIN_REPO, encoding: 'utf8' }), worktreesBefore, 'main no registra worktrees');
  const shadow = path.join(workspace, 'node_modules');
  assert.ok(lstatSync(shadow).isDirectory() && !lstatSync(shadow).isSymbolicLink(), 'la sombra es un directorio real');
  assert.equal(readlinkSync(path.join(shadow, '@types')), path.join(deps.nodeModules, '@types'));
  assert.equal(readlinkSync(path.join(shadow, '.bin')), path.join(deps.nodeModules, '.bin'));
  assert.deepEqual(['phantom-ui', 'phantom-harness', 'phantom-desktop'].map(name => readlinkSync(path.join(shadow, name))), ['../packages/ui', '../packages/harness', '../apps/desktop']);
  assert.equal(readlinkSync(path.join(workspace, 'apps/desktop/node_modules')), deps.desktopNodeModules);
  assert.equal(existsSync(path.join(workspace, 'phantom.models.json')), false);
  assert.equal(existsSync(path.join(shadow, 'phantom-harness/bin/phantom.mjs')), true, 'phantom-harness resuelve al clon, no a main');
  // Borrar el workspace quita los enlaces y no toca la copia de dependencias.
  await cleanupRun({ workspace, data: path.join(out, 'data') });
  assert.equal(existsSync(workspace), false);
  assert.equal(existsSync(path.join(deps.nodeModules, '@types')), true);
});

test('prepareDeps copia una vez, quita los enlaces de workspace y deja la copia de solo lectura', async t => {
  const out = await scratch(t), main = path.join(out, 'main');
  await mkdir(path.join(main, 'node_modules/pkg'), { recursive: true });
  await mkdir(path.join(main, 'apps/desktop/node_modules/@types'), { recursive: true });
  await writeFile(path.join(main, 'node_modules/pkg/index.js'), 'x');
  await symlink('../packages/ui', path.join(main, 'node_modules/phantom-ui'));
  await symlink('../apps/desktop', path.join(main, 'node_modules/phantom-desktop'));
  await symlink('../packages/harness', path.join(main, 'node_modules/phantom-harness'));
  const first = await prepareDeps(path.join(out, 'out'), { mainRepo: main });
  try {
  assert.equal(first.reused, false);
  assert.deepEqual((await readdir(first.nodeModules)).sort(), ['pkg']);
  assert.equal(existsSync(path.join(first.desktopNodeModules, '@types')), true);
  await assert.rejects(writeFile(path.join(first.nodeModules, 'pkg/index.js'), 'y'), /EACCES|EPERM/, 'solo lectura');
  assert.equal((await prepareDeps(path.join(out, 'out'), { mainRepo: main })).reused, true);
  } finally { execFileSync('chmod', ['-R', 'u+w', path.join(out, 'out')]); }
});

test('changedFiles y capturePatch cuentan respecto al commit base (aunque el brazo haga commit), incluyen archivos nuevos y excluyen .phantom/ y .claude/', { skip: !hasMain }, async t => {
  const out = await scratch(t), workspace = await prepareWorkspace('patch', path.join(out, 'w'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: workspace, encoding: 'utf8' }).trim();
  assert.deepEqual(changedFiles(workspace), []);
  await writeFile(path.join(workspace, 'packages/harness/src/routing.mjs'), (await readFile(path.join(workspace, 'packages/harness/src/routing.mjs'), 'utf8')) + '\n// cambio\n');
  git('commit', '-qam', 'el brazo hace commit');
  await writeFile(path.join(workspace, 'packages/harness/test/routing-classification.test.mjs'), 'nuevo\n');
  await rm(path.join(workspace, 'README.md'));
  await mkdir(path.join(workspace, '.phantom'), { recursive: true });
  await writeFile(path.join(workspace, '.phantom/estado.json'), '{}');
  await writeFile(path.join(workspace, 'node_modules.log'), 'ignorado por *.log');
  assert.deepEqual(changedFiles(workspace), ['.phantom/estado.json', 'README.md', 'packages/harness/src/routing.mjs', 'packages/harness/test/routing-classification.test.mjs']);
  const index = git('rev-parse', '--git-path', 'index');
  const before = readFileSync(path.join(workspace, index));
  const patch = await capturePatch(workspace, path.join(out, 'patch.diff'));
  assert.deepEqual(patch.files, ['README.md', 'packages/harness/src/routing.mjs', 'packages/harness/test/routing-classification.test.mjs']);
  const text = await readFile(patch.file, 'utf8');
  assert.match(text, /^diff --git a\/packages\/harness\/test\/routing-classification\.test\.mjs/m);
  assert.match(text, /^\+\/\/ cambio$/m);
  assert.doesNotMatch(text, /\.phantom|node_modules\.log/);
  assert.deepEqual(readFileSync(path.join(workspace, index)), before, 'el índice del workspace no cambia');
  // El parche se puede reaplicar sobre un clon limpio.
  const second = await prepareWorkspace('patch2', path.join(out, 'w2'));
  applyPatch(second, patch.file);
  assert.deepEqual(changedFiles(second), ['README.md', 'packages/harness/src/routing.mjs', 'packages/harness/test/routing-classification.test.mjs']);
});

test('runOracle: ausente no es un pase; el oráculo corre con ADR_WORKSPACE y cwd fuera del workspace y exit 0 = pasa', async t => {
  const out = await scratch(t), workspace = path.join(out, 'w'), calls = [];
  await mkdir(workspace);
  const caseDef = caseById('t1');
  const absent = await runOracle(caseDef, workspace, { cwd: out, file: path.join(out, 'no-existe.test.mjs'), run: async call => { calls.push(call); return { code: 0 }; } });
  assert.deepEqual([absent.status, absent.passed, absent.failures], ['absent', null, ['oráculo ausente']]);
  assert.equal(calls.length, 0);
  const file = path.join(out, 'oracle.test.mjs');
  await writeFile(file, '');
  const run = code => async call => { calls.push(call); return { code, stdout: code ? '✖ cae el piso high (1.2ms)\n' : '', timedOut: false }; };
  const pass = await runOracle(caseDef, workspace, { cwd: out, file, run: run(0) });
  const fail = await runOracle(caseDef, workspace, { cwd: out, file, run: run(1) });
  const timeout = await runOracle(caseDef, workspace, { cwd: out, file, run: async () => ({ code: null, timedOut: true, stdout: '' }) });
  assert.deepEqual([pass.status, pass.passed, fail.status, fail.passed, fail.failures, timeout.status], ['pass', true, 'fail', false, ['cae el piso high'], 'timeout']);
  assert.deepEqual(calls[0].argv, [process.execPath, '--test', file]);
  assert.equal(calls[0].env.ADR_WORKSPACE, workspace);
  assert.equal(calls[0].cwd, out);
  assert.ok(path.relative(workspace, calls[0].cwd).startsWith('..'));
});

test('runVisibleChecks usa el timeout de cada check y registra duración', async () => {
  const seen = [];
  const result = await runVisibleChecks(caseById('ka'), '/w', { run: async call => { seen.push([call.argv.join(' '), call.timeoutMs]); return { code: call.argv.includes('typecheck') ? 1 : 0, durationMs: 1234.5, stderr: 'error TS2339' }; } });
  assert.deepEqual(seen, [['npm test -w phantom-desktop', 300000], ['npm run typecheck -w phantom-desktop', 180000]]);
  assert.deepEqual([result.passed, result.results.map(item => item.passed), result.results[0].durationMs, result.results[1].tail], [false, [true, false], 1235, 'error TS2339']);
});

// ---------- ejecución de celdas ----------
test('brazo A: fila con tope de gasto, parche con archivos nuevos, fuera de alcance que suspende el oráculo y limpieza del workspace', { skip: !hasMain }, async t => {
  const out = await scratch(t), { runProcess, calls } = fakeProcess({ handler: async call => {
    if (call.argv[0] !== 'claude') return null;
    await writeFile(path.join(call.cwd, 'packages/harness/test/routing-classification.test.mjs'), 'test\n');
    await writeFile(path.join(call.cwd, 'README.md'), 'tocado\n');
    return { stdout: JSON.stringify(claudeJson()) };
  } });
  const item = planRuns({ cases: ['t1'], arms: ['A'], reps: 1 })[0];
  const row = await executeRun(item, { out, options: base({ out }), models, prices, runProcess });
  assert.equal(row.error, null, row.error);
  assert.deepEqual([row.status, row.accepted, row.visibleChecksPassed, row.oraclePassed, row.falseAccept], ['exit_0', true, true, false, true]);
  assert.deepEqual([row.modifiedFiles, row.modifiedOutsideScope], [['README.md', 'packages/harness/test/routing-classification.test.mjs'], ['README.md']]);
  assert.ok(row.oracleFailures.includes('modificado fuera del alcance: README.md'));
  assert.deepEqual([row.capUsd, row.capReached, row.overCap], [3, false, false]);
  assert.equal(typeof row.listCostUsd, 'number');
  assert.deepEqual(row.patch.files, ['README.md', 'packages/harness/test/routing-classification.test.mjs']);
  assert.match(await readFile(path.join(runPaths(out, item.id).dir, 'patch.diff'), 'utf8'), /routing-classification\.test\.mjs/);
  assert.equal(existsSync(runPaths(out, item.id).workspace), false, 'el workspace se borra');
  assert.ok(existsSync(path.join(runPaths(out, item.id).dir, 'claude.stdout.txt')));
  assert.ok(row.commands.every(command => !('env' in command)), 'las filas no llevan variables de entorno');
  assert.equal(calls[0].env.PHANTOM_HOME, runPaths(out, item.id).data);
  assert.equal(calls[0].timeoutMs, 1200000);
  // Tope de gasto de Claude Code alcanzado.
  const capped = fakeProcess({ handler: async call => call.argv[0] === 'claude' ? { stdout: JSON.stringify(claudeJson({ subtype: 'error_max_budget_usd', is_error: true, result: null })) } : null });
  const cappedRow = await executeRun(planRuns({ cases: ['kb'], arms: ['A'], reps: 1 })[0], { out, options: base({ out }), models, prices, runProcess: capped.runProcess });
  assert.deepEqual([cappedRow.capReached, cappedRow.accepted, cappedRow.capUsd], [true, false, 6]);
});

test('brazos B y C: create+run con el id devuelto, --models solo en C, sin phantom.models.json en el workspace y --keep-workspaces conserva el clon', { skip: !hasMain }, async t => {
  const out = await scratch(t), modelsFile = path.join(out, 'phantom.models.json');
  const { runProcess, calls } = fakeProcess({ handler: async call => call.argv[2] === 'events' && call.argv.includes(ROUTING_CLI) ? { stdout: JSON.stringify([{ type: 'model.escalated', data: { from: { model: 'claude-code/haiku' }, to: { model: 'claude-code/sonnet' }, trigger: 'judge_rejected', round: 0 } }, { type: 'judge.verdict', data: { passed: true, model: 'claude-code/sonnet', variant: 'medium' } }]) } : null });
  const rows = [];
  for (const item of planRuns({ cases: ['t2'], arms: ['B', 'C'], reps: 1 })) rows.push(await executeRun(item, { out, options: base({ out, keepWorkspaces: true }), models, prices, runProcess }));
  const [b, c] = rows;
  for (const row of rows) {
    assert.equal(row.error, null, row.error);
    assert.deepEqual([row.accepted, row.oracleStatus, row.visibleChecksPassed, row.listCostUsd > 0, row.capUsd], [true, 'pass', true, true, 3]);
    assert.ok(existsSync(runPaths(out, row.runId).workspace), '--keep-workspaces');
    assert.equal(existsSync(path.join(runPaths(out, row.runId).workspace, 'phantom.models.json')), false);
    assert.equal(JSON.parse(await readFile(runPaths(out, row.runId).contract, 'utf8')).judge.requirements.length, 6);
  }
  const argvOf = (id, verb) => calls.find(call => call.argv[2] === verb && call.cwd.includes(`/runs/${id}/`)).argv;
  assert.ok(!argvOf('t2-B-r1', 'create').includes('--models') && !argvOf('t2-B-r1', 'run').includes('--models'));
  assert.equal(argvOf('t2-C-r1', 'create')[argvOf('t2-C-r1', 'create').indexOf('--models') + 1], modelsFile);
  assert.equal(argvOf('t2-C-r1', 'run')[argvOf('t2-C-r1', 'run').indexOf('--models') + 1], modelsFile);
  assert.ok(argvOf('t2-C-r1', 'run').includes('task_1') && argvOf('t2-B-r1', 'run').includes('--model'));
  assert.deepEqual([b.escalations, c.escalations, c.judgeVerdict, c.judgeModel, c.roundModels], [0, 1, 'passed', 'claude-code/sonnet', ['claude-code/haiku']]);
  assert.deepEqual(b.modifiedFiles, []);
  assert.deepEqual([b.overCap, c.overCap], [false, false]);
  await cleanupRun(runPaths(out, 't2-B-r1'));
  assert.equal(existsSync(runPaths(out, 't2-B-r1').workspace), false);
});

test('una coordinada recoge modelos por hijo, escalados por hijo y el veredicto del judge del padre', { skip: !hasMain }, async t => {
  const out = await scratch(t);
  const parent = { task: { id: 'task_1', status: 'completed' }, run: { id: 'run_p', children: [{ key: 'gate', taskId: 'c1' }, { key: 'titles', taskId: 'c2' }, { key: 'alerts', taskId: 'c3' }],
    usage: { reports: [haikuReport, sonnetReport], estimatedCost: 0.2 }, judge: { passed: true, model: 'claude-code/sonnet', variant: 'medium' } } };
  const shows = { c1: harnessJson({ used: ['claude-code/haiku', 'claude-code/sonnet'] }).run, c2: harnessJson().run, c3: harnessJson().run };
  const { runProcess } = fakeProcess({ handler: async call => {
    if (call.argv[2] === 'run') return { stdout: JSON.stringify(parent) };
    if (call.argv[2] === 'show') return { stdout: JSON.stringify({ id: call.argv[3], status: 'completed', run: shows[call.argv[3]] }) };
    if (call.argv[2] === 'events' && call.argv[3] === 'c1') return { stdout: JSON.stringify([{ type: 'model.escalated', data: { from: { model: 'claude-code/haiku' }, to: { model: 'claude-code/sonnet' }, trigger: 'checks_exhausted', round: 0 } }]) };
    return null;
  } });
  const row = await executeRun(planRuns({ cases: ['ka'], arms: ['C'], reps: 1 })[0], { out, options: base({ out }), models, prices, runProcess });
  assert.equal(row.error, null, row.error);
  assert.deepEqual(row.roundModels, { gate: ['claude-code/haiku', 'claude-code/sonnet'], titles: ['claude-code/haiku'], alerts: ['claude-code/haiku'] });
  assert.deepEqual([row.escalations, row.escalationEvents.map(event => event.key), row.judgeVerdict, row.capUsd], [1, ['gate'], 'passed', 6]);
  assert.equal(row.timeoutMs, undefined);
});

test('tiempo agotado, create sin id y un oráculo ausente quedan en la fila sin lanzar', { skip: !hasMain }, async t => {
  const out = await scratch(t);
  const slow = fakeProcess({ handler: async call => call.argv[2] === 'run' ? { timedOut: true, code: null, stdout: '' } : null });
  const timeout = await executeRun(planRuns({ cases: ['t1'], arms: ['B'], reps: 1 })[0], { out, options: base({ out, timeoutMs: 1000 }), models, prices, runProcess: slow.runProcess });
  assert.equal(timeout.status, 'timeout');
  assert.match(timeout.error, /Tiempo agotado: run superó 1000 ms/);
  const noId = fakeProcess({ handler: async call => call.argv[2] === 'create' ? { stdout: 'no json', stderr: 'Phantom: Admisión de contrato: x', code: 1 } : null });
  const failed = await executeRun(planRuns({ cases: ['t1'], arms: ['C'], reps: 1 })[0], { out, options: base({ out }), models, prices, runProcess: noId.runProcess });
  assert.match(failed.error, /create no devolvió un id de tarea \(código 1\): Phantom: Admisión de contrato: x/);
  assert.equal(failed.accepted, false);
  assert.equal(noId.calls.filter(call => call.argv[2] === 'run').length, 0);
  const absent = await executeRun(planRuns({ cases: ['t1'], arms: ['A'], reps: 1 })[0], { out, options: base({ out }), models, prices, runProcess: fakeProcess().runProcess,
    evaluate: async ({ caseDef, arm, paths, row, runProcess }) => evaluateOutcome({ caseDef: { ...caseDef, id: 'sin-oraculo', dir: 'no-existe' }, arm, paths, row, runProcess }) });
  assert.deepEqual([absent.oracleStatus, absent.oraclePassed, absent.falseAccept, absent.oracleFailures], ['absent', null, false, ['oráculo ausente']]);
});

test('runBenchmark escribe plan.json con el sha256 del archivo de modelos, rows.jsonl y summary con las columnas nuevas', { skip: !hasMain }, async t => {
  const out = path.join(await scratch(t), 'salida'), { runProcess } = fakeProcess(), logs = [];
  const result = await runBenchmark(base({ out, cases: ['t1', 'ka'], arms: ['A', 'C'] }), { runProcess, models, withDeps: false, log: line => logs.push(line) });
  assert.equal(result.rows.length, 4);
  const plan = JSON.parse(await readFile(path.join(out, 'plan.json'), 'utf8'));
  assert.match(plan.modelsFileSha256, /^[0-9a-f]{64}$/);
  assert.equal(await readFile(path.join(out, 'phantom.models.json'), 'utf8'), await readFile(plan.modelsSource, 'utf8'));
  assert.deepEqual(plan.spendCapUsd, { t1: 3, t2: 3, ka: 6, kb: 6 });
  assert.equal(JSON.stringify(plan).includes('PHANTOM_HOME'), false);
  const rows = (await readFile(path.join(out, 'rows.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(rows.map(row => row.runId), ['t1-A-r1', 't1-C-r1', 'ka-C-r1', 'ka-A-r1']);
  for (const key of ['listCostUsd', 'roundModels', 'escalations', 'judgeVerdict', 'modifiedOutsideScope', 'oracleStatus', 'oraclePassed', 'capUsd', 'overCap', 'patch']) assert.ok(rows.every(row => key in row), key);
  const md = await readFile(path.join(out, 'summary.md'), 'utf8');
  assert.match(md, /## Detalle por ejecución/);
  assert.match(md, /Modelos por ronda \/ hijo/);
  assert.match(md, /--max-budget-usd/);
  assert.equal(JSON.parse(await readFile(path.join(out, 'summary.json'), 'utf8')).byArm.A.runs, 2);
  await assert.rejects(runBenchmark(base({ out }), { runProcess, models, withDeps: false, log: () => {} }), /directorio vacío/);
  assert.equal(renderSummary(summarize(rows, { reps: 1 })).includes('Aceptaciones falsas'), true);
});

// ---------- --validate ----------
test('--validate comprueba escalera en C y política en T2 con procesos inyectados, y marca la tarea no válida si falta la escalera', { skip: !hasMain }, async t => {
  const out = path.join(await scratch(t), 'salida'), contracts = new Map();
  let oracleCalls = 0;
  const make = ({ stripLadder = false, rejectNoJudge = true } = {}) => fakeProcess({ handler: async call => {
    const verb = call.argv[2];
    // Oráculo: falla en la base (1.ª llamada), pasa con la referencia (2.ª) y falla con cada mutante.
    if (verb?.endsWith('oracle.test.mjs')) return { code: ++oracleCalls === 2 ? 0 : 1, stdout: '' };
    if (verb === 'create') {
      const input = JSON.parse(await readFile(call.argv[3], 'utf8'));
      if (!input.judge) return rejectNoJudge ? { code: 1, stderr: 'Phantom: Admisión de contrato:\njudge obligatorio por política (phantom.policy.json): packages/harness/src/worktrees.mjs' } : { stdout: JSON.stringify({ id: 'task_x' }) };
      const id = `task_${contracts.size}`;
      const stored = stripLadder ? { ...input, escalation: undefined } : input;
      contracts.set(id, stored);
      return { stdout: JSON.stringify({ id }), stderr: 'Phantom: aviso: algo\n' };
    }
    if (verb === 'show') return { stdout: JSON.stringify({ id: call.argv[3], contract: contracts.get(call.argv[3]) }) };
    return null;
  } });
  const good = make(), logs = [];
  const result = await runValidate(base({ out, cases: ['t2'], keepWorkspaces: false }), { runProcess: good.runProcess, models, withDeps: false, log: line => logs.push(line) });
  const report = result.reports[0];
  assert.equal(result.ok, true, JSON.stringify(report.problems));
  assert.deepEqual([report.create.B.admitted, report.create.C.admitted, report.create.C.ladders.executor, report.policy.B.rejectedWithoutJudge, report.policy.C.rejectedWithoutJudge],
    [true, true, ['claude-code/haiku:medium', 'claude-code/sonnet:medium'], true, true]);
  assert.deepEqual(report.create.B.warnings, ['algo']);
  assert.ok(report.checks.length === 1 && report.checks[0].passed, 'los checks de la base corren');
  assert.match(logs.join('\n'), /política \(B\) sin judge: rechazado/);
  assert.match(await readFile(path.join(out, 'validate.json'), 'utf8'), /"modelsFileSha256"/);
  oracleCalls = 0;
  const bad = await runValidate(base({ out, cases: ['t2'] }), { runProcess: make({ stripLadder: true, rejectNoJudge: false }).runProcess, models, withDeps: false, log: () => {} });
  assert.equal(bad.ok, false);
  assert.ok(bad.reports[0].problems.some(problem => /no lleva escalation\.ladder/.test(problem)));
  assert.ok(bad.reports[0].problems.some(problem => /debía rechazarse por política/.test(problem)));
});

test('--models: parseArgs lo acepta, se resuelve a ruta absoluta y un archivo con judge.cascade y retryChildren carga y asigna', async t => {
  const options = parseArgs(['--out', '/o', '--models', 'alt/models.json']);
  assert.equal(options.models, path.resolve('alt/models.json'));
  assert.equal(parseArgs(['--out', '/o']).models, null);
  const dir = await scratch(t), file = path.join(dir, 'phantom.models.json'), doc = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'evaluations/routing/phantom.models.json'), 'utf8'));
  const { writeFileSync } = await import('node:fs');
  const lanes = structuredClone(doc.lanes);
  lanes.direct.judge.cascade = { first: { model: 'haiku', variant: 'medium' } };
  lanes.coordinated.judge.retryChildren = { maxRounds: 2 };
  writeFileSync(file, JSON.stringify({ ...doc, lanes }));
  const loaded = await loadModels(file);
  assert.ok(loaded.plan.lanes.direct.judge.cascade && loaded.plan.lanes.coordinated.judge.retryChildren, 'el plan carga con judge.cascade y retryChildren');
  const out = path.join(dir, 'salida'), lines = [];
  await runBenchmark(base({ out, dryRun: true, arms: ['C'], models: file }), { models: loaded, log: line => lines.push(line) });
  assert.match(lines.join('\n'), /Plan de 4 ejecuciones/);
});
