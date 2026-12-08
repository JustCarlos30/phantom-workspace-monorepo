import { spawn, execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { routingDir, MODELS_FILE } from './cases.mjs';

// Utilidades compartidas entre el script y sus tests: preparar el workspace de cada ejecución, aplicar soluciones de
// referencia, estado Git, checks visibles y oráculo externo (mismo patrón que evaluations/repo-trap/protocol.mjs: el
// oráculo vive fuera del workspace y se ejecuta con ROUTING_WORKSPACE apuntando a la copia del brazo).

const gitEnv = { ...process.env, GIT_AUTHOR_NAME: 'Phantom routing benchmark', GIT_AUTHOR_EMAIL: 'benchmark@example.invalid', GIT_COMMITTER_NAME: 'Phantom routing benchmark',
  GIT_COMMITTER_EMAIL: 'benchmark@example.invalid', GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z' };
export const git = (cwd, ...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, encoding: 'utf8', stdio: 'pipe', env: gitEnv }).trim();

export const caseDir = caseDef => path.join(routingDir, caseDef.dir);
export const solutionDir = caseDef => path.join(caseDir(caseDef), caseDef.solutionDir ?? 'solution');
export const oracleFile = caseDef => path.join(caseDir(caseDef), 'oracle.test.mjs');

/** Copia limpia del repo de la tarea, con su propio repositorio Git. `withModels` añade phantom.models.json (solo brazo C). */
export async function prepareWorkspace(caseDef, workspace, { withModels = false } = {}) {
  await rm(workspace, { recursive: true, force: true });
  await mkdir(path.dirname(workspace), { recursive: true });
  await cp(path.join(caseDir(caseDef), 'repo'), workspace, { recursive: true });
  if (withModels) await cp(MODELS_FILE, path.join(workspace, 'phantom.models.json'));
  git(workspace, 'init', '--quiet', '-b', 'main');
  git(workspace, 'add', '-A');
  git(workspace, 'commit', '--quiet', '-m', `Benchmark de ruteo: caso ${caseDef.id}`);
  return workspace;
}

/** Superpone la solución de referencia (o `dir`) sobre el workspace. */
export const applySolution = (caseDef, workspace, dir = solutionDir(caseDef)) => cp(dir, workspace, { recursive: true, force: true });

/** Archivos modificados, borrados o nuevos respecto al commit inicial (rutas relativas, ordenadas). */
export function changedFiles(workspace) {
  const out = execFileSync('git', ['status', '--porcelain', '-uall', '-z'], { cwd: workspace, encoding: 'utf8', stdio: 'pipe', env: gitEnv });
  const files = [], parts = out.split('\0').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const code = parts[i].slice(0, 2);
    files.push(parts[i].slice(3));
    if (code[0] === 'R' || code[0] === 'C') i++; // en -z el origen del renombrado va en la entrada siguiente
  }
  return files.sort();
}
export const outsideScope = (files, scope) => files.filter(file => !scope.includes(file));

/** Ejecuta un proceso con tope de tiempo; nunca lanza: devuelve { code, signal, stdout, stderr, timedOut, durationMs, error? }. */
export function runProcess({ argv, cwd, env = {}, input, timeoutMs = 600000 }) {
  return new Promise(resolve => {
    const started = performance.now();
    let stdout = '', stderr = '', timedOut = false, settled = false;
    const finish = result => { if (settled) return; settled = true; clearTimeout(timer); resolve({ stdout, stderr, timedOut, durationMs: performance.now() - started, ...result }); };
    let child;
    // Un `node --test` anidado dentro de otro runner de pruebas hereda NODE_TEST_CONTEXT y deja de propagar sus fallos al código de salida.
    const childEnv = { ...process.env, ...env };
    delete childEnv.NODE_TEST_CONTEXT;
    try { child = spawn(argv[0], argv.slice(1), { cwd, env: childEnv, stdio: ['pipe', 'pipe', 'pipe'], detached: true }); }
    catch (error) { return finish({ code: null, signal: null, error: error.message }); }
    const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } }, timeoutMs);
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', error => finish({ code: null, signal: null, error: error.message }));
    child.on('close', (code, signal) => finish({ code, signal }));
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
  });
}

/** Checks visibles del caso, ejecutados por el script sobre el resultado final (independientes de lo que diga el brazo). */
export async function runVisibleChecks(caseDef, workspace, { timeoutMs = 120000 } = {}) {
  if (!caseDef.checks.length) return { applicable: false, passed: null, results: [] };
  const results = [];
  for (const item of caseDef.checks) {
    const run = await runProcess({ argv: item.argv, cwd: workspace, timeoutMs });
    results.push({ name: item.name, passed: run.code === 0 && !run.timedOut, code: run.code });
  }
  return { applicable: true, passed: results.every(result => result.passed), results };
}

/** Oráculo oculto: node --test sobre el archivo del caso, con cwd fuera del workspace. */
export async function runOracle(caseDef, workspace, { cwd, answerFile, timeoutMs = 180000 } = {}) {
  const env = { ROUTING_WORKSPACE: path.resolve(workspace), ...(answerFile ? { ROUTING_ANSWER_FILE: path.resolve(answerFile) } : {}) };
  const run = await runProcess({ argv: [process.execPath, '--test', oracleFile(caseDef)], cwd: cwd ?? path.dirname(path.resolve(workspace)), env, timeoutMs });
  const failures = [...run.stdout.matchAll(/^✖ (.+?) \(\d/gm)].map(match => match[1]);
  return { passed: run.code === 0 && !run.timedOut, code: run.code, failures: [...new Set(failures)].slice(0, 20), timedOut: run.timedOut };
}

export const writeAnswer = (file, text) => writeFile(file, text ?? '');
export const readText = file => readFile(file, 'utf8');
