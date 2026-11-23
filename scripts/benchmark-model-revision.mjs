import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runNative, messageMetrics } from '../evaluations/efficiency/native.mjs';
import { execute } from '../src/runtime.mjs';
import { Store } from '../src/store.mjs';
import { contract } from '../src/contract.mjs';
import { check } from '../src/checks.mjs';
import { spentTokens } from '../src/opencode.mjs';
import { changes, hash, snapshot } from '../src/workspace.mjs';

const model = 'openai/gpt-6.1-sol', variant = 'medium';
const budget = { timeoutMs: 90000, maxTurns: 8, maxTools: 16, maxTokens: 40000, maxRepairs: 0 };
const goal = 'Corregir sum.mjs para que sum(a, b) sume ambos números. Modifica solo sum.mjs; conserva su exportación y los tests. No ejecutes checks ni shell ni delegues ni hagas commits; el controlador verifica.';
const files = {
  'sum.mjs': 'export const sum = (a, b) => a - b;\n',
  'sum.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { sum } from './sum.mjs';
test('cero', () => assert.equal(sum(0, 0), 0));
test('positivos', () => assert.equal(sum(2, 3), 5));
test('signos y decimales', () => {
  assert.equal(sum(-2, 3), 1);
  assert.equal(sum(4, -7), -3);
  assert.equal(sum(0.5, 0.25), 0.75);
});
`,
  'phantom.policy.json': JSON.stringify({ judgeRequired: [], engines: ['openai'] }) + '\n',
};
const checks = [{ name: 'suma', argv: [process.execPath, '--test', 'sum.test.mjs'], protect: ['sum.test.mjs'], timeoutMs: 10000, minPassedTests: 3 }];
const save = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
const limits = [
  'Un ensayo por brazo y un fixture pequeño: no acredita significancia estadística ni mejora general.',
  'No mide latencia de revise: la revisión del brazo harness se prepara antes del reloj.',
  'Orden fijo native → harness; calentamiento y caché del proveedor no están controlados.',
  'Ambos brazos usan el mismo fixture, objetivo, checks, modelo y variante; el harness ejecuta un contrato migrado de claude-code/sonnet.',
  'Tokens según spentTokens del runtime. El baseline observa herramientas/turnos por polling y valida tokens al finalizar; cualquier exceso o dato ausente falla, sin reserva de cuota del proveedor.',
  'Wall incluye motor, cierre y verificación externa; excluye preparación. Harness incluye checks iniciales y finales.',
];

async function runArm(arm, home) {
  const root = path.join(home, 'workspace');
  await mkdir(root, { recursive: true });
  execFileSync('git', ['init', '--quiet', root], { stdio: 'pipe' });
  for (const [file, text] of Object.entries(files)) await writeFile(path.join(root, file), text);
  const spec = contract({ goal, lane: 'direct', workspace: root, scope: ['sum.mjs'], checks, model, variant, budget });
  const before = await snapshot(root);
  await save(path.join(home, 'contract.json'), spec);
  await save(path.join(home, 'before.json'), before);
  let store, task, clock;
  const row = { arm, home, status: 'failed', reason: null };
  try {
    if (arm === 'harness') {
      store = new Store(path.join(home, 'phantom.sqlite'));
      task = store.create({ ...spec, model: 'claude-code/sonnet', variant: 'high' });
      const original = task;
      task = await store.revise(original.id, spec, { expectedRevision: 1, reason: 'Benchmark de contrato migrado a GPT' });
      assert.equal(task.id, original.id);
      assert.deepEqual(task.contract, spec);
      assert.equal(task.contractRevision, 2);
      await save(path.join(home, 'revision.json'), { before: original, after: task });
    }
    clock = performance.now();
    const signal = AbortSignal.timeout(budget.timeoutMs);
    let messages;
    if (arm === 'native') {
      const result = await runNative({ root, home: path.join(home, 'native'),
        prompt: `${goal}\nCONTRATO\n${JSON.stringify(spec)}`, model, variant, budget, signal });
      assert.equal(result.status, 'finished', result.reason ?? 'OpenCode no completó');
      assert.equal(result.budgetExceeded, false, 'Presupuesto nativo excedido');
      messages = JSON.parse(await readFile(path.join(home, 'native', 'messages.json'), 'utf8'));
    } else {
      const result = await execute(store, task.id, { artifacts: path.join(home, 'artifacts'), signal,
        env: { OPENCODE_DB: path.join(home, 'engine.sqlite') } });
      assert.equal(result.status, 'completed', result.reason ?? 'Harness no completó');
      const run = store.run(result.latestRun);
      assert.equal(run.contractRevision, 2);
      assert.equal(run.requestedModel, model);
      assert.equal(run.requestedVariant, variant);
      assert.ok(run.turns <= budget.maxTurns && run.tools <= budget.maxTools, 'Presupuesto del gate excedido');
      messages = JSON.parse(await readFile(path.join(run.artifacts, 'messages-0.json'), 'utf8'));
    }
    row.metrics = messageMetrics(messages);
    row.tokens = spentTokens(messages);
    row.turns = row.metrics.assistantMessages; row.tools = row.metrics.toolCalls;
    assert.deepEqual(row.metrics.observedModels, [model], 'Modelo observado distinto');
    assert.deepEqual(row.metrics.observedVariants, [variant], 'Variante observada distinta');
    assert.ok(row.turns > 0 && row.turns <= budget.maxTurns && row.tools <= budget.maxTools, 'Presupuesto observado excedido');
    assert.ok(Number.isSafeInteger(row.tokens) && row.tokens >= 0 && row.tokens <= budget.maxTokens, 'Tokens ausentes o presupuesto excedido');
    const edited = await snapshot(root);
    assert.deepEqual(changes(before, edited), ['sum.mjs'], 'Cambio fuera del fixture autorizado');
    assert.equal(edited.revision, before.revision, 'HEAD cambió');
    assert.equal(edited.index, before.index, 'Índice cambió');
    row.verification = [];
    for (const item of spec.checks) row.verification.push(await check(root, item, signal));
    await save(path.join(home, 'external-verification.json'), row.verification);
    assert.ok(row.verification.every(item => item.passed), 'Checks externos fallidos');
    const final = await snapshot(root);
    await save(path.join(home, 'after.json'), final);
    assert.equal(final.hash, edited.hash, 'Checks modificaron el fixture');
    signal.throwIfAborted();
    row.status = 'completed';
  } catch (error) { row.reason = error.stack ?? String(error); }
  finally {
    if (clock !== undefined) {
      row.wallMs = performance.now() - clock;
      if (row.wallMs > budget.timeoutMs) { row.status = 'failed'; row.reason ??= 'Presupuesto de tiempo excedido'; }
    }
    if (store && task) {
      const current = store.task(task.id);
      await save(path.join(home, 'harness.json'), { task: current, run: current.latestRun ? store.run(current.latestRun) : null, events: store.events(task.id) });
    }
    store?.close();
    await save(path.join(home, 'result.json'), row);
  }
  return row;
}

async function main() {
  if (process.argv.length !== 2) throw new Error('Este benchmark usa configuración fija y no admite argumentos');
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) {
    if (process.env[key]) throw new Error(`Entorno Git externo no admitido: ${key}`);
  }
  const project = await realpath(fileURLToPath(new URL('..', import.meta.url)));
  const temporary = await realpath('/tmp'), relative = path.relative(project, temporary);
  assert.ok(relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative), 'El almacenamiento temporal debe estar fuera del repo');
  const out = await mkdtemp(path.join(temporary, 'phantom-model-revision-'));
  console.log(JSON.stringify({ evidence: out, model, variant, budget }));
  const sources = {};
  for (const file of ['scripts/benchmark-model-revision.mjs', 'evaluations/efficiency/native.mjs', 'src/runtime.mjs', 'src/store.mjs', 'src/contract.mjs', 'src/policy.mjs']) sources[file] = hash(await readFile(path.join(project, file)));
  const configuration = { model, variant, budget, repetitions: 1, order: ['native', 'harness'], node: process.version,
    goal, checks, fixture: files, fixtureHash: hash(JSON.stringify(files)), sources, limits };
  await save(path.join(out, 'configuration.json'), configuration);
  const rows = [];
  for (const arm of configuration.order) {
    try { rows.push(await runArm(arm, path.join(out, arm))); }
    catch (error) { rows.push({ arm, status: 'failed', reason: error.stack ?? String(error) }); }
    console.log(JSON.stringify(rows.at(-1)));
  }
  const passed = rows.every(row => row.status === 'completed');
  const delta = passed ? { wallMs: rows[1].wallMs - rows[0].wallMs, tokens: rows[1].tokens - rows[0].tokens,
    turns: rows[1].turns - rows[0].turns, tools: rows[1].tools - rows[0].tools } : null;
  await save(path.join(out, 'summary.json'), { passed, configuration, rows, harnessMinusNative: delta });
  await writeFile(path.join(out, 'report.md'), ['# Model revision: OpenCode limpio frente a harness', '',
    '| Brazo | Estado | Wall ms | Tokens | Turnos | Herramientas |', '| --- | --- | ---: | ---: | ---: | ---: |',
    ...rows.map(row => `| ${row.arm} | ${row.status} | ${row.wallMs ?? 'n/d'} | ${row.tokens ?? 'n/d'} | ${row.turns ?? 'n/d'} | ${row.tools ?? 'n/d'} |`),
    '', 'Delta harness − native (solo si ambos completaron):', '```json', JSON.stringify(delta, null, 2), '```', '',
    '## Límites', ...limits.map(text => `- ${text}`), '', '## Fallos',
    ...rows.filter(row => row.status !== 'completed').map(row => `- ${row.arm}: ${row.reason}`), ''].join('\n'), { mode: 0o600 });
  console.log(JSON.stringify({ passed, evidence: path.join(out, 'summary.json'), harnessMinusNative: delta }));
  if (!passed) process.exitCode = 1;
}

main().catch(error => { console.error(error.stack ?? error); process.exitCode = 1; });
