import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, stat, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { removeRunWorktree, retentionPlan, retireRunWorktrees, pruneArtifacts, TERMINAL_TASK } from '../src/retention.mjs';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8', env: { ...process.env, GIT_DIR: undefined, GIT_WORK_TREE: undefined } });
const exists = p => stat(p).then(() => true, () => false);

async function fixture() {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'retention-')));
  const repo = path.join(root, 'repo');
  await mkdir(repo);
  git(repo, 'init', '-q', '-b', 'main');
  await writeFile(path.join(repo, 'a.txt'), 'uno\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'init');
  const runDir = path.join(root, 'artifacts', 'run_1');
  const ws = path.join(runDir, 'workspaces');
  await mkdir(ws, { recursive: true });
  return { root, repo, runDir, ws, artifacts: path.join(root, 'artifacts') };
}
const addTree = (repo, ws, name) => { git(repo, 'worktree', 'add', '-q', '--detach', path.join(ws, name)); return path.join(ws, name); };

test('patch con archivo modificado y nuevo, worktree quitado', async () => {
  const f = await fixture();
  const wt = addTree(f.repo, f.ws, 'integration');
  await writeFile(path.join(wt, 'a.txt'), 'dos\n');
  await writeFile(path.join(wt, 'nuevo.txt'), 'nuevo\n');
  const patchFile = path.join(f.ws, 'integration.patch');
  const result = await removeRunWorktree(wt, patchFile);
  assert.equal(result.error, null);
  assert.equal(result.removed, true);
  const patch = await readFile(patchFile, 'utf8');
  assert.match(patch, /a\.txt/);
  assert.match(patch, /\+dos/);
  assert.match(patch, /nuevo\.txt/);
  assert.equal(await exists(wt), false);
  assert.ok(!git(f.repo, 'worktree', 'list').includes(wt));
  await rm(f.root, { recursive: true, force: true });
});

test('retentionPlan en sus tres salidas', () => {
  for (const status of TERMINAL_TASK) assert.equal(retentionPlan({ run: { status: 'failed' }, task: { status } }), 'all');
  assert.equal(retentionPlan({ run: { status: 'completed' }, task: { status: 'running' } }), 'integration');
  assert.equal(retentionPlan({ run: { status: 'running' }, task: { status: 'completed' } }), 'none');
  assert.equal(retentionPlan({ run: { status: 'recovering' }, task: { status: 'open' } }), 'none');
  assert.equal(retentionPlan({ task: { status: 'completed' } }), 'none');
  assert.equal(retentionPlan({ run: { status: 'completed' } }), 'none');
});

test('carpeta que no es worktree se borra', async () => {
  const f = await fixture();
  const dir = path.join(f.ws, 'plain');
  await mkdir(dir);
  await writeFile(path.join(dir, 'x'), 'x');
  const result = await removeRunWorktree(dir, path.join(f.ws, 'plain.patch'));
  assert.equal(result.removed, true);
  assert.equal(result.error, null);
  assert.equal(await exists(dir), false);
  await rm(f.root, { recursive: true, force: true });
});

test('retireRunWorktrees respeta el modo', async () => {
  const f = await fixture();
  const a = addTree(f.repo, f.ws, 'integration');
  const b = addTree(f.repo, f.ws, 'child-x');
  assert.deepEqual(await retireRunWorktrees(f.runDir, 'none'), []);
  const only = await retireRunWorktrees(f.runDir, 'integration');
  assert.equal(only.length, 1);
  assert.equal(await exists(a), false);
  assert.equal(await exists(b), true);
  const rest = await retireRunWorktrees(f.runDir, 'all');
  assert.equal(rest.length, 1);
  assert.equal(await exists(b), false);
  await rm(f.root, { recursive: true, force: true });
});

test('pruneArtifacts con dry-run no toca el disco y luego elimina', async () => {
  const f = await fixture();
  const wt = addTree(f.repo, f.ws, 'integration');
  const opts = { artifacts: f.artifacts, runOf: () => ({ status: 'completed', taskId: 't' }), taskOf: () => ({ status: 'completed' }) };
  const dry = await pruneArtifacts({ ...opts, dryRun: true });
  assert.equal(dry.dryRun, true);
  assert.deepEqual(dry.removed, [wt]);
  assert.equal(await exists(wt), true);
  const real = await pruneArtifacts(opts);
  assert.deepEqual(real.removed, [wt]);
  assert.equal(await exists(wt), false);
  const kept = addTree(f.repo, f.ws, 'other');
  const k = await pruneArtifacts({ ...opts, runOf: () => ({ status: 'running', taskId: 't' }) });
  assert.equal(k.kept.length, 1);
  assert.equal(k.kept[0].worktree, kept);
  assert.equal(await exists(kept), true);
  await rm(f.root, { recursive: true, force: true });
});
