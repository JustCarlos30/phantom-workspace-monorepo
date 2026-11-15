import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runNative, messageMetrics } from '../evaluations/efficiency/native.mjs';

const project = fileURLToPath(new URL('..', import.meta.url));
const arms = ['native', 'harness-main', 'harness-compactor'];
const scenarios = ['big-read', 'long-session'];
const budget = { timeoutMs: 180000, maxTurns: 32, maxTools: 24, maxRepairs: 0 };
const values = Array.from({ length: 8 }, (_, i) => (i + 1) * 17 + 3);
const answer = values.reduce((sum, value) => sum + value, 0);

export function parseArgs(argv) {
  const options = { model: null, variant: undefined, repetitions: 1, scenarios: [...scenarios], arms: [...arms], out: null,
    baselineRef: 'main', contextLimit: 24000, requireAnchored: false };
  const flags = { '--model': 'model', '--variant': 'variant', '--repetitions': 'repetitions', '--scenarios': 'scenarios',
    '--arms': 'arms', '--out': 'out', '--baseline-ref': 'baselineRef', '--context-limit': 'contextLimit' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--require-anchored') { options.requireAnchored = true; continue; }
    const key = flags[argv[i]], value = argv[++i];
    if (!key || !value || value.startsWith('--')) throw new Error('Flag desconocido o valor ausente');
    if (['repetitions', 'contextLimit'].includes(key)) {
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < (key === 'contextLimit' ? 2049 : 1)) throw new Error(`Valor inválido para ${key}`);
      options[key] = Number(value);
    } else if (key === 'arms' || key === 'scenarios') {
      const allowed = key === 'arms' ? arms : scenarios;
      options[key] = value.split(',');
      if (new Set(options[key]).size !== options[key].length || options[key].some(item => !allowed.includes(item))) throw new Error(`Selección inválida: ${key}`);
    } else options[key] = value;
  }
  if (options.model && !/^[^/]+\/.+$/.test(options.model)) throw new Error('Modelo esperado: proveedor/modelo');
  if (options.variant && !options.model) throw new Error('--variant requiere --model');
  if (options.model && argv.includes('--context-limit')) throw new Error('--context-limit solo se admite en fixture');
  return options;
}

const mean = values => values.length && values.every(Number.isFinite) ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const total = values => values.length && values.every(Number.isFinite) ? values.reduce((sum, value) => sum + value, 0) : null;
const successful = row => row.status === 'completed' && row.corrected === true;
const metricFields = ['promptBytesTotal', 'tokensReported', 'wallMs', 'turns', 'tools'];
const deltaFields = ['promptBytesTotal', 'tokensReported', 'wallMs', 'turns'];

export function summarize(rows) {
  const byScenario = {}, deltas = {};
  for (const scenario of new Set(rows.map(row => row.scenario))) {
    byScenario[scenario] = {}; deltas[scenario] = {};
    for (const arm of new Set(rows.filter(row => row.scenario === scenario).map(row => row.arm))) {
      const selected = rows.filter(row => row.scenario === scenario && row.arm === arm), completed = selected.filter(successful);
      byScenario[scenario][arm] = { rows: selected.length, completed: completed.length, failed: selected.length - completed.length,
        means: Object.fromEntries(metricFields.map(field => [field, mean(completed.map(row => row[field]))])) };
    }
    for (const arm of ['harness-main', 'native']) {
      const pairs = rows.filter(row => row.scenario === scenario && row.arm === 'harness-compactor' && successful(row)).flatMap(compactor => {
        const baseline = rows.find(row => row.scenario === scenario && row.arm === arm && row.repetition === compactor.repetition && successful(row));
        return baseline ? [{ compactor, baseline }] : [];
      });
      deltas[scenario][arm] = { pairedRows: pairs.length,
        compactorMinusBaseline: Object.fromEntries(deltaFields.map(field => [field, mean(pairs.map(({ compactor, baseline }) =>
          Number.isFinite(compactor[field]) && Number.isFinite(baseline[field]) ? compactor[field] - baseline[field] : null))])) };
    }
  }
  return { rows, byScenario, deltas };
}

export function renderReport(summary) {
  const format = value => Number.isFinite(value) ? value.toFixed(1) : 'n/d';
  const lines = ['# Benchmark del compactador', '',
    '| Escenario | Brazo | Completas/total | Prompt bytes | Tokens totales reportados | Wall ms | Turnos | Herramientas |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |'];
  for (const [scenario, groups] of Object.entries(summary.byScenario)) for (const [arm, group] of Object.entries(groups)) {
    lines.push(`| ${scenario} | ${arm} | ${group.completed}/${group.rows} | ${metricFields.map(field => format(group.means[field])).join(' | ')} |`);
  }
  lines.push('', '## Deltas observados', '', 'Medias de harness-compactor − comparador, emparejadas por escenario y repetición; solo filas exitosas. Un signo negativo indica menor valor observado.', '',
    '| Escenario | Comparador | Pares | Delta prompt bytes | Delta tokens totales | Delta wall ms | Delta turnos |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |');
  for (const [scenario, comparisons] of Object.entries(summary.deltas)) for (const [arm, delta] of Object.entries(comparisons)) {
    lines.push(`| ${scenario} | ${arm} | ${delta.pairedRows} | ${deltaFields.map(field => format(delta.compactorMinusBaseline[field])).join(' | ')} |`);
  }
  lines.push('', '## Método', '',
    'Cada cadena escenario/repetición/brazo usa un clon local del mismo commit semilla, store, artifacts y base OpenCode propios. El orden de los brazos rota entre cadenas. Native usa runNative (OpenCode --pure); harness-main importa src/store.mjs y src/runtime.mjs de un worktree temporal de baseline-ref con node_modules enlazado; harness-compactor usa el runtime actual.',
    'big-read busca discountRate en un catálogo determinista de unos 200 KB y corrige price.mjs. long-session exige leer completos ocho documentos de unos 18 KB, uno por turno en fixture, y sumar sus claves en answer.mjs. Los checks están protegidos; la corrección se recalcula fuera del agente con aserciones independientes.',
    'Wall incluye preparación de cada clon, arranque, agente, cierre y verificación externa; excluye semilla y carga de runtimes. Las medias excluyen filas fallidas y conservan n/d si falta alguna observación. summary.json conserva usage original, tokens input/output/cacheRead/cacheWrite/total, compacted y toolOutput (originalBytes frente a deliveredBytes) del run; native solo acredita compactación si detecta una parte compaction o summary.',
    'En fixture hay un proveedor local por tarea: el estado del guion vive en el servidor y no retrocede al resumir. Registra requests, promptBytes por petición y total, compactionRequests y anchoredContextSeen. usage.prompt_tokens es ceil(bytes del body JSON / 4), para provocar desbordamiento real en OpenCode; el resumen devuelve texto breve. --require-anchored falla long-session/harness-compactor sin evidencia del bloque anclado (también en los mensajes guardados en live).',
    '', '## Configuración', '', '```json', JSON.stringify(summary.configuration ?? {}, null, 2), '```', '', '## Fallos', '');
  const failures = summary.rows.filter(row => !successful(row));
  lines.push(...(failures.length ? failures.map(row => `- ${row.scenario}, ${row.arm}, repetición ${row.repetition}: ${String(row.reason ?? (row.corrected ? row.status : 'aserción externa fallida')).replace(/\s+/g, ' ')}`) : ['Ningún fallo registrado.']));
  lines.push('', '## Límites', '',
    '- Pocas repeticiones no permiten generalización ni significancia estadística.',
    '- El fixture no mide razonamiento ni latencia de un modelo real; sus tokens son sintéticos y conoce la respuesta.',
    '- usage ≠ factura: los tokens reportados no acreditan ahorro monetario. Métricas ausentes son n/d, nunca cero inferido.',
    '- El recorte puede ocultar el dato a mitad de archivo y obligar a grep: eso es parte de lo que se mide. OpenCode también puede truncar antes que Phantom.',
    '- La caché del proveedor y el calentamiento no están controlados. La rotación amortigua el orden.',
    '- La comparación con main mide la diferencia completa de esa referencia, no aísla por sí sola el compactador. El límite de contexto configurable solo aplica al fixture.', '');
  return lines.join('\n');
}

const json = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
const git = (root, ...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
const identity = root => { git(root, 'config', 'user.name', 'Phantom benchmark'); git(root, 'config', 'user.email', 'benchmark@example.invalid'); };
const itemFor = scenario => scenario === 'big-read'
  ? { file: 'price.mjs', check: 'check-price.mjs', broken: 'export const price = base => base * (1 - 0)', fixed: 'export const price = base => base * (1 - 0.15)',
    assertion: "import { price } from './price.mjs';\nassert.equal(price(100), 85); assert.equal(price(20), 17);" }
  : { file: 'answer.mjs', check: 'check-answer.mjs', broken: 'export const total = 0', fixed: `export const total = ${answer}`,
    assertion: `import { total } from './answer.mjs';\nassert.equal(total, ${answer});` };
const assertionSource = item => `import assert from 'node:assert/strict';\n${item.assertion}\n`;

async function prepareSeed(root) {
  await mkdir(root); git(root, 'init', '--quiet'); identity(root);
  await mkdir(path.join(root, 'data')); await mkdir(path.join(root, 'docs'));
  const catalog = Array.from({ length: 1600 }, (_, i) => `item-${String(i + 1).padStart(5, '0')} precio=${(100 + i % 900)} ${'detalle '.repeat(12)}${i === 800 ? 'discountRate=0.15' : 'catalogo'}`);
  await writeFile(path.join(root, 'data/catalog.txt'), catalog.join('\n') + '\n');
  for (let n = 1; n <= 8; n++) {
    const lines = Array.from({ length: 120 }, (_, i) => `parte-${n} linea-${String(i + 1).padStart(3, '0')} ${'documento '.repeat(13)}${i === 60 ? `token-${n}=${values[n - 1]}` : 'referencia'}`);
    await writeFile(path.join(root, `docs/part-${n}.txt`), lines.join('\n') + '\n');
  }
  for (const scenario of scenarios) {
    const item = itemFor(scenario);
    await writeFile(path.join(root, item.file), item.broken + '\n');
    await writeFile(path.join(root, item.check), assertionSource(item));
  }
  git(root, 'add', '.'); git(root, 'commit', '-qm', 'Compaction benchmark seed');
}

async function fixtureProvider(root, scenario, contextLimit) {
  const item = itemFor(scenario), steps = scenario === 'big-read'
    ? [{ name: 'read', args: { filePath: path.join(root, 'data/catalog.txt'), limit: 2000 } }, { name: 'grep', args: { pattern: 'discountRate', path: path.join(root, 'data') } }]
    : values.map((_, i) => ({ name: 'read', args: { filePath: path.join(root, `docs/part-${i + 1}.txt`), limit: 2000 } }));
  steps.push({ name: 'edit', args: { filePath: path.join(root, item.file), oldString: item.broken, newString: item.fixed } });
  let step = 0;
  const metrics = { requests: 0, promptBytes: [], promptBytesTotal: 0, compactionRequests: 0, anchoredContextSeen: false };
  const server = createServer(async (req, res) => {
    try {
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks), body = JSON.parse(raw.toString('utf8')), bytes = raw.length;
      metrics.requests++; metrics.promptBytes.push(bytes); metrics.promptBytesTotal += bytes;
      metrics.anchoredContextSeen ||= raw.includes(Buffer.from('Estado anclado por Phantom'));
      // Solo instrucciones activas: no confundir un resumen histórico con una nueva petición de resumir.
      const messages = body.messages ?? [];
      const instructions = JSON.stringify([...messages.filter(message => message.role === 'system'), messages.filter(message => message.role === 'user').at(-1)]);
      const compacting = !body.tools?.length || /(?:tasked with summariz|summarizes conversations|summarize (?:the|this|our)|summarizing (?:the|this|our|conversations)|provide a detailed prompt for continuing|resume la conversaci[oó]n)/i.test(instructions);
      let delta, tool = false;
      if (compacting) {
        metrics.compactionRequests++;
        delta = { role: 'assistant', content: `Resumen breve: tarea ${scenario}, lecturas previas realizadas. Continuar desde el paso pendiente y modificar solo ${item.file}; el controlador verifica.` };
      } else if (step < steps.length) {
        const next = steps[step++]; tool = true;
        delta = { role: 'assistant', tool_calls: [{ index: 0, id: `call_fixture_${step}`, type: 'function', function: { name: next.name, arguments: JSON.stringify(next.args) } }] };
      } else delta = { role: 'assistant', content: 'Corrección terminada; lista para verificación del controlador.' };
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const chunk = (delta, finish_reason = null, extra = {}) => `data: ${JSON.stringify({ id: `fixture-${metrics.requests}`, object: 'chat.completion.chunk', created: 1, model: 'fixture-model', choices: [{ index: 0, delta, finish_reason }], ...extra })}\n\n`;
      const input = Math.ceil(bytes / 4);
      res.write(chunk(delta));
      res.write(chunk({}, tool ? 'tool_calls' : 'stop', { usage: { prompt_tokens: input, completion_tokens: 20, total_tokens: input + 20 } }));
      res.end('data: [DONE]\n\n');
    } catch (error) { res.writeHead(500); res.end(error.message); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { metrics, close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }),
    config: { provider: { fixture: { npm: '@ai-sdk/openai-compatible', name: 'Compaction fixture',
      options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' },
      models: { 'fixture-model': { name: 'Fixture', tool_call: true, limit: { context: contextLimit, output: 2048 }, cost: { input: 0, output: 0 } } },
    } } } };
}

async function collectMessages(run) {
  const directory = run?.result?.artifacts ?? run?.artifacts;
  if (!directory) return [];
  const files = await readdir(directory);
  const selected = files.includes('interrupted-messages.json') ? 'interrupted-messages.json' : files.filter(file => /^messages-\d+\.json$/.test(file)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0])).at(-1);
  return selected ? JSON.parse(await readFile(path.join(directory, selected), 'utf8')) : [];
}

function reportedTokens(usage) {
  const reports = usage?.reports ?? [];
  const fields = { input: tokens => tokens?.input, output: tokens => tokens?.output, cacheRead: tokens => tokens?.cache?.read,
    cacheWrite: tokens => tokens?.cache?.write, total: tokens => tokens?.total };
  return Object.fromEntries(Object.entries(fields).map(([field, get]) => [field, total(reports.map(report => get(report.tokens)))]));
}

async function runChain({ arm, scenario, repetition, home, seed, runtime, runtimeError, options }) {
  const clock = performance.now(), root = path.join(home, 'workspace'), item = itemFor(scenario);
  const row = { arm, scenario, repetition, home, status: 'failed', reason: null, corrected: false, wallMs: null,
    turns: null, tools: null, usage: null, tokens: reportedTokens(null), tokensReported: null, compacted: null, toolOutput: null,
    requests: null, promptBytes: null, promptBytesTotal: null, compactionRequests: null, anchoredContextSeen: null };
  let store, mock, messages = [];
  try {
    await mkdir(home, { recursive: true });
    if (runtimeError) throw runtimeError;
    git(home, 'clone', '--quiet', '--local', '--no-hardlinks', seed, root); identity(root);
    mock = options.model ? null : await fixtureProvider(root, scenario, options.contextLimit);
    const goal = scenario === 'big-read'
      ? 'BENCH_COMPACT:big-read. Lee data/catalog.txt y busca discountRate en data/catalog.txt; corrige price.mjs para aplicar ese descuento a base.'
      : 'BENCH_COMPACT:long-session. Lee los 8 archivos completos docs/part-1.txt a docs/part-8.txt con read, uno por turno, antes de editar. Suma los valores token-N de los ocho documentos y exporta esa suma como total en answer.mjs.';
    const prompt = `${goal} Modifica solo ${item.file}; conserva los checks y demás archivos. No ejecutes checks ni hagas commits; el controlador se encarga.`;
    const env = { OPENCODE_DB: path.join(home, 'opencode.sqlite'), ...(options.model ? {} : { OPENCODE_DISABLE_MODELS_FETCH: '1' }) };
    if (arm === 'native') {
      const result = await runNative({ root, home: path.join(home, 'native'), prompt, model: options.model ?? 'fixture/fixture-model', variant: options.variant, budget, provider: mock?.config, env });
      row.status = result.status === 'finished' && !result.budgetExceeded ? 'completed' : 'failed';
      row.reason = result.reason; row.usage = result.usage;
      messages = JSON.parse(await readFile(path.join(home, 'native/messages.json'), 'utf8'));
      const metrics = messageMetrics(messages);
      row.turns = metrics.assistantMessages; row.tools = metrics.toolCalls;
      if (messages.some(message => message.info?.summary === true || message.parts?.some(part => part.type === 'compaction' || part.type === 'summary' || part.summary === true))) row.compacted = true;
    } else {
      store = new runtime.Store(path.join(home, 'phantom.sqlite'));
      const task = store.create({ goal: prompt, lane: 'direct', workspace: root, scope: [item.file],
        checks: [{ name: `acceptance-${scenario}`, kind: 'acceptance', argv: [process.execPath, item.check], protect: ['check-price.mjs', 'check-answer.mjs'], timeoutMs: 10000 }],
        git: { message: `Benchmark ${scenario}` }, budget });
      row.taskId = task.id;
      try {
        const result = await runtime.execute(store, task.id, { model: options.model ?? 'fixture/fixture-model', variant: options.variant,
          provider: mock?.config, artifacts: path.join(home, 'artifacts'), env });
        row.status = result.status;
      } finally {
        const current = store.task(task.id), run = current.latestRun ? store.run(current.latestRun) : null;
        row.status = current.status; row.reason = current.reason; row.usage = run?.usage ?? null;
        row.turns = run?.turns ?? null; row.tools = run?.tools ?? null; row.compacted = run?.compacted ?? null;
        row.toolOutput = run?.toolOutput ? Object.fromEntries(Object.entries(run.toolOutput).map(([tool, data]) => [tool,
          { ...data, originalBytes: data.outputBytes ?? null, deliveredBytes: data.deliveredBytes ?? null }])) : null;
        messages = await collectMessages(run);
        await json(path.join(home, 'harness.json'), { task: current, run, events: store.events(task.id) });
      }
    }
  } catch (error) { row.status = 'failed'; row.reason = error.stack ?? error.message; }
  finally {
    try {
      execFileSync(process.execPath, ['--input-type=module', '-e', assertionSource(item)], { cwd: root, encoding: 'utf8', stdio: 'pipe', timeout: 10000 });
      row.corrected = true;
    } catch (error) { row.correctionError = error.message; }
    if (mock) { Object.assign(row, mock.metrics); await mock.close(); }
    else if (messages.length) row.anchoredContextSeen = JSON.stringify(messages).includes('Estado anclado por Phantom');
    if (!row.corrected || (options.requireAnchored && arm === 'harness-compactor' && scenario === 'long-session' && row.anchoredContextSeen !== true)) {
      row.status = 'failed'; row.reason = row.reason ?? (!row.corrected ? 'Aserción externa fallida' : 'No se observó Estado anclado por Phantom');
    }
    row.tokens = reportedTokens(row.usage); row.tokensReported = row.tokens.total;
    store?.close(); row.wallMs = performance.now() - clock;
  }
  await json(path.join(home, 'result.json'), row);
  return row;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  await mkdir(path.join(project, '.phantom'), { recursive: true });
  const out = options.out ? path.resolve(options.out) : await mkdtemp(path.join(project, '.phantom/compaction-'));
  if (options.out) await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const seed = path.join(out, 'seed'); await prepareSeed(seed);
  const rows = [], runtimes = {}, errors = {}, configuration = { ...options, out, mode: options.model ? 'live' : 'fixture',
    model: options.model ?? 'fixture/fixture-model', node: process.version, seedCommit: git(seed, 'rev-parse', 'HEAD'),
    currentCommit: git(project, 'rev-parse', 'HEAD'), currentDiff: git(project, 'diff', 'HEAD', '--', 'src', 'integrations'), order: [] };
  let worktreeHome, worktree, added = false;
  try {
    if (options.arms.includes('harness-compactor')) {
      try {
        const [{ Store }, { execute }] = await Promise.all([import('../src/store.mjs'), import('../src/runtime.mjs')]);
        runtimes.current = { Store, execute };
      } catch (error) { errors.current = error; }
    }
    if (options.arms.includes('harness-main')) {
      try {
        worktreeHome = await mkdtemp(path.join(tmpdir(), 'phantom-compaction-baseline-')); worktree = path.join(worktreeHome, 'runtime');
        git(project, 'worktree', 'add', '--detach', worktree, options.baselineRef); added = true;
        configuration.baselineCommit = git(worktree, 'rev-parse', 'HEAD');
        await symlink(path.join(project, 'node_modules'), path.join(worktree, 'node_modules'), 'dir');
        const [{ Store }, { execute }] = await Promise.all([import(pathToFileURL(path.join(worktree, 'src/store.mjs')).href), import(pathToFileURL(path.join(worktree, 'src/runtime.mjs')).href)]);
        runtimes.baseline = { Store, execute };
      } catch (error) { errors.baseline = error; }
    }
    for (let repetition = 1; repetition <= options.repetitions; repetition++) for (const [index, scenario] of options.scenarios.entries()) {
      const offset = ((repetition - 1) * options.scenarios.length + index) % options.arms.length;
      const order = [...options.arms.slice(offset), ...options.arms.slice(0, offset)];
      configuration.order.push({ scenario, repetition, arms: order });
      for (const arm of order) {
        const key = arm === 'harness-main' ? 'baseline' : 'current';
        const row = await runChain({ arm, scenario, repetition, home: path.join(out, `${scenario}-rep-${repetition}-${arm}`), seed,
          runtime: arm === 'native' ? null : runtimes[key], runtimeError: arm === 'native' ? null : errors[key], options });
        rows.push(row); console.log(JSON.stringify({ scenario, arm, repetition, status: row.status, corrected: row.corrected, wallMs: row.wallMs }));
      }
    }
  } finally {
    try { if (added) git(project, 'worktree', 'remove', '--force', worktree); }
    catch (error) { configuration.cleanupError = error.message; }
    if (worktreeHome && !configuration.cleanupError) await rm(worktreeHome, { recursive: true, force: true });
    const summary = { ...summarize(rows), configuration };
    await json(path.join(out, 'summary.json'), summary); await writeFile(path.join(out, 'report.md'), renderReport(summary));
  }
  console.log(JSON.stringify({ evidence: out }));
  if (rows.some(row => !successful(row)) || configuration.cleanupError) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.stack); process.exitCode = 1; });
}
