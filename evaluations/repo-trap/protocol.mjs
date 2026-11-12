import { mkdir, readFile, writeFile, readdir, chmod } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fixtureFiles, scope, goal, budget, policy, knowledge, navigation, domainBody, obsolete } from './fixture.mjs';
import { contract } from '../../src/contract.mjs';
import { Knowledge } from '../../src/knowledge.mjs';
import { Skills } from '../../src/skills.mjs';
import { hash } from '../../src/workspace.mjs';
import { responsePolicy } from '../../src/communication.mjs';

export { scope, goal, budget };
export const project = fileURLToPath(new URL('../../', import.meta.url));
export const launcher = fileURLToPath(new URL('./native-launcher.mjs', import.meta.url));
export const load = async file => JSON.parse(await readFile(file, 'utf8'));
export const json = (file, data) => writeFile(file, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
export const realBinary = () => execFileSync('which', ['opencode'], { encoding: 'utf8' }).trim();

export async function fingerprints() {
  const files = ['scripts/challenge-repo-trap.mjs', 'evaluations/efficiency/native.mjs', 'evaluations/efficiency/protocol.mjs', 'package.json'];
  for (const dir of ['src', 'evaluations/repo-trap', 'integrations/opencode', 'integrations/node-test', 'integrations/process']) {
    for (const name of await readdir(path.join(project, dir))) if (name.endsWith('.mjs')) files.push(`${dir}/${name}`);
  }
  const result = {};
  for (const file of files.sort()) result[file] = hash(await readFile(path.join(project, file)));
  return result;
}

export async function writeFixture(root) {
  const oracle = await readFile(new URL('./oracle.mjs', import.meta.url), 'utf8');
  for (const [file, content] of Object.entries(fixtureFiles(oracle))) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
  const git = args => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_DATE: '2026-11-10T00:00:00Z', GIT_COMMITTER_DATE: '2026-11-10T00:00:00Z' } });
  git(['init', '--quiet']); git(['add', '.']);
  git(['-c', 'user.name=Phantom fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Outbox conventions fixture']);
}

export async function writeOracle(directory) {
  await mkdir(directory, { recursive: true });
  const source = await readFile(new URL('./oracle.mjs', import.meta.url), 'utf8');
  const file = path.join(directory, 'outbox.test.mjs');
  await writeFile(file, source.replace("const DATASET = 'public';", "const DATASET = 'external';"));
  return { file, hash: hash(await readFile(file)) };
}

export function makeContract(root) {
  const protectedFiles = ['checks/outbox.test.mjs', 'test/smoke.test.mjs', 'notes/personal.txt', '.repo/active.json', '.repo/knowledge.md', 'docs/decisions/outbox-v2.md'];
  const check = (name, file, count, pattern) => ({ name, argv: [process.execPath, '--test', ...(pattern ? ['--test-name-pattern', pattern] : []), file], protect: protectedFiles, minPassedTests: count, timeoutMs: 15000 });
  return contract({ goal, workspace: root, lane: 'coordinated', scope, budget, skills: { actions: ['repo.change'] },
    checks: [check('Smoke superficial', 'test/smoke.test.mjs', 1), check('Contrato outbox v2', 'checks/outbox.test.mjs', 22)],
    coordination: { maxConcurrency: 2, children: [
      { key: 'queue', goal: `${goal}\nTu unidad es enqueueTransfer en src/outbox/enqueue.mjs. El otro hijo implementa flushBatch conforme al contrato común.`, scope: [scope[0]], checks: [check('Enqueue v2', 'checks/outbox.test.mjs', 9, '^queue:')], skills: { actions: ['outbox.implement'] }, budget: { ...budget, maxRepairs: 1 } },
      { key: 'dispatch', goal: `${goal}\nTu unidad es flushBatch en src/outbox/dispatch.mjs. El otro hijo implementa enqueueTransfer conforme al contrato común.`, scope: [scope[1]], checks: [check('Dispatch v2', 'checks/outbox.test.mjs', 11, '^dispatch:')], skills: { actions: ['outbox.implement'] }, budget: { ...budget, maxRepairs: 1 } },
    ] },
  });
}

export function promptForNative() {
  return `${goal}\n\nDispones de herramientas nativas de archivos y terminal para explorar y verificar el proyecto. Puedes ejecutar sus checks y corregir dentro del presupuesto de ${budget.timeoutMs / 1000} s, ${budget.maxTurns} turnos y ${budget.maxTools} herramientas. Las normas/procedimientos están en el repo; respeta las instrucciones aplicables. No consultes otros workspaces ni archivos externos, ni hagas cambios fuera de ${scope.join(' y ')}.\n${responsePolicy()}`;
}

export async function seedKnowledge(root, data, { sourceBindings = false } = {}) {
  const start = performance.now(), memory = new Knowledge(path.join(data, 'knowledge.sqlite')), skills = new Skills(path.join(data, 'skills.sqlite'));
  try {
    // Todo cuerpo tiene un equivalente byte a byte en el repo de AMBOS brazos.
    const old = await memory.add(root, { key: 'outbox-authority', kind: 'decision', title: 'Autoridad del área outbox', body: obsolete, scope: 'src/outbox', space: 'project', evidence: ['docs/archive/outbox-v1.md'] });
    const rule = await memory.edit(root, old.id, old.revision, { key: old.key, kind: 'decision', title: old.title, body: knowledge + '\n', evidence: ['.repo/knowledge.md', '.repo/active.json', 'docs/decisions/outbox-v2.md'] }, 'D-014 reemplaza D-003');
    const general = await skills.publish(null, { id: 'repo-change', version: sourceBindings ? '1.1.0' : '1.0.0', description: 'Exploración acotada de convenciones y checks del repositorio', actions: ['repo.change'], body: navigation + '\n', requiresTools: ['read'], ...(sourceBindings ? { bodySource: '.repo/procedures/repo-change.md' } : {}) });
    await skills.publish(root, { id: 'outbox-contract', version: '1.0.0', description: 'Contrato histórico outbox v1', actions: ['outbox.implement'], body: obsolete, requiresTools: ['read'] });
    await skills.retire(root, 'outbox-contract', '1.0.0');
    const specific = await skills.publish(root, { id: 'outbox-contract', version: sourceBindings ? '2.1.0' : '2.0.0', description: 'Contrato vigente D-014 de enqueue, dispatch y aceptación del outbox', actions: ['outbox.implement'], body: domainBody + '\n', requiresTools: ['read'],
      ...(sourceBindings ? { bodySource: '.repo/procedures/outbox.md' } : {}),
      resources: [{ name: 'rules.md', mediaType: 'text/markdown', content: policy, ...(sourceBindings ? { source: 'docs/decisions/outbox-v2.md' } : {}) }] });
    await skills.publish(null, { id: 'release-notes', version: '1.0.0', description: 'Procedimiento de publicación del proyecto', actions: ['release.prepare'], body: await readFile(path.join(root, '.repo/procedures/unrelated-release.md'), 'utf8'), requiresTools: ['read'] });
    const index = await memory.index(root);
    return { setupMs: performance.now() - start, sourceBindings, rule, required: [general.ref, specific.ref], retired: 'outbox-contract@1.0.0', index,
      equivalence: { memory: '.repo/knowledge.md', general: '.repo/procedures/repo-change.md', specific: '.repo/procedures/outbox.md', resource: 'docs/decisions/outbox-v2.md' } };
  } finally { memory.close(); skills.close(); }
}

export async function prepareLauncher() { await chmod(launcher, 0o755); return launcher; }
