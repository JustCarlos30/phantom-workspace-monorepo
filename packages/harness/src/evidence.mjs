import { mkdir, writeFile, readFile, chmod } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

// El parche se calcula respecto al workspace observado, incluidos cambios previos.
export async function writeTaskPatch(directory, root, spec, originals, base, final) {
  await mkdir(path.join(directory, 'before'), { recursive: true, mode: 0o700 });
  await mkdir(path.join(directory, 'after'), { recursive: true, mode: 0o700 });
  for (const file of spec.scope) {
    for (const [side, content, mode] of [
      ['before', originals[file] === null ? null : Buffer.from(originals[file], 'base64'), base.entries[file]?.mode],
      ['after', final.entries[file] ? await readFile(path.join(root, file)) : null, final.entries[file]?.mode],
    ]) {
      if (content === null) continue;
      const target = path.join(directory, side, file);
      await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
      await writeFile(target, content, { mode: 0o600 });
      if (mode !== undefined) await chmod(target, mode);
    }
  }
  const result = spawnSync('git', ['diff', '--no-index', '--no-ext-diff', '--binary', '--no-prefix', 'before', 'after'], { cwd: directory, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (result.error || ![0, 1].includes(result.status)) throw result.error ?? new Error(result.stderr);
  const file = path.join(directory, 'task.patch');
  await writeFile(file, result.stdout, { mode: 0o600 });
  return file;
}
