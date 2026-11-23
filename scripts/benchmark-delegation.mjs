import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runNative, messageMetrics } from '../evaluations/efficiency/native.mjs';
import { Store } from '../src/store.mjs';
import { execute } from '../src/runtime.mjs';

// Benchmark de delegación: OpenCode --pure real (runNative) frente al harness real (Store + execute), ambos con un
// proveedor fixture determinista local. El fixture no razona: elige Read si la fuente no le fue entregada y edita
// directamente si ve el cuerpo íntegro en el contexto verificado. Mide overhead y trabajo redundante, no inteligencia.

const project = fileURLToPath(new URL('..', import.meta.url));
const MODEL = 'fixture/fixture-model';
const DOC_PATH = 'docs/shared.md';
export const MAX_REPETITIONS = 20;
export const SCENARIOS = Object.freeze({
  'shared-context': ['native', 'harness-plain', 'harness-context'],
  'accepted-retry': ['harness-retry'],
});
export const METRIC_FIELDS = ['wallMs', 'requests', 'turns', 'tools', 'reads', 'promptBytes', 'tokensReported', 'checkExecutions', 'childrenExecuted', 'childrenReused'];
export const COMPARISONS = Object.freeze([
  { scenario: 'shared-context', a: 'harness-context', b: 'harness-plain', factor: 'contexto común (único factor que cambia)' },
  { scenario: 'shared-context', a: 'harness-plain', b: 'native', factor: 'harness sin contexto común frente a OpenCode virgen (orquestación, aislamiento y checks)' },
  { scenario: 'shared-context', a: 'harness-context', b: 'native', factor: 'harness completo frente a OpenCode virgen (mezcla varios factores)' },
]);
export const LIMITS = Object.freeze([
  'El proveedor es un fixture determinista: no mide inteligencia, razonamiento ni latencia de un proveedor real; muestra overhead de orquestación y trabajo redundante bajo carga determinista.',
  'Los tokens son SINTÉTICOS: el fixture emite prompt_tokens = ceil(bytes del cuerpo / 4) y completion_tokens = 20. No hay tokenizador real, factura ni ahorro monetario.',
  'Pocas repeticiones y una tarea pequeña no permiten generalizar ni afirmar significancia estadística; la rotación de orden solo amortigua calentamiento del sistema.',
  'Native ejecuta dos sesiones secuenciales sin scope, aislamiento por worktree ni integración; el harness ejecuta dos hijos aislados (concurrencia 2) con preflight, integración y publicación. Las diferencias de wall y checks incluyen ese trabajo adicional del harness.',
  'Native recibe en su prompt solo el objetivo; el contexto común upfront existe únicamente en el brazo harness-context. El delta native-vs-harness no se atribuye al contexto: lo aísla harness-context frente a harness-plain.',
  'accepted-retry es un oracle exclusivo del harness: OpenCode virgen no posee reutilización de entregas aceptadas y no se fabrica una comparación native para esa capacidad.',
  'Datos no observables se informan como null/n/d, nunca como cero inferido. Un par solo se compara si ambos brazos son válidos.',
]);

const sha256 = value => createHash('sha256').update(value).digest('hex');
const sum = values => values.length && values.every(Number.isFinite) ? values.reduce((n, v) => n + v, 0) : null;
export const mean = values => values.length && values.every(Number.isFinite) ? values.reduce((n, v) => n + v, 0) / values.length : null;

export const units = Object.freeze([
  { key: 'alpha', file: 'alpha.mjs', fn: 'alphaRate', constant: 'ALPHA_RATE', value: 17, wrong: 1 },
  { key: 'beta', file: 'beta.mjs', fn: 'betaLimit', constant: 'BETA_LIMIT', value: 29, wrong: 1 },
]);
const brokenLine = unit => `export const ${unit.fn} = () => 0;`;
const fixedLine = (unit, value = unit.value) => `export const ${unit.fn} = () => ${value};`;

// Documento común determinista (~2,5 KB, bajo el límite de 8192 bytes por fuente).
export function sharedDocument() {
  const notes = Array.from({ length: 22 }, (_, i) => `Nota ${i + 1}: esta entrega conserva el contrato público existente y no admite cambios fuera de la unidad asignada.`);
  return ['# Parámetros compartidos de la entrega', '', 'Documento común: la tabla es la fuente de verdad de ambas unidades.', '',
    '| Unidad | Constante | Valor |', '| --- | --- | --- |',
    ...units.map(unit => `| ${unit.key} | ${unit.constant} | ${unit.value} |`), '', ...notes, ''].join('\n');
}
const goalFor = unit => `BENCH_UNIT:${unit.key}. Ajusta ${unit.file} para que ${unit.fn}() devuelva el valor de ${unit.constant} definido en ${DOC_PATH}. Modifica solo ${unit.file}; conserva el resto de archivos. No ejecutes checks ni hagas commits; el controlador comprueba el resultado.`;

// ---------- Argumentos ----------
export function parseArgs(argv) {
  const options = { repetitions: 1, out: null, scenarios: Object.keys(SCENARIOS) };
  const seen = new Set();
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (!['--repetitions', '--out', '--scenarios'].includes(flag)) throw new Error(`Flag desconocido: ${flag}`);
    if (seen.has(flag)) throw new Error(`Flag repetido: ${flag}`);
    seen.add(flag);
    const value = argv[++i];
    if (value === undefined || value === '' || value.startsWith('--')) throw new Error(`Falta el valor de ${flag}`);
    if (flag === '--repetitions') {
      const count = Number(value);
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(count) || count < 1 || count > MAX_REPETITIONS) throw new Error(`--repetitions requiere un entero entre 1 y ${MAX_REPETITIONS}`);
      options.repetitions = count;
    } else if (flag === '--out') options.out = value;
    else {
      const list = value.split(',');
      if (list.some(name => !Object.hasOwn(SCENARIOS, name)) || new Set(list).size !== list.length) throw new Error(`--scenarios admite valores únicos de: ${Object.keys(SCENARIOS).join(', ')}`);
      options.scenarios = list;
    }
  }
  return options;
}

export function assertOutsideProject(out, root = project) {
  const relative = path.relative(root, path.resolve(out));
  if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) throw new Error('--out debe estar fuera del repositorio');
}

export function rotate(arms, repetition) {
  const offset = (repetition - 1) % arms.length;
  return [...arms.slice(offset), ...arms.slice(0, offset)];
}

export function tokensOf(reports) {
  if (!Array.isArray(reports) || !reports.length) return null;
  const values = reports.map(report => {
    const tokens = report?.tokens;
    if (!tokens || typeof tokens !== 'object' || !['input', 'output', 'reasoning'].some(field => Number.isFinite(tokens[field]))) return null;
    return ['input', 'output', 'reasoning'].reduce((n, field) => n + (Number.isFinite(tokens[field]) ? tokens[field] : 0), 0);
  });
  return sum(values);
}

// ---------- Oracles puros ----------
const sameList = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

export function evaluateSharedOracle(input) {
  const { status, reason, correct, before, after, deliveredUnits, expectContext, fixtureErrors = [], leakedEngines = [], externalChecksPassed = true } = input;
  const violations = [];
  if (status !== 'completed') violations.push(`ejecución no completada: ${reason ?? status}`);
  if (!correct) violations.push('el resultado final no satisface la aserción externa de ambas unidades');
  if (!externalChecksPassed) violations.push('algún check externo del brazo native falló');
  if (after.head !== before.head) violations.push('HEAD cambió');
  if (after.staged.length) violations.push(`el índice contiene cambios: ${after.staged.join(', ')}`);
  if (!sameList(after.modified, units.map(unit => unit.file))) violations.push(`archivos rastreados modificados distintos del alcance: ${after.modified.join(', ') || 'ninguno'}`);
  if (after.docSha !== before.docSha) violations.push('la fuente común cambió');
  if (expectContext ? !sameList(deliveredUnits, units.map(unit => unit.key)) : deliveredUnits.length) violations.push(`entrega de contexto inesperada: ${deliveredUnits.join(', ') || 'ninguna'} (se esperaba ${expectContext ? 'todas las unidades' : 'ninguna'})`);
  if (fixtureErrors.length) violations.push(`errores del fixture: ${fixtureErrors.join('; ')}`);
  if (leakedEngines.length) violations.push(`procesos de motor vivos tras el cierre: ${leakedEngines.join(', ')}`);
  return violations;
}

// `evidence` solo contiene datos observados; este oracle no asigna números esperados de medición.
export function evaluateRetryOracle(evidence) {
  const { attempt1: a1, attempt2: a2, alphaChildRuns, final, fixtureErrors = [], leakedEngines = [] } = evidence;
  const violations = [];
  if (a1.status !== 'blocked') violations.push(`el primer intento debía bloquearse por el fallo intencional de beta (estado ${a1.status})`);
  if (a1.childStatus.alpha !== 'completed') violations.push('alpha debía quedar aceptado en el primer intento');
  if (a1.childStatus.beta === 'completed') violations.push('beta no falló en el primer intento');
  if (!a1.acceptedKeys.includes('alpha') || a1.acceptedKeys.includes('beta')) violations.push('el primer intento debía aceptar solo la entrega de alpha');
  if (!(a1.requests.alpha >= 1 && a1.requests.beta >= 1)) violations.push('alpha y beta debían llamar al modelo en el primer intento');
  if (!a2 || a2.status !== 'completed') violations.push(`el reintento no completó la card (${a2?.status ?? 'no ejecutado'})`);
  if (a2) {
    if (a2.requests.alpha !== 0) violations.push(`alpha recibió ${a2.requests.alpha} llamadas de modelo en el reintento`);
    if (!(a2.requests.beta >= 1)) violations.push('beta debía llamar al modelo en el reintento');
    if (!sameList(a2.reusedKeys, ['alpha'])) violations.push(`reutilizados en el reintento: ${a2.reusedKeys.join(', ') || 'ninguno'} (se esperaba alpha)`);
    if (!sameList(a2.startedKeys, ['beta'])) violations.push(`hijos iniciados en el reintento: ${a2.startedKeys.join(', ') || 'ninguno'} (se esperaba beta)`);
    if (!a2.reportKeys.length || a2.reportKeys.some(key => key !== 'beta')) violations.push('el uso del reintento debe contener solo reportes de beta');
    if (a2.reportKeys.length !== a2.requests.beta || a2.turns !== a2.requests.beta) violations.push('turnos/reportes del reintento no coinciden con las solicitudes observadas de beta');
    if (!sameList(a2.usageReusedKeys, ['alpha'])) violations.push('usage.reused debe contener solo el recibo histórico de alpha');
    if (a2.historyRuns !== 1) violations.push(`usage.history debe conservar el intento anterior (${a2.historyRuns})`);
  }
  if (alphaChildRuns !== 1) violations.push(`alpha tiene ${alphaChildRuns} intentos propios; debía conservar uno`);
  if (!final.correct) violations.push('el resultado final no satisface la aserción externa');
  if (!final.headSame || final.staged.length || !sameList(final.modified, units.map(unit => unit.file))) violations.push('HEAD, índice o archivos rastreados no coinciden con la entrega esperada');
  if (!final.integrationPassed || !final.publicationPassed) violations.push('los checks conjuntos (integración y publicación) no pasaron');
  if (fixtureErrors.length) violations.push(`errores del fixture: ${fixtureErrors.join('; ')}`);
  if (leakedEngines.length) violations.push(`procesos de motor vivos tras el cierre: ${leakedEngines.join(', ')}`);
  return violations;
}

export function rowProblems(row) {
  const problems = [];
  for (const field of METRIC_FIELDS) {
    const value = row[field];
    if (value !== null && value !== undefined && !(Number.isFinite(value) && value >= 0)) problems.push(`${field} no es null ni un número finito no negativo`);
    if (value === undefined) problems.push(`${field} ausente (debe ser null si no se observó)`);
  }
  if (row.success && !row.oracle?.passed) problems.push('éxito sin oracle aprobado');
  if (row.success && row.requests === null) problems.push('éxito sin solicitudes observadas');
  if (Number.isFinite(row.turns) && Number.isFinite(row.requests) && row.turns !== row.requests) problems.push(`turnos del motor (${row.turns}) y solicitudes del fixture (${row.requests}) difieren`);
  if (Number.isFinite(row.reads) && Number.isFinite(row.fixtureReads) && row.reads !== row.fixtureReads) problems.push(`lecturas del motor (${row.reads}) y del fixture (${row.fixtureReads}) difieren`);
  if (row.arm === 'native' && (row.childrenExecuted !== null || row.childrenReused !== null)) problems.push('native no tiene hijos: debe informar null');
  return problems;
}

export const isValid = row => row.success === true && row.oracle?.passed === true && !row.cleanupError && rowProblems(row).length === 0;

// ---------- Agregación ----------
function pairedDelta(rows, { scenario, a, b }) {
  const pairs = [];
  for (const left of rows.filter(row => row.scenario === scenario && row.arm === a && isValid(row))) {
    const right = rows.find(row => row.scenario === scenario && row.arm === b && row.repetition === left.repetition && isValid(row));
    if (right) pairs.push([left, right]);
  }
  return { pairedRepetitions: pairs.map(([left]) => left.repetition),
    delta: Object.fromEntries(METRIC_FIELDS.map(field => [field, mean(pairs.map(([left, right]) => Number.isFinite(left[field]) && Number.isFinite(right[field]) ? left[field] - right[field] : null))])) };
}

export function summarize(rows, configuration = {}) {
  const scenarios = {};
  for (const scenario of [...new Set(rows.map(row => row.scenario))]) {
    const selected = rows.filter(row => row.scenario === scenario), byArm = {};
    for (const arm of [...new Set(selected.map(row => row.arm))]) {
      const armRows = selected.filter(row => row.arm === arm), valid = armRows.filter(isValid);
      byArm[arm] = { runs: armRows.length, valid: valid.length, failed: armRows.length - valid.length,
        means: Object.fromEntries(METRIC_FIELDS.map(field => [field, mean(valid.map(row => row[field]))])) };
    }
    scenarios[scenario] = { byArm, proofs: selected.filter(row => row.retryProof).map(row => ({ repetition: row.repetition, valid: isValid(row), ...row.retryProof })) };
  }
  const comparisons = COMPARISONS.filter(item => scenarios[item.scenario]?.byArm[item.a] && scenarios[item.scenario]?.byArm[item.b])
    .map(item => ({ ...item, ...pairedDelta(rows, item) }));
  const failures = rows.filter(row => !isValid(row)).map(row => ({ scenario: row.scenario, arm: row.arm, repetition: row.repetition,
    reason: row.reason ?? null, oracleViolations: row.oracle?.violations ?? [], integrityProblems: rowProblems(row), cleanupError: row.cleanupError ?? null }));
  return { configuration, scenarios, comparisons, failures, rows };
}

const fmt = value => value === null || value === undefined ? 'n/d' : Number.isInteger(value) ? String(value) : value.toFixed(1);

export function renderReport(summary) {
  const lines = ['# Benchmark de delegación: OpenCode virgen frente a harness', '',
    'Fixture determinista, OpenCode real. Los tokens son SINTÉTICOS; este reporte no afirma ahorro monetario ni cognitivo. n/d = no observado (null), nunca cero inferido.', '',
    '## Configuración', '', '```json', JSON.stringify(summary.configuration ?? {}, null, 2), '```', ''];
  for (const [scenario, data] of Object.entries(summary.scenarios)) {
    lines.push(`## Escenario ${scenario}`, '', `| Brazo | Válidas/total | ${METRIC_FIELDS.join(' | ')} |`, `| --- | --- | ${METRIC_FIELDS.map(() => '---:').join(' | ')} |`);
    for (const [arm, item] of Object.entries(data.byArm)) lines.push(`| ${arm} | ${item.valid}/${item.runs} | ${METRIC_FIELDS.map(field => fmt(item.means[field])).join(' | ')} |`);
    lines.push('', 'Las medias usan solo repeticiones válidas (oracle aprobado e integridad de métricas correcta).', '');
    if (data.proofs.length) {
      lines.push('### Evidencia de reuso', '', '| Repetición | Válida | Llamadas de modelo de alpha en el reintento | Llamadas de beta en el reintento | Reutilizados | Tokens sintéticos únicos |', '| ---: | --- | ---: | ---: | --- | ---: |');
      for (const proof of data.proofs) lines.push(`| ${proof.repetition} | ${proof.valid} | ${fmt(proof.retryRequests?.alpha)} | ${fmt(proof.retryRequests?.beta)} | ${(proof.reusedKeys ?? []).join(', ') || 'ninguno'} | ${fmt(proof.uniqueTokensReported)} |`);
      lines.push('', 'Intentos fallidos y consumo se conservan en summary.json (`failedAttempts`, `consumption`); una entrega reutilizada no suma consumo nuevo.', '');
    }
  }
  if (summary.comparisons.length) {
    lines.push('## Deltas entre pares válidos', '', 'Delta = brazo A − brazo B, media sobre repeticiones donde ambos son válidos.', '', `| A | B | Factor | Pares | ${METRIC_FIELDS.join(' | ')} |`, `| --- | --- | --- | ---: | ${METRIC_FIELDS.map(() => '---:').join(' | ')} |`);
    for (const item of summary.comparisons) lines.push(`| ${item.a} | ${item.b} | ${item.factor} | ${item.pairedRepetitions.length} | ${METRIC_FIELDS.map(field => fmt(item.delta[field])).join(' | ')} |`);
    lines.push('');
  }
  lines.push('## Fallos', '');
  lines.push(...(summary.failures.length ? summary.failures.map(item => `- ${item.scenario}/${item.arm}, repetición ${item.repetition}: ${String(item.reason ?? 'oracle o integridad').replace(/\s+/g, ' ')}${item.oracleViolations.length ? ` | oracle: ${item.oracleViolations.join('; ')}` : ''}${item.integrityProblems.length ? ` | integridad: ${item.integrityProblems.join('; ')}` : ''}${item.cleanupError ? ` | cierre: ${item.cleanupError}` : ''}`) : ['Ningún fallo registrado.']));
  lines.push('', '## Límites', '', ...LIMITS.map(limit => `- ${limit}`), '');
  return lines.join('\n');
}

// ---------- Repositorio fixture ----------
const gitIdentity = { GIT_AUTHOR_NAME: 'Phantom benchmark', GIT_AUTHOR_EMAIL: 'benchmark@example.invalid', GIT_COMMITTER_NAME: 'Phantom benchmark', GIT_COMMITTER_EMAIL: 'benchmark@example.invalid', GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z' };
const git = (root, ...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, ...gitIdentity } }).trim();
const lines = text => text.split('\n').filter(Boolean);

async function prepareRepo(root) {
  await mkdir(path.join(root, 'docs'), { recursive: true });
  const counter = label => `import { appendFileSync } from 'node:fs';\nappendFileSync(process.env.PHANTOM_BENCH_COUNTER, ${JSON.stringify(label + '\n')});\n`;
  for (const unit of units) {
    await writeFile(path.join(root, unit.file), brokenLine(unit) + '\n');
    await writeFile(path.join(root, `${unit.key}-check.mjs`), counter(`unit:${unit.key}`) + `import assert from 'node:assert/strict';\nimport { ${unit.fn} } from './${unit.file}';\nassert.equal(${unit.fn}(), ${unit.value});\n`);
  }
  await writeFile(path.join(root, 'check.mjs'), counter('joint') + `import assert from 'node:assert/strict';\n${units.map(unit => `import { ${unit.fn} } from './${unit.file}';\n`).join('')}${units.map(unit => `assert.equal(${unit.fn}(), ${unit.value});\n`).join('')}`);
  await writeFile(path.join(root, DOC_PATH), sharedDocument());
  git(root, 'init', '--quiet'); git(root, 'add', '.'); git(root, 'commit', '-qm', 'Benchmark seed');
}

async function repoState(root) {
  return { head: git(root, 'rev-parse', 'HEAD'), staged: lines(git(root, 'diff', '--cached', '--name-only')),
    modified: lines(git(root, 'diff', '--name-only')),
    untracked: lines(git(root, 'ls-files', '--others', '--exclude-standard')), docSha: sha256(await readFile(path.join(root, DOC_PATH))) };
}

function externalCorrectness(root) {
  const source = `import assert from 'node:assert/strict';\n${units.map(unit => `import { ${unit.fn} } from './${unit.file}';\n`).join('')}${units.map(unit => `assert.equal(${unit.fn}(), ${unit.value});\n`).join('')}`;
  const env = { ...process.env }; delete env.PHANTOM_BENCH_COUNTER;
  try { execFileSync(process.execPath, ['--input-type=module', '-e', source], { cwd: root, env, encoding: 'utf8', stdio: 'pipe', timeout: 15000 }); return { correct: true }; }
  catch (error) { return { correct: false, error: error.message }; }
}

function runExternal(root, file) {
  try { return { file, passed: true, stdout: execFileSync(process.execPath, [file], { cwd: root, env: process.env, encoding: 'utf8', stdio: 'pipe', timeout: 30000 }) }; }
  catch (error) { return { file, passed: false, reason: error.message, stderr: error.stderr?.toString() }; }
}

async function counterLines(file) {
  try { return lines(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
const countLabel = (all, label) => all.filter(line => line === label).length;

// ---------- Proveedor fixture ----------
const messageText = message => typeof message.content === 'string' ? message.content : (message.content ?? []).filter(part => part.type === 'text').map(part => part.text).join('\n');

async function fixtureProvider({ root }) {
  const requests = [], errors = [], faults = new Set(), docBody = sharedDocument(), docSha = sha256(docBody);
  const state = { attempt: 1 };
  const server = createServer(async (req, res) => {
    try {
      let raw = ''; for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw), bytes = Buffer.byteLength(raw);
      const texts = body.messages.filter(message => message.role !== 'tool').map(messageText);
      const contractText = texts.find(text => text.includes('CONTRATO\n'));
      let spec = null, profile = null;
      if (contractText) {
        spec = JSON.parse(contractText.split('CONTRATO\n')[1].split('\nCONTEXTO INICIAL')[0]);
        profile = JSON.parse(contractText.split('CONTEXTO INICIAL (fuentes y hashes)\n')[1]);
      }
      const goalText = spec?.goal ?? texts.join('\n');
      const unit = units.find(item => goalText.includes(`BENCH_UNIT:${item.key}`));
      if (!unit) throw new Error('No se identificó la unidad en el objetivo');
      const workspace = spec?.workspace ?? root;
      // Contexto verificado: el coordinador entregó el cuerpo íntegro con el hash declarado.
      const delivered = profile?.delegation?.context?.sources?.some(source => source.path === DOC_PATH && source.status === 'delivered' && source.sha256 === docSha && source.text === docBody) ?? false;
      const calls = body.messages.filter(message => message.role === 'assistant').flatMap(message => message.tool_calls ?? []).map(call => call.function.name);
      const stage = !calls.length ? (delivered ? 'edit' : 'read') : calls.at(-1) === 'read' ? 'edit' : 'final';
      const promptTokens = Math.ceil(bytes / 4);
      requests.push({ unit: unit.key, stage, delivered, attempt: state.attempt, bytes, promptTokens, completionTokens: 20, firstOfUnit: !calls.length, body });
      const faulty = faults.has(unit.key);
      const delta = stage === 'read' ? { role: 'assistant', tool_calls: [{ index: 0, id: `read_${unit.key}_${requests.length}`, type: 'function', function: { name: 'read', arguments: JSON.stringify({ filePath: path.join(workspace, DOC_PATH) }) } }] }
        : stage === 'edit' ? { role: 'assistant', tool_calls: [{ index: 0, id: `edit_${unit.key}_${requests.length}`, type: 'function', function: { name: 'edit', arguments: JSON.stringify({ filePath: path.join(workspace, unit.file), oldString: brokenLine(unit), newString: fixedLine(unit, faulty ? unit.wrong : unit.value) }) } }] }
        : { role: 'assistant', content: `${unit.key}: unidad lista para verificación.` };
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const chunk = (delta, finish_reason = null, extra = {}) => `data: ${JSON.stringify({ id: `fixture-${requests.length}`, object: 'chat.completion.chunk', created: 1, model: 'fixture-model', choices: [{ index: 0, delta, finish_reason }], ...extra })}\n\n`;
      res.write(chunk(delta));
      res.write(chunk({}, stage === 'final' ? 'stop' : 'tool_calls', { usage: { prompt_tokens: promptTokens, completion_tokens: 20, total_tokens: promptTokens + 20 } }));
      res.end('data: [DONE]\n\n');
    } catch (error) { errors.push(error.message); if (!res.destroyed) { res.writeHead(500); res.end(error.message); } }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { requests, errors, faults, state,
    close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }),
    config: { provider: { fixture: { npm: '@ai-sdk/openai-compatible', name: 'Delegation benchmark fixture', options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' },
      models: { 'fixture-model': { name: 'Fixture', tool_call: true, limit: { context: 32768, output: 2048 }, cost: { input: 0, output: 0 } } } } } } };
}

const requestStats = (provider, filter = () => true) => {
  const mine = provider.requests.filter(filter);
  return { requests: mine.length, promptBytes: mine.reduce((n, r) => n + r.bytes, 0), fixtureReads: mine.filter(r => r.stage === 'read').length,
    fixtureEmittedTokens: mine.reduce((n, r) => n + r.promptTokens + r.completionTokens, 0) };
};

// ---------- Observación del harness ----------
async function collectMessages(run) {
  const directory = run?.artifacts;
  if (!directory) return [];
  let files;
  try { files = await readdir(directory); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const selected = files.includes('interrupted-messages.json') ? ['interrupted-messages.json']
    : files.filter(file => /^messages-\d+\.json$/.test(file)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0])).slice(-1);
  return selected.length ? JSON.parse(await readFile(path.join(directory, selected[0]), 'utf8')) : [];
}

async function describeAttempt(store, runId) {
  const run = store.run(runId), events = store.events(run.taskId).filter(event => event.run_id === runId), children = [];
  for (const link of run.children ?? []) {
    const task = store.task(link.taskId), childRun = task.latestRun ? store.run(task.latestRun) : null;
    const messages = link.reusedFrom ? [] : await collectMessages(childRun);
    children.push({ key: link.key, taskId: link.taskId, reused: Boolean(link.reusedFrom), status: task.status, reason: task.reason ?? null, runId: childRun?.id ?? null,
      turns: childRun?.turns ?? null, tools: childRun?.tools ?? null, enginePid: childRun?.enginePid ?? null, engineVersion: childRun?.engineVersion ?? null,
      promptBytes: childRun?.communication?.promptBytes ?? null, reads: messages.length ? (messageMetrics(messages).toolCounts.read ?? 0) : null,
      tokensReported: tokensOf(childRun?.usage?.reports) });
  }
  return { run, events, children, taskStatus: store.task(run.taskId).status };
}

const alive = pid => { if (!Number.isInteger(pid)) return false; try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; } };
const leakedOf = pids => [...new Set(pids.filter(alive))];
const harnessSpec = (root, { withContext, maxConcurrency }) => ({
  goal: 'Integrar alpha y beta', lane: 'coordinated', workspace: root, scope: units.map(unit => unit.file),
  checks: [{ name: 'alpha y beta juntos', kind: 'acceptance', argv: [process.execPath, 'check.mjs'], protect: ['check.mjs'], timeoutMs: 30000 }],
  budget: { timeoutMs: 150000, maxTurns: 12, maxTools: 12, maxRepairs: 0 },
  coordination: { maxConcurrency, ...(withContext ? { context: { sources: [{ path: DOC_PATH, sha256: sha256(sharedDocument()) }] } } : {}),
    children: units.map(unit => ({ key: unit.key, goal: goalFor(unit), scope: [unit.file],
      checks: [{ name: `Contrato ${unit.key}`, kind: 'acceptance', argv: [process.execPath, `${unit.key}-check.mjs`], protect: [`${unit.key}-check.mjs`], timeoutMs: 30000 }],
      budget: { timeoutMs: 90000, maxTurns: 6, maxTools: 6, maxRepairs: 0 } })) },
});
const nativeBudget = { timeoutMs: 90000, maxTurns: 6, maxTools: 6 };
const saveJson = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });

// ---------- Brazos ----------
async function runNativeArm(ctx) {
  const { root, dir, provider, env } = ctx, sessions = [], external = [], pids = [];
  const clock = performance.now();
  for (const unit of units) {
    let result;
    try { result = await runNative({ root, home: path.join(dir, `native-${unit.key}`), prompt: goalFor(unit), model: MODEL, budget: nativeBudget, provider: provider.config, env }); }
    catch (error) { sessions.push({ unit: unit.key, status: 'failed', reason: error.message }); continue; }
    pids.push(result.enginePid);
    const observed = result.metrics.assistantMessages > 0;
    sessions.push({ unit: unit.key, status: result.status === 'finished' && !result.budgetExceeded ? 'completed' : 'failed', reason: result.reason ?? (result.budgetExceeded ? 'Presupuesto externo superado' : null),
      engineVersion: result.engineVersion ?? null, configuration: result.configuration ?? null, enginePid: result.enginePid,
      turns: observed ? result.metrics.assistantMessages : null, tools: observed ? result.metrics.toolCalls : null, reads: observed ? (result.metrics.toolCounts.read ?? 0) : null,
      reports: result.usage?.reports ?? [], tokensReported: tokensOf(result.usage?.reports), durationMs: result.durationMs, phases: result.phases });
    external.push(runExternal(root, `${unit.key}-check.mjs`));
  }
  external.push(runExternal(root, 'check.mjs'));
  const wallMs = performance.now() - clock;
  const failed = sessions.filter(session => session.status !== 'completed');
  const stats = requestStats(provider);
  return { status: failed.length ? 'failed' : 'completed', reason: failed.map(s => `${s.unit}: ${s.reason ?? s.status}`).join('; ') || null, wallMs,
    turns: sum(sessions.map(s => s.turns ?? NaN)), tools: sum(sessions.map(s => s.tools ?? NaN)), reads: sum(sessions.map(s => s.reads ?? NaN)),
    tokensReported: sum(sessions.map(s => s.tokensReported ?? NaN)), childrenExecuted: null, childrenReused: null,
    deliveredUnits: [], externalChecksPassed: external.every(item => item.passed), leakedPids: pids,
    detail: { sessions: sessions.map(({ reports, ...rest }) => rest), external,
      native: { pure: sessions.every(s => s.configuration?.pureFlag === true), engineVersion: sessions.find(s => s.engineVersion)?.engineVersion ?? null, configuration: sessions.find(s => s.configuration)?.configuration ?? null } },
    stats };
}

async function runHarnessSharedArm(ctx, { withContext }) {
  const { root, dir, provider, env } = ctx, store = new Store(path.join(dir, 'state', 'phantom.sqlite'));
  try {
    const task = store.create(harnessSpec(root, { withContext, maxConcurrency: 2 }));
    const clock = performance.now();
    let result, reason = null;
    try { result = await execute(store, task.id, { model: MODEL, provider: provider.config, artifacts: path.join(dir, 'artifacts'), env, signal: AbortSignal.timeout(200000) }); }
    catch (error) { reason = error.message; }
    const wallMs = performance.now() - clock, runId = store.task(task.id).latestRun;
    const observed = runId ? await describeAttempt(store, runId) : null;
    const executed = observed?.children.filter(child => !child.reused) ?? [];
    const leases = store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n;
    return { status: result?.status ?? 'failed', reason: reason ?? (result?.status === 'completed' ? null : result?.reason ?? null), wallMs,
      turns: observed?.run.turns ?? null, tools: observed?.run.tools ?? null, reads: observed ? sum(executed.map(child => child.reads ?? NaN)) : null,
      tokensReported: tokensOf(observed?.run.usage?.reports), childrenExecuted: observed ? executed.length : null, childrenReused: observed ? observed.children.length - executed.length : null,
      deliveredUnits: [...new Set(provider.requests.filter(r => r.delivered).map(r => r.unit))], externalChecksPassed: true,
      leakedPids: observed?.children.map(child => child.enginePid) ?? [], leaseProblem: leases ? `${leases} leases sin liberar` : null,
      detail: { taskId: task.id, runId, children: observed?.children ?? [], engineVersion: observed?.children.find(child => child.engineVersion)?.engineVersion ?? null,
        eventTypes: observed?.events.map(event => event.type) ?? [], contextManifest: observed?.run.artifacts ? await readFile(path.join(observed.run.artifacts, 'context-manifest.json'), 'utf8').then(JSON.parse, () => null) : null },
      stats: requestStats(provider) };
  } finally { store.close(); }
}

async function runRetryArm(ctx) {
  const { root, dir, provider, env, counter } = ctx, store = new Store(path.join(dir, 'state', 'phantom.sqlite'));
  try {
    const task = store.create(harnessSpec(root, { withContext: false, maxConcurrency: 1 }));
    const options = { model: MODEL, provider: provider.config, artifacts: path.join(dir, 'artifacts'), env, signal: AbortSignal.timeout(200000) };
    provider.faults.add('beta'); provider.state.attempt = 1;
    const clock = performance.now();
    let first, second, reason = null, wall1, wall2 = null, a1, a2 = null, offset;
    try { first = await execute(store, task.id, options); } catch (error) { reason = error.message; }
    wall1 = performance.now() - clock;
    const run1 = store.task(task.id).latestRun;
    if (run1) a1 = await describeAttempt(store, run1);
    offset = (await counterLines(counter))?.length ?? 0;
    if (first?.status === 'blocked') {
      provider.faults.delete('beta'); provider.state.attempt = 2;
      const clock2 = performance.now();
      try { second = await execute(store, task.id, options); } catch (error) { reason = error.message; }
      wall2 = performance.now() - clock2;
      const run2 = store.task(task.id).latestRun;
      if (run2 && run2 !== run1) a2 = await describeAttempt(store, run2);
    }
    const all = (await counterLines(counter)) ?? [], retryChecks = all.slice(offset);
    const byKey = (attempt, key) => requestStats(provider, r => r.attempt === attempt && r.unit === key);
    const keyOf = (attempt, taskId) => attempt.children.find(child => child.taskId === taskId)?.key ?? null;
    const typed = (attempt, type) => attempt.events.filter(event => event.type === type).map(event => event.data.key);
    const describe = (attempt, number) => attempt && ({ status: attempt.taskStatus, runStatus: attempt.run.status, runId: attempt.run.id, requests: { alpha: byKey(number, 'alpha').requests, beta: byKey(number, 'beta').requests },
      childStatus: Object.fromEntries(attempt.children.map(child => [child.key, child.status])), acceptedKeys: typed(attempt, 'child.delivery_accepted'),
      reusedKeys: typed(attempt, 'child.reused'), startedKeys: typed(attempt, 'child.started'), turns: attempt.run.turns ?? null, tools: attempt.run.tools ?? null,
      reportKeys: (attempt.run.usage?.reports ?? []).map(report => keyOf(attempt, report.taskId)), reportCount: attempt.run.usage?.reports?.length ?? null,
      usageReusedKeys: (attempt.run.usage?.reused ?? []).map(item => item.key), historyRuns: attempt.run.usage?.history?.length ?? null,
      tokensReported: tokensOf(attempt.run.usage?.reports), fixtureEmittedTokens: requestStats(provider, r => r.attempt === number).fixtureEmittedTokens });
    const d1 = describe(a1, 1), d2 = describe(a2, 2);
    const alphaTask = a1?.children.find(child => child.key === 'alpha')?.taskId;
    const alphaChildRuns = alphaTask ? store.db.prepare('SELECT COUNT(*) AS n FROM runs WHERE task_id=?').get(alphaTask).n : null;
    const proof = async attempt => {
      const read = name => attempt?.run.artifacts ? readFile(path.join(attempt.run.artifacts, name), 'utf8').then(text => JSON.parse(text).passed === true, () => false) : false;
      return { integrationPassed: await read('integration-checks.json'), publicationPassed: await read('verification-0.json') };
    };
    const proofs = await proof(a2);
    const executed = [...(a1?.children ?? []), ...(a2?.children ?? [])].filter(child => !child.reused);
    const attempts = [a1, a2].filter(Boolean);
    const leases = store.db.prepare('SELECT COUNT(*) AS n FROM leases').get().n;
    const reusedReceipts = (a2?.run.usage?.reused ?? []).map(item => ({ key: item.key, turns: item.turns, tools: item.tools, tokensReported: tokensOf(item.reports), producedBy: item.producedBy }));
    const uniqueTokens = sum([d1?.tokensReported ?? NaN, ...(d2 ? [d2.tokensReported ?? NaN] : [])]);
    return { status: second?.status ?? first?.status ?? 'failed', reason: reason ?? (second?.status === 'completed' ? null : (second ?? first)?.reason ?? null), wallMs: performance.now() - clock,
      turns: attempts.length ? sum(attempts.map(a => a.run.turns ?? NaN)) : null, tools: attempts.length ? sum(attempts.map(a => a.run.tools ?? NaN)) : null,
      reads: attempts.length ? sum(executed.map(child => child.reads ?? NaN)) : null, tokensReported: uniqueTokens,
      childrenExecuted: attempts.length ? executed.length : null, childrenReused: attempts.length ? attempts.flatMap(a => a.children).filter(child => child.reused).length : null,
      deliveredUnits: [], externalChecksPassed: true, leakedPids: attempts.flatMap(a => a.children.map(child => child.enginePid)), leaseProblem: leases ? `${leases} leases sin liberar` : null,
      retry: { d1, d2, alphaChildRuns, proofs, wall: [wall1, wall2], retryChecks: { total: retryChecks.length, joint: countLabel(retryChecks, 'joint'), alpha: countLabel(retryChecks, 'unit:alpha'), beta: countLabel(retryChecks, 'unit:beta') },
        failedAttempts: [d1 && d1.status !== 'completed' ? { attempt: 1, status: d1.status, failedUnits: Object.entries(d1.childStatus).filter(([, status]) => status !== 'completed').map(([key]) => key),
          reason: a1.children.find(child => child.status !== 'completed')?.reason ?? null, requests: d1.requests, tokensReported: d1.tokensReported } : null].filter(Boolean),
        consumption: { attempts: [d1, d2].filter(Boolean).map((d, i) => ({ attempt: i + 1, requests: d.requests, tokensReported: d.tokensReported, fixtureEmittedTokens: d.fixtureEmittedTokens })), reusedReceipts, uniqueTokensReported: uniqueTokens,
          note: 'uniqueTokensReported suma solo el consumo de cada intento; los recibos reutilizados son historia de un intento anterior y no se vuelven a sumar.' } },
      detail: { engineVersion: a1?.children.find(child => child.engineVersion)?.engineVersion ?? null, children: attempts.map(a => a.children) },
      stats: requestStats(provider) };
  } finally { store.close(); }
}

// ---------- Fila por brazo/repetición ----------
async function runArm({ scenario, arm, repetition, out }) {
  const dir = path.join(out, 'raw', scenario, `rep-${repetition}-${arm}`), root = path.join(dir, 'workspace'), counter = path.join(dir, 'counter.txt');
  const row = { scenario, arm, repetition, dir, status: 'failed', success: false, reason: null, oracle: { passed: false, violations: [] }, cleanupError: null,
    wallMs: null, requests: null, turns: null, tools: null, reads: null, fixtureReads: null, promptBytes: null, tokensReported: null, checkExecutions: null, childrenExecuted: null, childrenReused: null };
  const saved = process.env.PHANTOM_BENCH_COUNTER;
  let provider;
  try {
    await mkdir(dir, { recursive: true });
    await prepareRepo(root); await writeFile(counter, '');
    process.env.PHANTOM_BENCH_COUNTER = counter;
    const before = await repoState(root);
    provider = await fixtureProvider({ root });
    const ctx = { root, dir, provider, counter, env: { OPENCODE_DISABLE_MODELS_FETCH: '1' } };
    const observed = arm === 'native' ? await runNativeArm(ctx) : arm === 'harness-retry' ? await runRetryArm(ctx) : await runHarnessSharedArm(ctx, { withContext: arm === 'harness-context' });
    const all = (await counterLines(counter)) ?? [];
    Object.assign(row, { status: observed.status, reason: observed.reason, wallMs: observed.wallMs, turns: observed.turns, tools: observed.tools, reads: observed.reads, tokensReported: observed.tokensReported,
      childrenExecuted: observed.childrenExecuted, childrenReused: observed.childrenReused, requests: observed.stats.requests, promptBytes: observed.stats.promptBytes, fixtureReads: observed.stats.fixtureReads,
      fixtureEmittedTokens: observed.stats.fixtureEmittedTokens, checkExecutions: all.length,
      checkLabels: { joint: countLabel(all, 'joint'), alpha: countLabel(all, 'unit:alpha'), beta: countLabel(all, 'unit:beta') },
      firstRequestBytes: Object.fromEntries(units.map(unit => [unit.key, provider.requests.find(r => r.unit === unit.key)?.bytes ?? null])), detail: observed.detail });
    const after = await repoState(root), correctness = externalCorrectness(root);
    row.untracked = after.untracked;
    const leaked = leakedOf(observed.leakedPids), fixtureErrors = provider.errors;
    if (observed.leaseProblem) row.cleanupError = observed.leaseProblem;
    if (arm === 'harness-retry') {
      const { d1, d2, alphaChildRuns, proofs, retryChecks } = observed.retry;
      row.retryProof = { retryRequests: d2?.requests ?? null, reusedKeys: d2?.reusedKeys ?? [], uniqueTokensReported: observed.retry.consumption.uniqueTokensReported,
        failedAttempts: observed.retry.failedAttempts, consumption: observed.retry.consumption, retryChecks, alphaChildRuns };
      row.retry = observed.retry;
      row.oracle.violations = d1 ? evaluateRetryOracle({ attempt1: d1, attempt2: d2, alphaChildRuns,
        final: { correct: correctness.correct, headSame: after.head === before.head, staged: after.staged, modified: after.modified, ...proofs }, fixtureErrors, leakedEngines: leaked.map(String) })
        : ['no se obtuvo el primer intento'];
    } else {
      row.oracle.violations = evaluateSharedOracle({ status: observed.status, reason: observed.reason, correct: correctness.correct, before, after, deliveredUnits: observed.deliveredUnits,
        expectContext: arm === 'harness-context', fixtureErrors, leakedEngines: leaked.map(String), externalChecksPassed: observed.externalChecksPassed });
    }
    row.oracle.passed = row.oracle.violations.length === 0;
    row.success = observed.status === 'completed' && row.oracle.passed;
    if (!row.success && !row.reason) row.reason = row.oracle.violations.join('; ') || 'ejecución fallida';
    await saveJson(path.join(dir, 'fixture-requests.json'), provider.requests);
  } catch (error) { row.reason = error.stack ?? error.message; }
  finally {
    try { await provider?.close(); } catch (error) { row.cleanupError = [row.cleanupError, `proveedor: ${error.message}`].filter(Boolean).join('; '); }
    if (saved === undefined) delete process.env.PHANTOM_BENCH_COUNTER; else process.env.PHANTOM_BENCH_COUNTER = saved;
  }
  const { detail, retry, ...stored } = row;
  await saveJson(path.join(dir, 'row.json'), { ...stored, detail, retry });
  return row;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const out = options.out ? path.resolve(options.out) : await mkdtemp(path.join(tmpdir(), 'phantom-delegation-benchmark-'));
  assertOutsideProject(out);
  await mkdir(out, { recursive: true });
  if ((await readdir(out)).length) throw new Error('--out debe ser un directorio vacío');
  const rows = [], configuration = { mode: 'fixture', model: MODEL, node: process.version, repetitions: options.repetitions, scenarios: options.scenarios, out, order: {}, engines: {}, note: 'Tokens SINTÉTICOS del fixture; sin factura ni ahorro monetario.' };
  try {
    for (const scenario of options.scenarios) {
      configuration.order[scenario] = [];
      for (let repetition = 1; repetition <= options.repetitions; repetition++) {
        const order = rotate(SCENARIOS[scenario], repetition);
        configuration.order[scenario].push(order);
        for (const arm of order) {
          const row = await runArm({ scenario, arm, repetition, out });
          rows.push(row);
          if (arm === 'native' && row.detail?.native) configuration.engines.native = { ...row.detail.native };
          else if (row.detail?.engineVersion) configuration.engines.harness = row.detail.engineVersion;
          console.log(JSON.stringify({ scenario, arm, repetition, status: row.status, success: row.success, valid: isValid(row), wallMs: row.wallMs, requests: row.requests, turns: row.turns, tools: row.tools, reads: row.reads, promptBytes: row.promptBytes,
            tokensReportedSynthetic: row.tokensReported, checkExecutions: row.checkExecutions, childrenExecuted: row.childrenExecuted, childrenReused: row.childrenReused, reason: row.reason, violations: row.oracle.violations, problems: rowProblems(row), cleanupError: row.cleanupError }));
        }
      }
    }
  } finally {
    const summary = summarize(rows, configuration);
    await saveJson(path.join(out, 'summary.json'), summary);
    await writeFile(path.join(out, 'report.md'), renderReport(summary));
    console.log(JSON.stringify({ evidence: out, summary: { ...summary, rows: undefined } }, null, 2));
    if (summary.failures.length || rows.length === 0) process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.stack); process.exitCode = 1; });
}
