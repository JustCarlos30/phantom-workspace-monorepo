import { readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { snapshot, hash } from '../src/workspace.mjs';

const project = fileURLToPath(new URL('..', import.meta.url));
const home = process.argv[2] && path.resolve(process.argv[2]);
if (!home) throw new Error('Uso: audit-comparison.mjs RUTA_COMPARACION');
const load = async file => JSON.parse(await readFile(file, 'utf8'));
const matrix = await load(path.join(home, 'comparison.json'));
if (matrix.status !== 'finished') throw new Error('Espera a que terminen las cuatro ejecuciones');
const criteria = path.join(project, 'evaluations/catalog/posthoc-robustness.test.mjs');
const criteriaHash = hash(await readFile(criteria));
const rows = [];

for (const trial of matrix.trials) {
  const meta = await load(path.join(trial.evaluation, 'evaluation.json'));
  const before = await snapshot(meta.root);
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', criteria], {
    cwd: meta.root, env: { ...process.env, PHANTOM_EVAL_REPO: meta.root },
    encoding: 'utf8', timeout: 20000, maxBuffer: 2 * 1024 * 1024,
  });
  const after = await snapshot(meta.root);
  await writeFile(path.join(trial.evaluation, 'posthoc.tap'), result.stdout ?? '', { mode: 0o600 });
  await writeFile(path.join(trial.evaluation, 'posthoc.stderr'), result.stderr ?? '', { mode: 0o600 });
  const row = {
    model: trial.model, passed: result.status === 0, exitCode: result.status, error: result.error?.message ?? null,
    tests: Number(result.stdout?.match(/# tests (\d+)/)?.[1] ?? 0), passes: Number(result.stdout?.match(/# pass (\d+)/)?.[1] ?? 0),
    failures: [...(result.stdout ?? '').matchAll(/^not ok \d+ - (.+)$/gm)].map(m => m[1]),
    artifactUnchanged: before.hash === after.hash, snapshot: after.hash, evaluation: trial.evaluation,
  };
  rows.push(row);
}

if (hash(await readFile(criteria)) !== criteriaHash) throw new Error('Los criterios cambiaron durante la auditoría');
const report = {
  at: new Date().toISOString(), phase: 'posthoc', criteria, criteriaHash,
  origin: 'Four additional contract checks defined after reviewing Luna, applied equally to all four original outputs. Not part of the original 23 checks or model feedback.',
  rows,
};
await writeFile(path.join(home, 'posthoc.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify(report, null, 2));
