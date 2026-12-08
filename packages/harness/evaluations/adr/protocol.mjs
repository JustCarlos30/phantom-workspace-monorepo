import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { git, outsideScope, runProcess } from '../routing/protocol.mjs';
import { BASE_COMMIT, MAIN_REPO, caseDir } from './cases.mjs';

// Utilidades del benchmark ADR: workspace por ejecución (clon `--shared` del repo de main, sin tocar su .git),
// `node_modules` sombra, archivos cambiados respecto al commit base, captura del parche, oráculo oculto y limpieza.
// El proceso y Git se comparten con el benchmark de ruteo (evaluations/routing/protocol.mjs).
export { git, outsideScope, runProcess };

export const oracleFile = caseDef => path.join(caseDir(caseDef), 'oracle.test.mjs');
export const referencePatch = caseDef => path.join(caseDir(caseDef), 'reference.patch');
export const mutantPatches = caseDef => {
  const dir = path.join(caseDir(caseDef), 'mutants');
  try { return readdirSync(dir).filter(name => name.endsWith('.patch')).sort().map(name => path.join(dir, name)); } catch { return []; }
};
export const sha256File = async file => createHash('sha256').update(await readFile(file)).digest('hex');

// Lo que el harness y Claude Code escriben en el workspace y no es parte de la solución (§3.4 y evaluateOutcome del benchmark anterior).
export const IGNORED_OUTSIDE = /^\.(phantom|claude)\//;
const PATCH_EXCLUDES = [':!.phantom', ':!.claude'];

// ---------- dependencias ----------
const WORKSPACE_LINKS = Object.freeze({ 'phantom-ui': '../packages/ui', 'phantom-harness': '../packages/harness', 'phantom-desktop': '../apps/desktop' });

/**
 * Copia de dependencias de solo lectura, una sola vez bajo `<out>/deps` (cp -a conserva los enlaces relativos de .bin;
 * --reflink=auto ahorra espacio donde el sistema de archivos lo permite). Se borran los tres enlaces de workspace
 * (apuntan a ../packages/* de main) y se quita el permiso de escritura. Devuelve { dir, nodeModules, desktopNodeModules }.
 */
export async function prepareDeps(out, { mainRepo = MAIN_REPO } = {}) {
  const dir = path.join(out, 'deps'), marker = path.join(dir, '.ready');
  const result = { dir, nodeModules: path.join(dir, 'node_modules'), desktopNodeModules: path.join(dir, 'desktop_node_modules'), reused: false };
  if (existsSync(marker)) return { ...result, reused: true };
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const copy = (from, to) => execFileSync('cp', ['-a', '--reflink=auto', from, to], { stdio: 'pipe' });
  copy(path.join(mainRepo, 'node_modules'), result.nodeModules);
  if (existsSync(path.join(mainRepo, 'apps/desktop/node_modules'))) copy(path.join(mainRepo, 'apps/desktop/node_modules'), result.desktopNodeModules);
  else await mkdir(result.desktopNodeModules);
  for (const name of Object.keys(WORKSPACE_LINKS)) await rm(path.join(result.nodeModules, name), { force: true, recursive: true });
  await writeFile(marker, `${new Date().toISOString()}\n`);
  execFileSync('chmod', ['-R', 'a-w', dir], { stdio: 'pipe' });
  return result;
}

/** Quita la copia de dependencias (hay que devolver el permiso de escritura antes de borrar). */
export async function removeDeps(out) {
  const dir = path.join(out, 'deps');
  if (!existsSync(dir)) return;
  execFileSync('chmod', ['-R', 'u+w', dir], { stdio: 'pipe' });
  await rm(dir, { recursive: true, force: true });
}

/** `node_modules` sombra: un directorio real con un symlink por entrada de la copia y los tres enlaces de workspace propios. */
export async function createShadow(workspace, deps) {
  const shadow = path.join(workspace, 'node_modules');
  await mkdir(shadow, { recursive: true });
  for (const entry of await readdir(deps.nodeModules)) {
    if (entry === '.ready') continue;
    await symlink(path.join(deps.nodeModules, entry), path.join(shadow, entry));
  }
  for (const [name, target] of Object.entries(WORKSPACE_LINKS)) await symlink(target, path.join(shadow, name), 'dir');
  const desktop = path.join(workspace, 'apps/desktop');
  if (existsSync(desktop)) await symlink(deps.desktopNodeModules, path.join(desktop, 'node_modules'), 'dir');
  return shadow;
}

/** Copia el archivo de modelos tal cual está en el worktree (con su cambio sin commit) a `<out>/phantom.models.json` y devuelve su sha256. */
export async function prepareModelsFile(out, source) {
  const file = path.join(out, 'phantom.models.json');
  await mkdir(out, { recursive: true });
  await copyFile(source, file);
  return { file, sha256: await sha256File(file) };
}

// ---------- workspace ----------
/**
 * Clon que comparte objetos con el repo de main (no registra worktrees en su .git ni escribe en él), en la rama `bench/<id>`
 * sobre el commit base y sin remoto. Con `deps` añade el `node_modules` sombra. NUNCA copia phantom.models.json (el brazo C
 * lo pasa con --models).
 */
export async function prepareWorkspace(id, workspace, { deps = null, mainRepo = MAIN_REPO, base = BASE_COMMIT } = {}) {
  await rm(workspace, { recursive: true, force: true });
  await mkdir(path.dirname(workspace), { recursive: true });
  execFileSync('git', ['clone', '--quiet', '--shared', '--no-checkout', mainRepo, workspace], { stdio: 'pipe' });
  git(workspace, 'checkout', '--quiet', '-b', `bench/${id}`, base);
  git(workspace, 'remote', 'remove', 'origin');
  if (deps) await createShadow(workspace, deps);
  return workspace;
}

// ---------- cambios y parche ----------
/** Archivos modificados, borrados o nuevos respecto al commit BASE (no respecto a HEAD: un brazo puede haber hecho commit). Ordenados. */
export function changedFiles(workspace, base = BASE_COMMIT) {
  const tracked = git(workspace, 'diff', '--name-only', '--no-renames', '-z', base).split('\0').filter(Boolean);
  const untracked = git(workspace, 'ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean);
  return [...new Set([...tracked, ...untracked])].sort();
}

/** Parche completo respecto al commit base, con archivos nuevos y binarios, sin `.phantom/` ni `.claude/`. No toca el índice del workspace. */
export async function capturePatch(workspace, dest, base = BASE_COMMIT) {
  const index = path.join(os.tmpdir(), `adr-index-${process.pid}-${Date.now()}`);
  const env = { GIT_INDEX_FILE: index };
  const run = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: workspace, encoding: 'utf8', stdio: 'pipe', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, ...env } });
  try {
    run('read-tree', base);
    run('add', '-A', '--', '.', ...PATCH_EXCLUDES);
    const patch = run('diff', '--cached', '--binary', base);
    await writeFile(dest, patch);
    return { file: dest, bytes: Buffer.byteLength(patch), files: run('diff', '--cached', '--name-only', base).split('\n').filter(Boolean) };
  } finally { await rm(index, { force: true }); }
}

/** Aplica un parche (referencia o mutante) sobre el workspace. */
export const applyPatch = (workspace, patchFile) => git(workspace, 'apply', '--whitespace=nowarn', patchFile);

// ---------- checks visibles y oráculo ----------
/** Checks visibles del contrato (los del padre en las coordinadas), reejecutados por el script con el timeout del propio check. */
export async function runVisibleChecks(caseDef, workspace, { run = runProcess } = {}) {
  if (!caseDef.checks.length) return { applicable: false, passed: null, results: [] };
  const results = [];
  for (const item of caseDef.checks) {
    const outcome = await run({ argv: item.argv, cwd: workspace, timeoutMs: item.timeoutMs ?? 120000 });
    results.push({ name: item.name, passed: outcome.code === 0 && !outcome.timedOut, code: outcome.code, timedOut: Boolean(outcome.timedOut), durationMs: Math.round(outcome.durationMs ?? 0),
      ...(outcome.code === 0 ? {} : { tail: String(outcome.stderr || outcome.stdout || '').trim().slice(-600) }) });
  }
  return { applicable: true, passed: results.every(result => result.passed), results };
}

/**
 * Oráculo oculto: `node --test <oracle.test.mjs>` con cwd fuera del workspace y ADR_WORKSPACE = raíz del workspace; exit 0 = pasa.
 * Si el archivo del oráculo no existe devuelve status 'absent' (no es un pase: `passed` es null).
 * status: 'absent' | 'pass' | 'fail' | 'timeout'.
 */
export async function runOracle(caseDef, workspace, { cwd, timeoutMs = 300000, run = runProcess, file = oracleFile(caseDef) } = {}) {
  if (!existsSync(file)) return { status: 'absent', passed: null, code: null, failures: ['oráculo ausente'], timedOut: false };
  const outcome = await run({ argv: [process.execPath, '--test', file], cwd: cwd ?? path.dirname(path.resolve(workspace)), env: { ADR_WORKSPACE: path.resolve(workspace) }, timeoutMs });
  const failures = [...String(outcome.stdout ?? '').matchAll(/^\s*✖ (.+?) \(\d/gm)].map(match => match[1]);
  const passed = outcome.code === 0 && !outcome.timedOut;
  return { status: outcome.timedOut ? 'timeout' : passed ? 'pass' : 'fail', passed, code: outcome.code, failures: [...new Set(failures)].slice(0, 20), timedOut: Boolean(outcome.timedOut) };
}

// ---------- limpieza ----------
/**
 * Borra el workspace y los worktrees de los hijos (están registrados en el .git del propio clon, que desaparece con él; los
 * directorios que el harness crea bajo `data/artifacts/*\/workspaces` se borran aparte). Conserva rows, data/*.sqlite y task.patch.
 * Los symlinks de la sombra se borran como enlaces: nunca se sigue hacia la copia de solo lectura.
 */
export async function cleanupRun(paths, { keep = false } = {}) {
  if (keep) return { removed: [] };
  const removed = [];
  const artifacts = path.join(paths.data, 'artifacts');
  if (existsSync(artifacts)) {
    for (const run of readdirSync(artifacts)) {
      const dir = path.join(artifacts, run, 'workspaces');
      if (existsSync(dir)) { await rm(dir, { recursive: true, force: true }); removed.push(dir); }
    }
  }
  if (existsSync(paths.workspace)) { await rm(paths.workspace, { recursive: true, force: true }); removed.push(paths.workspace); }
  return { removed };
}
