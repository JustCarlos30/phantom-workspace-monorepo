import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, writeFile, rm, readFile, symlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { snapshot } from '../src/workspace.mjs';
import { check } from '../src/checks.mjs';

export const fixed = {
  'api.mjs': 'export function readValue() { return { value: 42 }; }\n',
  'client.mjs': 'export function valueOf(payload) { return payload.value; }\n',
};
export const git = (root, ...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, encoding: 'utf8' });

export async function coordinationFixture(t) {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-coordinate-')), root = path.join(home, 'repo');
  await mkdir(root); git(root, 'init', '--quiet');
  await writeFile(path.join(root, 'api.mjs'), fixed['api.mjs'].replace('42', '0'));
  await writeFile(path.join(root, 'client.mjs'), fixed['client.mjs'].replace('payload.value', 'payload.missing'));
  await writeFile(path.join(root, 'api-check.mjs'), "import assert from 'node:assert/strict'; import {readValue} from './api.mjs'; assert.equal(readValue().value,42);\n");
  await writeFile(path.join(root, 'client-check.mjs'), "import assert from 'node:assert/strict'; import {valueOf} from './client.mjs'; assert.equal(valueOf({value:7}),7);\n");
  await writeFile(path.join(root, 'check.mjs'), "import assert from 'node:assert/strict'; import {readValue} from './api.mjs'; import {valueOf} from './client.mjs'; assert.equal(valueOf(readValue()),42);\n");
  await writeFile(path.join(root, '.gitignore'), 'ignored.txt\n');
  await writeFile(path.join(root, 'ignored.txt'), 'No se copia a los hijos\n');
  await writeFile(path.join(root, 'personal.txt'), 'Original\n');
  git(root, 'add', '.'); git(root, '-c', 'user.name=Phantom fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'Fixture base');
  await writeFile(path.join(root, 'personal.txt'), 'Preparado en el índice\n'); git(root, 'add', 'personal.txt');
  await writeFile(path.join(root, 'personal.txt'), 'Trabajo previo de Carlos\n');
  await writeFile(path.join(root, 'notes.txt'), 'Sin commit\n');
  const store = new Store(path.join(home, 'state/phantom.sqlite'));
  t.after(async () => { store.close(); await rm(home, { recursive: true, force: true }); });
  const spec = { goal: 'Integrar API y cliente', lane: 'coordinated', workspace: root, scope: ['api.mjs', 'client.mjs'],
    checks: [{ name: 'API y cliente juntos', argv: [process.execPath, 'check.mjs'], protect: ['check.mjs'] }],
    budget: { timeoutMs: 90000, maxTurns: 8, maxTools: 12, maxRepairs: 0 },
    coordination: { maxConcurrency: 2, children: ['api', 'client'].map(key => ({ key, goal: `Corregir ${key}`, scope: [`${key}.mjs`],
      checks: [{ name: `Contrato ${key}`, argv: [process.execPath, `${key}-check.mjs`], protect: [`${key}-check.mjs`] }],
      budget: { timeoutMs: 60000, maxTurns: 4, maxTools: 6, maxRepairs: 0 },
    })) },
  };
  return { home, root, store, spec };
}

export const dependencyMarker = 'dependencia:jsonc-parser:1';
const modulesWith = (dir, name) => { for (let d = dir; ; d = path.dirname(d)) { const m = path.join(d, 'node_modules'); if (existsSync(path.join(m, name, 'package.json'))) return m; if (path.dirname(d) === d) throw new Error(`node_modules con ${name} no encontrado desde ${dir}`); } };
const projectModules = modulesWith(path.resolve(import.meta.dirname, '..'), 'jsonc-parser');

// Los checks importan jsonc-parser (dependencia real de este proyecto) y lo anuncian antes de afirmar nada:
// su stdout prueba que la importación se ejecutó incluso cuando la aserción posterior falla en la base.
// Con `install`, el origen enlaza el node_modules del proyecto (nada se instala); sin él, la resolución debe fallar.
export async function withDependencyChecks(f, { install = true } = {}) {
  const probe = (imports, assertion) => `import assert from 'node:assert/strict'; import { parse } from 'jsonc-parser'; ${imports}\nconsole.log('dependencia:jsonc-parser:' + parse('{"v": /* c */ 1}').v);\n${assertion}\n`;
  await writeFile(path.join(f.root, 'api-check.mjs'), probe("import { readValue } from './api.mjs';", 'assert.equal(readValue().value, 42);'));
  await writeFile(path.join(f.root, 'client-check.mjs'), probe("import { valueOf } from './client.mjs';", 'assert.equal(valueOf({ value: 7 }), 7);'));
  await writeFile(path.join(f.root, 'check.mjs'), probe("import { readValue } from './api.mjs'; import { valueOf } from './client.mjs';", 'assert.equal(valueOf(readValue()), 42);'));
  await writeFile(path.join(f.root, '.gitignore'), 'ignored.txt\nnode_modules\n');
  if (install) await symlink(projectModules, path.join(f.root, 'node_modules'), 'dir');
  return projectModules;
}

// Sustituye solo al ejecutor en tests del coordinador. Checks, snapshots, DAG,
// worktrees, publicación y estados del padre siguen siendo los de producción.
export function testExecutor(f, hooks = {}) {
  return async (id, options) => {
    const task = f.store.task(id), root = task.contract.workspace;
    await options.delegation.assertAuthority();
    const run = f.store.begin(id, await snapshot(root), root);
    try {
      await hooks.start?.(task, options);
      options.signal.throwIfAborted(); f.store.consume(run.id, 'model'); f.store.consume(run.id, 'tool');
      for (const file of task.contract.scope) await writeFile(path.join(root, file), fixed[file]);
      await hooks.written?.(task, options);
      options.signal.throwIfAborted();
      const results = [];
      for (const item of task.contract.checks) results.push(await check(root, item, options.signal));
      options.signal.throwIfAborted();
      const final = await snapshot(root);
      f.store.phase(run.id, 'verifying');
      f.store.evidence(run.id, { passed: results.every(r => r.passed), snapshot: final.hash, checks: results });
      f.store.patchRun(run.id, { usage: { reports: [{ messageId: run.id, cost: 0, tokens: { total: 10 } }] } });
      const result = f.store.finish(run.id, 'completed', 'Fixture verificado', { snapshot: final.hash, summary: `${task.childKey} listo.` });
      await hooks.finished?.(task, options);
      return result;
    } catch (error) {
      if (f.store.run(run.id).status !== 'running') throw error;
      return f.store.finish(run.id, options.signal.aborted ? 'cancelled' : 'blocked', error.message);
    }
  };
}

export async function assertPersonal(assert, root) {
  assert.equal(await readFile(path.join(root, 'personal.txt'), 'utf8'), 'Trabajo previo de Carlos\n');
  assert.equal(await readFile(path.join(root, 'notes.txt'), 'utf8'), 'Sin commit\n');
}
