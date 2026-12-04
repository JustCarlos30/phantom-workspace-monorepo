import { execFile } from 'node:child_process';
import { readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const TERMINAL_TASK = ['completed', 'cancelled', 'superseded', 'expired'];
const ACTIVE_RUN = ['running', 'recovering'];

const git = (cwd, args) => new Promise((resolve, reject) => {
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE']) delete env[key];
  execFile('git', ['--no-optional-locks', '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd, env, encoding: 'buffer', maxBuffer: 512 * 1024 * 1024, timeout: 120000,
  }, (error, stdout, stderr) => {
    if (error) reject(new Error(stderr.toString('utf8').trim() || error.message));
    else resolve(stdout);
  });
});

export async function removeRunWorktree(worktree, patchFile) {
  const result = { worktree, patch: null, removed: false, error: null };
  try {
    if (!(await stat(worktree).catch(() => null))?.isDirectory()) return result;
    let common = null;
    try {
      const real = await realpath(worktree);
      const [top, dir] = (await git(worktree, ['rev-parse', '--show-toplevel', '--git-common-dir'])).toString('utf8').split('\n');
      if (await realpath(top) === real) common = path.resolve(worktree, dir);
    } catch { common = null; }
    if (!common) {
      await rm(worktree, { recursive: true, force: true });
      result.removed = true;
      return result;
    }
    await git(worktree, ['add', '-A']);
    const diff = await git(worktree, ['diff', '--cached', '--binary', 'HEAD']);
    if (diff.length) { await writeFile(patchFile, diff); result.patch = patchFile; }
    await git(common, ['--git-dir=' + common, 'worktree', 'remove', '--force', worktree]);
    await git(common, ['--git-dir=' + common, 'worktree', 'prune']);
    result.removed = true;
  } catch (error) {
    result.error = error?.message ?? String(error);
  }
  return result;
}

export function retentionPlan({ run, task } = {}) {
  if (!run || !task || ACTIVE_RUN.includes(run.status)) return 'none';
  return TERMINAL_TASK.includes(task.status) ? 'all' : 'integration';
}

async function workspaceDirs(directory) {
  const base = path.join(directory, 'workspaces');
  const entries = await readdir(base, { withFileTypes: true }).catch(() => []);
  return entries.filter(entry => entry.isDirectory()).map(entry => ({ name: entry.name, base }));
}

export async function retireRunWorktrees(runDirectory, mode) {
  if (mode !== 'all' && mode !== 'integration') return [];
  const results = [];
  for (const { name, base } of await workspaceDirs(runDirectory)) {
    if (mode === 'integration' && name !== 'integration') continue;
    results.push(await removeRunWorktree(path.join(base, name), path.join(base, `${name}.patch`)));
  }
  return results;
}

export async function pruneArtifacts({ artifacts, runOf, taskOf, dryRun = false }) {
  const out = { removed: [], kept: [], errors: [], dryRun: Boolean(dryRun) };
  const runs = (await readdir(artifacts, { withFileTypes: true }).catch(() => []))
    .filter(entry => entry.isDirectory() && entry.name.startsWith('run_'));
  for (const entry of runs) {
    const directory = path.join(artifacts, entry.name);
    let run, task;
    try {
      run = await runOf(entry.name);
      task = run ? await taskOf(run.taskId) : null;
    } catch (error) { out.errors.push({ run: entry.name, error: error?.message ?? String(error) }); continue; }
    const mode = retentionPlan({ run, task });
    for (const { name, base } of await workspaceDirs(directory)) {
      const worktree = path.join(base, name);
      if (mode === 'none') { out.kept.push({ worktree, reason: !run || !task ? 'unknown' : 'run_active' }); continue; }
      if (mode === 'integration' && name !== 'integration') { out.kept.push({ worktree, reason: 'task_open' }); continue; }
      if (dryRun) { out.removed.push(worktree); continue; }
      const result = await removeRunWorktree(worktree, path.join(base, `${name}.patch`));
      if (result.error) out.errors.push({ worktree, error: result.error });
      else out.removed.push(worktree);
    }
  }
  return out;
}
