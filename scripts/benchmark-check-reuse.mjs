import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runNative, messageMetrics } from '../evaluations/efficiency/native.mjs';

const project = fileURLToPath(new URL('..', import.meta.url));
const arms = ['native', 'harness-main', 'harness-nocache', 'harness-cache'];
const modules = [
  { name: 'sum', args: 'a, b', broken: 'a - b', fixed: 'a + b', assertions: 'assert.equal(sum(2, 3), 5); assert.equal(sum(-2, 3), 1);' },
  { name: 'mul', args: 'a, b', broken: 'a + b', fixed: 'a * b', assertions: 'assert.equal(mul(2, 3), 6); assert.equal(mul(-2, 3), -6);' },
  { name: 'neg', args: 'x', broken: 'x', fixed: '-x', assertions: 'assert.equal(neg(3), -3); assert.equal(neg(-2), 2);' },
];
const budget = { timeoutMs: 180000, maxTurns: 8, maxTools: 16, maxRepairs: 0 };

export function parseArgs(argv) {
  const options = { model: null, variant: undefined, repetitions: null, suiteMs: 2000, baselineRef: 'main', arms: [...arms], out: null };
  const flags = { '--model': 'model', '--variant': 'variant', '--repetitions': 'repetitions', '--suite-ms': 'suiteMs', '--baseline-ref': 'baselineRef', '--arms': 'arms', '--out': 'out' };
  for (let i = 0; i < argv.length; i++) {
    const key = flags[argv[i]], value = argv[++i];
    if (!key || !value || value.startsWith('--')) throw new Error('Flag desconocido o valor ausente');
    if (key === 'repetitions' || key === 'suiteMs') {
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < (key === 'repetitions' ? 1 : 0)) throw new Error(`Valor inválido para ${key}`);
      options[key] = Number(value);
    } else if (key === 'arms') {
      options.arms = value.split(',');
      if (new Set(options.arms).size !== options.arms.length || options.arms.some(arm => !arms.includes(arm))) throw new Error('Brazos inválidos');
    } else options[key] = value;
  }
  if (options.model && !/^[^/]+\/.+$/.test(options.model)) throw new Error('Modelo esperado: proveedor/modelo');
  if (options.variant && !options.model) throw new Error('--variant requiere --model');
  options.repetitions ??= options.model ? 1 : 2;
  return options;
}

const mean = values => values.length && values.every(Number.isFinite) ? values.reduce((n, value) => n + value, 0) / values.length : null;
const total = values => values.length && values.every(Number.isFinite) ? values.reduce((n, value) => n + value, 0) : null;
const successful = row => row.status === 'completed' && row.corrected === true;
const metricFields = ['wallMs', 'suiteExecutions', 'acceptanceExecutions', 'cacheHits', 'tokensReported', 'turns', 'tools'];

export function summarize(rows) {
  const byArm = {};
  for (const arm of [...new Set(rows.map(row => row.arm))]) {
    const selected = rows.filter(row => row.arm === arm), completed = selected.filter(successful);
    const phases = [...new Set(completed.flatMap(row => Object.keys(row.phases ?? {})))];
    byArm[arm] = { chains: selected.length, completed: completed.length, failed: selected.length - completed.length,
      means: Object.fromEntries(metricFields.map(field => [field, mean(completed.map(row => row[field]))])),
      meanPhases: Object.fromEntries(phases.map(name => [name, mean(completed.map(row => row.phases?.[name]))])) };
  }
  const deltas = {};
  for (const arm of ['harness-main', 'harness-nocache', 'native']) {
    const pairs = rows.filter(row => row.arm === 'harness-cache' && successful(row)).flatMap(cache => {
      const baseline = rows.find(row => row.arm === arm && row.repetition === cache.repetition && successful(row));
      return baseline ? [{ cache, baseline }] : [];
    });
    deltas[arm] = { pairedChains: pairs.length,
      cacheMinusBaseline: Object.fromEntries(metricFields.map(field => [field, mean(pairs.map(({ cache, baseline }) =>
        Number.isFinite(cache[field]) && Number.isFinite(baseline[field]) ? cache[field] - baseline[field] : null))])),
      suiteExecutionsSaved: total(pairs.map(({ cache, baseline }) =>
        Number.isFinite(cache.suiteExecutions) && Number.isFinite(baseline.suiteExecutions) ? baseline.suiteExecutions - cache.suiteExecutions : null)) };
  }
  return { rows, byArm, deltas };
}

export function renderReport(summary) {
  const format = value => Number.isFinite(value) ? value.toFixed(1) : 'n/d';
  const lines = ['# Benchmark de reutilización de checks', '',
    '| Brazo | Cadenas completas/total | Wall ms (media) | Suite | Aceptación | Cache hits | Tokens reportados | Turnos | Herramientas |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
  for (const [arm, item] of Object.entries(summary.byArm)) {
    const m = item.means;
    lines.push(`| ${arm} | ${item.completed}/${item.chains} | ${metricFields.map(field => format(m[field])).join(' | ')} |`);
  }
  lines.push('', '## Deltas observados', '', 'Diferencias cache − comparador sobre cadenas completas emparejadas por repetición. Un delta negativo de tiempo indica menor duración observada.', '',
    '| Comparador | Pares | Delta wall ms | Suite ahorradas (total emparejado) |', '| --- | ---: | ---: | ---: |');
  for (const [arm, delta] of Object.entries(summary.deltas)) lines.push(`| ${arm} | ${delta.pairedChains} | ${format(delta.cacheMinusBaseline.wallMs)} | ${format(delta.suiteExecutionsSaved)} |`);
  lines.push('', '## Método', '',
    'Cada cadena usa un clon local limpio del mismo commit semilla, store, artifacts y base OpenCode propios. Tres tareas secuenciales sum → mul → neg comparten repo y cada commit es la base de la siguiente tarea. El orden de los brazos rota entre repeticiones.',
    'Native usa runNative (OpenCode --pure); después se ejecutan exactamente una aceptación y una suite externas por tarea y el script crea el commit. Los brazos harness usan lane direct, alcance de un módulo, aceptación y regresión protegidas y commit controlado. harness-main importa el runtime de la referencia baseline en un worktree temporal; nocache desactiva la caché por contenido pero conserva la reutilización de evidencia de commit del runtime actual.',
    'Los contadores externos al repo registran ejecuciones reales, incluidas las fallidas. Wall por tarea incluye motor, verificación y commit; wall de cadena incluye además preparación local del brazo y cierre. Preparar semilla, cargar runtimes y crear/eliminar el worktree baseline queda fuera del cronómetro. Las comprobaciones funcionales finales no incrementan el contador de checks.',
    'Las medias excluyen cadenas fallidas; estas se conservan completas en summary.json y no participan en deltas. Tokens y fases ausentes son n/d, nunca cero inferido. Las fases agregadas suman tareas; las medias por fase requieren disponibilidad en todas las cadenas completas del brazo.',
    '', '## Configuración', '', '```json', JSON.stringify(summary.configuration ?? {}, null, 2), '```', '', '## Fallos', '');
  const failures = summary.rows.filter(row => !successful(row));
  lines.push(...(failures.length ? failures.map(row => `- ${row.arm}, repetición ${row.repetition}: ${String(row.reason ?? row.status).replace(/\s+/g, ' ')}`) : ['Ningún fallo registrado.']));
  lines.push('', '## Límites', '',
    '- El fixture es determinista y utiliza una suite simulada; no mide la capacidad ni la latencia de razonamiento de un modelo real. Sus tokens son sintéticos.',
    '- Pocas repeticiones y una sola cadena pequeña no permiten generalización ni significancia estadística.',
    '- La caché del proveedor y el calentamiento del sistema no están controlados; la rotación solo amortigua el orden.',
    '- No acredita ahorro monetario: usage reportado no equivale a facturación conciliada.',
    '- La caché usa el contenido completo del repo: la suite puede reutilizarse al comenzar la tarea siguiente sobre el commit previo, pero cambiar otro módulo invalida su clave aunque su dependencia estable no cambie.',
    '- La comparación con main mide la diferencia completa de esa referencia; nocache aísla la caché por contenido, no la reutilización de evidencia de commit.', '');
  return lines.join('\n');
}

const json = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
const git = (root, ...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
const identity = root => { git(root, 'config', 'user.name', 'Phantom benchmark'); git(root, 'config', 'user.email', 'benchmark@example.invalid'); };
const assertionSource = item => `import assert from 'node:assert/strict';\nimport { ${item.name} } from './${item.name}.mjs';\n${item.assertions}\n`;

async function prepareSeed(root) {
  await mkdir(root);
  git(root, 'init', '--quiet'); identity(root);
  const count = label => `import { appendFileSync } from 'node:fs';\nappendFileSync(process.env.PHANTOM_BENCH_COUNTER, ${JSON.stringify(label + '\n')});\n`;
  for (const [i, item] of modules.entries()) {
    await writeFile(path.join(root, `${item.name}.mjs`), `export const ${item.name} = (${item.args}) => ${item.broken};\n`);
    await writeFile(path.join(root, `check-${i + 1}.mjs`), count(`acceptance:${item.name}`) + assertionSource(item));
  }
  await writeFile(path.join(root, 'stable.mjs'), 'export const stable = () => 42;\n');
  await writeFile(path.join(root, 'suite.mjs'), count('suite') + `import assert from 'node:assert/strict';\nimport { stable } from './stable.mjs';\nawait new Promise(resolve => setTimeout(resolve, Number(process.env.SUITE_MS)));\nassert.equal(stable(), 42);\n`);
  git(root, 'add', '.'); git(root, 'commit', '-qm', 'Benchmark seed');
}

// Un servidor por tarea: el objetivo selecciona el módulo, un edit y texto final.
async function fixtureProvider(root) {
  let turn = 0;
  const requests = [];
  const server = createServer(async (req, res) => {
    try {
      let raw = ''; for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw); requests.push(body);
      const prompt = (body.messages ?? []).filter(message => message.role === 'user').map(message => JSON.stringify(message.content)).join('\n');
      const name = prompt.match(/BENCH_FIX:(sum|mul|neg)/)?.[1];
      const item = modules.find(item => item.name === name);
      if (!item) throw new Error('No se encontró el módulo en el objetivo');
      const tool = turn++ === 0;
      const delta = tool ? { role: 'assistant', tool_calls: [{ index: 0, id: `call_fixture_${turn}`, type: 'function', function: {
        name: 'edit', arguments: JSON.stringify({ filePath: path.join(root, `${item.name}.mjs`),
          oldString: `export const ${item.name} = (${item.args}) => ${item.broken};`,
          newString: `export const ${item.name} = (${item.args}) => ${item.fixed};` }),
      } }] } : { role: 'assistant', content: 'Módulo corregido; listo para verificación.' };
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const chunk = (delta, finish_reason = null, extra = {}) => `data: ${JSON.stringify({ id: `fixture-${turn}`, object: 'chat.completion.chunk', created: 1, model: 'fixture-model', choices: [{ index: 0, delta, finish_reason }], ...extra })}\n\n`;
      res.write(chunk(delta));
      res.write(chunk({}, tool ? 'tool_calls' : 'stop', { usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } }));
      res.end('data: [DONE]\n\n');
    } catch (error) { res.writeHead(500); res.end(error.message); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { requests, close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }),
    config: { provider: { fixture: {
      npm: '@ai-sdk/openai-compatible', name: 'Check reuse fixture', options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' },
      models: { 'fixture-model': { name: 'Fixture', tool_call: true, limit: { context: 32768, output: 2048 }, cost: { input: 0, output: 0 } } },
    } } } };
}

async function counterLines(file) {
  try { return (await readFile(file, 'utf8')).split('\n').filter(Boolean); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

async function collectMessages(run) {
  const directory = run?.result?.artifacts ?? run?.artifacts;
  if (!directory) return [];
  const files = await readdir(directory);
  // interrupted-messages ya contiene la conversación acumulada; no duplicarla.
  const selected = files.includes('interrupted-messages.json') ? ['interrupted-messages.json'] : files.filter(file => /^messages-\d+\.json$/.test(file)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0])).slice(-1);
  return selected.length ? JSON.parse(await readFile(path.join(directory, selected[0]), 'utf8')) : [];
}

async function runChain({ arm, repetition, home, seed, runtime, runtimeError, options }) {
  const clock = performance.now(), root = path.join(home, 'workspace'), counter = path.join(home, 'counter.txt');
  const row = { arm, repetition, home, status: 'failed', reason: null, corrected: false, tasks: [], phases: {} };
  const savedEnv = Object.fromEntries(['PHANTOM_BENCH_COUNTER', 'SUITE_MS', 'PHANTOM_CHECK_CACHE'].map(key => [key, process.env[key]]));
  const env = { PHANTOM_BENCH_COUNTER: counter, SUITE_MS: String(options.suiteMs),
    ...(options.model ? {} : { OPENCODE_DISABLE_MODELS_FETCH: '1' }) };
  let store;
  try {
    await mkdir(home, { recursive: true });
    if (runtimeError) throw runtimeError;
    git(home, 'clone', '--quiet', '--local', '--no-hardlinks', seed, root); identity(root);
    Object.assign(process.env, { PHANTOM_BENCH_COUNTER: counter, SUITE_MS: env.SUITE_MS });
    if (arm === 'harness-nocache') process.env.PHANTOM_CHECK_CACHE = '0';
    else delete process.env.PHANTOM_CHECK_CACHE;
    if (runtime) store = new runtime.Store(path.join(home, 'phantom.sqlite'));
    for (const [i, item] of modules.entries()) {
      const taskClock = performance.now(), before = (await counterLines(counter)).length;
      const taskHome = path.join(home, `task-${i + 1}`);
      await mkdir(taskHome);
      const taskRow = { module: item.name, status: 'failed', reason: null, corrected: false, phases: {}, cacheEvents: [], usage: null,
        tokensReported: null, turns: null, tools: null };
      let mock;
      try {
        mock = options.model ? null : await fixtureProvider(root);
        const goal = `BENCH_FIX:${item.name}. Corregir ${item.name}.mjs para que ${item.name}(${item.args}) devuelva ${item.fixed}. Modifica solo ese módulo, conserva checks y demás archivos. No ejecutes checks ni hagas commits; el controlador se encarga.`;
        const checks = [
          { name: `acceptance-${item.name}`, kind: 'acceptance', argv: [process.execPath, `check-${i + 1}.mjs`], protect: modules.map((_, n) => `check-${n + 1}.mjs`), timeoutMs: 300000 },
          { name: 'suite', kind: 'regression', argv: [process.execPath, 'suite.mjs'], protect: ['suite.mjs', 'stable.mjs'], timeoutMs: 300000 },
        ];
        const message = `Fix ${item.name}`;
        const engineEnv = { ...env, OPENCODE_DB: path.join(home, 'opencode.sqlite'), ...(arm === 'harness-nocache' ? { PHANTOM_CHECK_CACHE: '0' } : {}) };
        if (arm === 'native') {
          const result = await runNative({ root, home: path.join(taskHome, 'native'), prompt: goal, model: options.model ?? 'fixture/fixture-model', variant: options.variant, budget, provider: mock?.config, env: engineEnv });
          taskRow.status = result.status === 'finished' && !result.budgetExceeded ? 'completed' : 'failed';
          taskRow.reason = result.reason; taskRow.phases = result.phases; taskRow.usage = result.usage;
          taskRow.metrics = result.metrics; taskRow.turns = result.metrics.assistantMessages; taskRow.tools = result.metrics.toolCalls;
          const verification = [];
          for (const check of checks) {
            try {
              const stdout = execFileSync(check.argv[0], check.argv.slice(1), { cwd: root, env: { ...process.env, ...env }, encoding: 'utf8', timeout: check.timeoutMs, stdio: 'pipe' });
              verification.push({ name: check.name, passed: true, stdout });
            } catch (error) { verification.push({ name: check.name, passed: false, reason: error.message, stderr: error.stderr?.toString() }); }
          }
          await json(path.join(taskHome, 'external-verification.json'), verification);
          if (verification.some(check => !check.passed)) throw new Error('Verificación externa fallida');
          if (taskRow.status === 'completed') { git(root, 'add', '--', `${item.name}.mjs`); git(root, 'commit', '-qm', message); }
        } else {
          const task = store.create({ goal, lane: 'direct', workspace: root, scope: [`${item.name}.mjs`], checks, git: { message }, budget });
          taskRow.taskId = task.id;
          let result;
          try {
            result = await runtime.execute(store, task.id, { model: options.model ?? 'fixture/fixture-model', variant: options.variant, provider: mock?.config,
              artifacts: path.join(home, 'artifacts'), env: engineEnv });
          } finally {
            const current = store.task(task.id), run = current.latestRun ? store.run(current.latestRun) : null;
            taskRow.status = current.status; taskRow.reason = current.reason;
            taskRow.phases = Object.fromEntries((run?.timings?.phases ?? []).map(phase => [phase.name, phase.durationMs]));
            taskRow.usage = run?.usage ?? null; taskRow.turns = run?.turns ?? null; taskRow.tools = run?.tools ?? null;
            taskRow.cacheEvents = store.events(task.id).filter(event => event.type === 'checks.cache_hit');
            taskRow.metrics = messageMetrics(await collectMessages(run));
            await json(path.join(taskHome, 'harness.json'), { task: current, run, events: store.events(task.id) });
          }
          taskRow.status = result.status;
        }
      } catch (error) { taskRow.status = 'failed'; taskRow.reason = error.stack ?? error.message; }
      finally {
        try {
          execFileSync(process.execPath, ['--input-type=module', '-e', assertionSource(item)], { cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 10000 });
          taskRow.corrected = true;
        } catch (error) { taskRow.corrected = false; taskRow.correctionError = error.message; }
        taskRow.fixtureRequests = mock?.requests.length ?? null;
        await mock?.close();
        const lines = (await counterLines(counter)).slice(before);
        taskRow.suiteExecutions = lines.filter(line => line === 'suite').length;
        taskRow.acceptanceExecutions = lines.filter(line => line.startsWith('acceptance:')).length;
        taskRow.cacheHits = taskRow.cacheEvents.length;
        const reports = taskRow.usage?.reports ?? [];
        taskRow.tokensReported = total(reports.map(report => report.tokens?.total));
        taskRow.wallMs = performance.now() - taskClock;
        row.tasks.push(taskRow);
        await json(path.join(taskHome, 'result.json'), taskRow);
      }
      if (!successful(taskRow)) throw new Error(`Tarea ${item.name}: ${taskRow.reason ?? 'módulo no corregido'}`);
    }
    row.status = 'completed'; row.corrected = true;
  } catch (error) { row.reason = error.stack ?? error.message; }
  finally {
    store?.close();
    for (const [key, value] of Object.entries(savedEnv)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    row.wallMs = performance.now() - clock;
    const lines = await counterLines(counter);
    row.suiteExecutions = lines.filter(line => line === 'suite').length;
    row.acceptanceExecutions = lines.filter(line => line.startsWith('acceptance:')).length;
    for (const field of ['cacheHits', 'tokensReported', 'turns', 'tools']) row[field] = total(row.tasks.map(task => task[field]));
    for (const task of row.tasks) for (const [name, duration] of Object.entries(task.phases)) row.phases[name] = (row.phases[name] ?? 0) + duration;
  }
  await json(path.join(home, 'result.json'), row);
  return row;
}

async function main() {
  const argv = process.argv.slice(2);
  const options = parseArgs(process.env.SUITE_MS !== undefined && !argv.includes('--suite-ms')
    ? ['--suite-ms', process.env.SUITE_MS, ...argv] : argv);
  await mkdir(path.join(project, '.phantom'), { recursive: true });
  const out = options.out ? path.resolve(options.out) : await mkdtemp(path.join(project, '.phantom/check-reuse-'));
  await mkdir(out, { recursive: true });
  const seed = path.join(out, 'seed');
  await prepareSeed(seed);
  const rows = [], runtimes = {}, errors = {}, configuration = { ...options, out, model: options.model ?? 'fixture/fixture-model', mode: options.model ? 'live' : 'fixture', node: process.version, seedCommit: git(seed, 'rev-parse', 'HEAD'), currentCommit: git(project, 'rev-parse', 'HEAD'), currentDiff: git(project, 'diff', 'HEAD', '--', 'src'), order: [] };
  let worktreeHome, worktree, added = false;
  try {
    if (options.arms.some(arm => arm === 'harness-cache' || arm === 'harness-nocache')) {
      try {
        const [{ Store }, { execute }] = await Promise.all([import('../src/store.mjs'), import('../src/runtime.mjs')]);
        runtimes.current = { Store, execute };
      } catch (error) { errors.current = error; }
    }
    if (options.arms.includes('harness-main')) {
      try {
        worktreeHome = await mkdtemp(path.join(tmpdir(), 'phantom-check-reuse-baseline-'));
        worktree = path.join(worktreeHome, 'runtime');
        git(project, 'worktree', 'add', '--detach', worktree, options.baselineRef); added = true;
        configuration.baselineCommit = git(worktree, 'rev-parse', 'HEAD');
        await symlink(path.join(project, 'node_modules'), path.join(worktree, 'node_modules'), 'dir');
        const [{ Store }, { execute }] = await Promise.all([import(pathToFileURL(path.join(worktree, 'src/store.mjs')).href), import(pathToFileURL(path.join(worktree, 'src/runtime.mjs')).href)]);
        runtimes.baseline = { Store, execute };
      } catch (error) { errors.baseline = error; }
    }
    for (let repetition = 0; repetition < options.repetitions; repetition++) {
      const offset = repetition % options.arms.length;
      const order = [...options.arms.slice(offset), ...options.arms.slice(0, offset)];
      configuration.order.push(order);
      for (const arm of order) {
        const key = arm === 'harness-main' ? 'baseline' : 'current';
        const row = await runChain({ arm, repetition: repetition + 1, home: path.join(out, `rep-${repetition + 1}-${arm}`), seed,
          runtime: arm === 'native' ? null : runtimes[key], runtimeError: arm === 'native' ? null : errors[key], options });
        rows.push(row);
        console.log(JSON.stringify({ arm, repetition: row.repetition, status: row.status, wallMs: row.wallMs, suiteExecutions: row.suiteExecutions, acceptanceExecutions: row.acceptanceExecutions }));
      }
    }
  } finally {
    try { if (added) git(project, 'worktree', 'remove', '--force', worktree); }
    catch (error) { configuration.cleanupError = error.message; }
    if (worktreeHome && !configuration.cleanupError) await rm(worktreeHome, { recursive: true, force: true });
    const summary = { ...summarize(rows), configuration };
    await json(path.join(out, 'summary.json'), summary);
    await writeFile(path.join(out, 'report.md'), renderReport(summary));
  }
  console.log(JSON.stringify({ evidence: out }));
  if (rows.some(row => !successful(row)) || configuration.cleanupError) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.stack); process.exitCode = 1; });
}
