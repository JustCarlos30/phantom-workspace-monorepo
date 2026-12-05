import { execFileSync } from 'node:child_process';
import { snapshot, changes, boundedPath, assertNoLinkChanges } from './workspace.mjs';

const git = (root, args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'core.fsmonitor=false', ...args], {
  cwd: root, encoding: 'utf8', timeout: 30000, maxBuffer: 20 * 1024 * 1024,
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_MERGE_AUTOEDIT: 'no' },
});

// Only the controller mutates Git. The model never receives shell access.
export async function prepareGit(root, spec, base) {
  if (!spec.git) return base;
  if (!base.revision || base.status) throw new Error('git_dirty: Git autorizado requiere HEAD y workspace limpio; preserva primero los borradores');
  for (const marker of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD']) {
    try { git(root, ['rev-parse', '--verify', '-q', marker]); }
    catch { continue; }
    throw new Error('git_pending: existe una operación Git pendiente');
  }
  if (!spec.git.merge) return base;
  const target = git(root, ['rev-parse', '--verify', `${spec.git.merge}^{commit}`]).trim();
  if (target !== spec.git.merge) throw new Error('git_target: commit distinto del autorizado');
  // Conservative admission: every incoming path must belong to the mandate.
  const ancestor = git(root, ['merge-base', base.revision, target]).trim();
  const incoming = git(root, ['diff', '--name-only', '-z', ancestor, target]).split('\0').filter(Boolean);
  for (const file of incoming) {
    if (!spec.scope.includes(file)) throw new Error(`Merge fuera del alcance: ${file}`);
    await boundedPath(root, file, { write: true });
  }
  git(root, ['merge', '--no-ff', '--no-commit', '--no-edit', target]);
  const prepared = await snapshot(root);
  const merged = changes(base, prepared);
  if (prepared.revision !== base.revision || merged.some(f => !spec.scope.includes(f))) throw new Error('git_merge: resultado fuera del mandato');
  assertNoLinkChanges(base, prepared, merged, 'git_merge: resultado fuera del mandato');
  return prepared;
}

export async function commitGit(root, spec, verified) {
  if (!spec.git) return verified;
  if ((await snapshot(root)).hash !== verified.hash) throw new Error('git_stale: el resultado verificado cambió antes del commit');
  const staged = git(root, ['diff', '--cached', '--name-only', '-z']).split('\0').filter(Boolean);
  if (staged.some(f => !spec.scope.includes(f))) throw new Error('git_scope: índice fuera del mandato');
  for (const file of spec.scope) await boundedPath(root, file, { write: true });
  git(root, ['add', '--all', '--', ...spec.scope]);
  git(root, ['commit', '--no-verify', '-m', spec.git.message]);
  const final = await snapshot(root);
  if (changes(verified, final).length || final.status || final.revision === verified.revision) throw new Error('git_commit: resultado distinto del artefacto verificado');
  return final;
}
