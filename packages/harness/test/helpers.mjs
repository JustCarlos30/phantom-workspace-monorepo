import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../src/store.mjs';

// Commit base con identidad inline: 2 llamadas git en lugar de 3 con config.
export function commitBase(root) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base');
  return git;
}

export const fakeBinary = [process.execPath, fileURLToPath(new URL('./fake-claude.mjs', import.meta.url))];

// Opciones de execute con el claude-code falso: un turno, las herramientas indicadas y respuesta final.
export function fakeClaude(f, tools, extra = {}) {
  const steps = [{ type: 'turn', message: { id: 'msg_1', model: 'fake', usage: { input_tokens: 3, output_tokens: 2 } } }, ...tools];
  return { model: 'claude-code/fake', binary: fakeBinary, artifacts: path.join(f.home, 'artifacts'), knowledge: false, skills: false,
    ...extra, env: { FAKE_CLAUDE_SCRIPT: JSON.stringify({ steps, result: { result: 'Listo' } }), ...extra.env } };
}

export const fakeFix = { type: 'tool', tool: 'Edit', args: { file_path: 'sum.mjs', old_string: 'a - b', new_string: 'a + b' } };

export async function fixture(t) {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-test-'));
  const root = path.join(home, 'repo'); await mkdir(root);
  execFileSync('git', ['init', '--quiet', root]);
  await writeFile(path.join(root, 'sum.mjs'), 'export const sum = (a, b) => a - b;\n');
  await writeFile(path.join(root, 'check.mjs'), "import assert from 'node:assert/strict';\nimport { sum } from './sum.mjs';\nassert.equal(sum(2, 3), 5);\n");
  await writeFile(path.join(root, 'personal.txt'), 'Trabajo previo de Carlos\n');
  const store = new Store(path.join(home, 'state', 'phantom.sqlite'));
  const spec = {
    goal: 'Corregir sum para sumar ambos números, preservando el resto del proyecto', lane: 'direct', workspace: root,
    scope: ['sum.mjs'], checks: [{ name: 'Suma correcta', argv: [process.execPath, 'check.mjs'], protect: ['check.mjs'] }],
    budget: { timeoutMs: 45000, maxTurns: 4, maxTools: 6, maxRepairs: 0 },
  };
  t.after(async () => { store.close(); await rm(home, { recursive: true, force: true }); });
  return { home, root, store, spec };
}
