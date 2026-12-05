import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Store } from '../src/store.mjs';
import { execute } from '../src/runtime.mjs';
import { registerLive } from '../src/live.mjs';
import { fakeClaude, fakeFix } from '../test/helpers.mjs';

const broken = 'export const sum = (a, b) => a - b;\n', fixed = 'export const sum = (a, b) => a + b;\n';
const checkSource = "import assert from 'node:assert/strict';\nimport { sum } from './sum.mjs';\nassert.equal(sum(2, 3), 5);\n";
const goal = 'Corregir sum para sumar ambos números';

export function parseArgs(argv) {
  const options = { repetitions: 5, json: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') options.json = true;
    else if (argv[i] === '--repetitions') {
      const value = argv[++i];
      if (!/^\d+$/.test(value ?? '') || !Number.isSafeInteger(Number(value)) || Number(value) < 1) throw new Error('Valor inválido para repetitions');
      options.repetitions = Number(value);
    } else throw new Error('Flag desconocido o valor ausente');
  }
  return options;
}

const git = (root, ...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
const check = { name: 'suma', argv: [process.execPath, 'check.mjs'], protect: ['check.mjs'] };

async function prepare(home) {
  const root = path.join(home, 'repo'); await mkdir(root);
  git(root, 'init', '--quiet');
  git(root, 'config', 'user.name', 'Phantom benchmark'); git(root, 'config', 'user.email', 'benchmark@example.invalid');
  await writeFile(path.join(root, 'sum.mjs'), broken);
  await writeFile(path.join(root, 'check.mjs'), checkSource);
  await writeFile(path.join(root, 'phantom.policy.json'), JSON.stringify({ judgeRequired: [], live: { paths: ['sum.mjs'], checks: [check] } }));
  git(root, 'add', '.'); git(root, 'commit', '-qm', 'base');
  return root;
}

async function runArm(arm) {
  const home = await mkdtemp(path.join(tmpdir(), `phantom-bench-live-${arm}-`));
  const store = new Store(path.join(home, 'state', 'phantom.sqlite'));
  try {
    const root = await prepare(home);
    if (arm === 'live') await writeFile(path.join(root, 'sum.mjs'), fixed);
    const start = performance.now();
    let task;
    if (arm === 'live') task = await registerLive(store, { goal, workspace: root, artifacts: path.join(home, 'artifacts') });
    else {
      const created = store.create({ goal, lane: 'direct', workspace: root, scope: ['sum.mjs'], checks: [check], budget: { timeoutMs: 60000, maxTurns: 4, maxTools: 6, maxRepairs: 0 } });
      await execute(store, created.id, fakeClaude({ home }, [fakeFix]));
      task = store.task(created.id);
    }
    const wallMs = performance.now() - start;
    const run = store.run(task.latestRun);
    return { arm, status: task.status, reason: task.reason, wallMs, modelCalls: run.turns ?? 0, content: await readFile(path.join(root, 'sum.mjs'), 'utf8') };
  } finally { store.close(); await rm(home, { recursive: true, force: true }); }
}

const median = values => { const s = [...values].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export async function benchmark({ repetitions }) {
  const rows = { live: [], direct: [] };
  for (let n = 0; n < repetitions; n++) {
    const order = n % 2 ? ['direct', 'live'] : ['live', 'direct'];
    const pair = {};
    for (const arm of order) pair[arm] = await runArm(arm);
    for (const arm of order) {
      if (pair[arm].status !== 'completed') throw new Error(`Repetición ${n + 1}: ${arm} terminó ${pair[arm].status}: ${pair[arm].reason}`);
      if (pair[arm].content !== fixed) throw new Error(`Repetición ${n + 1}: contenido final inesperado en ${arm}`);
      rows[arm].push(pair[arm]);
    }
  }
  const arms = Object.fromEntries(Object.entries(rows).map(([arm, list]) => {
    const times = list.map(row => row.wallMs);
    return [arm, { completed: list.length, medianMs: median(times), minMs: Math.min(...times), maxMs: Math.max(...times), modelCalls: list.reduce((n, row) => n + row.modelCalls, 0), samplesMs: times }];
  }));
  return { repetitions, sameContent: true, arms };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const result = await benchmark(options);
  if (options.json) { console.log(JSON.stringify(result, null, 2)); return; }
  console.log(`Benchmark live vs direct (${result.repetitions} repeticiones, motor falso)`);
  for (const [arm, item] of Object.entries(result.arms))
    console.log(`${arm}: mediana ${item.medianMs.toFixed(1)} ms, mín ${item.minMs.toFixed(1)} ms, máx ${item.maxMs.toFixed(1)} ms, llamadas a modelo ${item.modelCalls}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.stack); process.exitCode = 1; });
}
