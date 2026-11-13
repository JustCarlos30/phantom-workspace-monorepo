import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, symlink, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { Conventions, conventionInput } from '../src/conventions.mjs';
import { Toolkit } from '../src/toolkit-mcp.mjs';
import { canonicalArguments } from '../src/skills-mcp.mjs';
import { hash, projectIdentity } from '../src/workspace.mjs';

const sources = [{ kind: 'conversation', value: 'Acuerdo explícito del operador' }];
const scope = { actions: ['change.validate'], paths: ['.'] };
const rule = (id = 'tests', extra = {}) => ({ id, text: 'Comprobar el cambio', scope, sources, checks: [], conflictsWith: [], ...extra });
const mother = (extra = {}) => ({ id: 'mother', version: '1.0.0', description: 'Base reutilizable', conventions: [rule()], ...extra });
const decision = (conventionId = 'tests', state = 'adopted', extra = {}) => ({ conventionId, state, reason: 'Decisión explícita', sources, scope, checks: [], ...extra });
const integration = (base, extra = {}) => ({ base, expectedRevision: 0, reason: 'Adaptar a este repositorio', sources, localConventions: [], decisions: [decision()], ...extra });
async function setup(t) {
  const f = await fixture(t), file = path.join(f.home, 'conventions.sqlite'), registry = new Conventions(file);
  t.after(() => registry.close());
  const published = await registry.register(null, { target: 'global', base: mother() });
  return { ...f, registry, file, ref: published.ref };
}

test('convencions persiste bases, integración e historial al reabrir SQLite', async t => {
  const { registry, root, file, ref } = await setup(t);
  await registry.integrate(root, integration(ref));
  const reopened = new Conventions(file); t.after(() => reopened.close());
  assert.equal((await reopened.query(null, { operation: 'base', ref })).base.conventions[0].text, 'Comprobar el cambio');
  const result = await reopened.query(root, { operation: 'effective' });
  assert.equal(result.revision, 1); assert.equal(result.effective[0].id, 'tests');
  assert.equal((await reopened.query(root, { operation: 'history' })).history[0].revision, 1);
});

test('versiones inmutables y hash canónico; una nueva madre no actualiza integraciones', async t => {
  const { registry, root, ref } = await setup(t);
  assert.equal(ref.sha256, hash(canonicalArguments(mother())));
  assert.equal((await registry.register(null, { target: 'global', base: mother() })).created, false);
  await assert.rejects(registry.register(null, { target: 'global', base: mother({ description: 'Cambio' }) }), /immutable/);
  await registry.integrate(root, integration(ref));
  const next = await registry.register(null, { target: 'global', base: mother({ version: '2.0.0', conventions: [rule('tests', { text: 'Nuevo acuerdo' })] }) });
  assert.notEqual(next.ref.sha256, ref.sha256);
  assert.deepEqual((await registry.query(root, { operation: 'effective' })).base, ref);
  assert.equal((await registry.query(null, { operation: 'bases' })).total, 2);
});

test('bases de proyecto y decisiones se aíslan por identidad Git', async t => {
  const { registry, root, home, ref } = await setup(t);
  const other = path.join(home, 'other'); await mkdir(other); execFileSync('git', ['init', '--quiet', other]);
  const own = await registry.register(root, { target: 'project', base: mother({ id: 'private' }) });
  await registry.integrate(root, integration(own.ref));
  assert.equal((await registry.query(other, { operation: 'effective' })).revision, 0);
  assert.deepEqual((await registry.query(other, { operation: 'bases' })).bases.map(b => b.ref), [ref]);
  await assert.rejects(registry.query(other, { operation: 'base', ref: own.ref }), /scope/);
  await assert.rejects(registry.integrate(other, integration(own.ref)), /scope/);
  assert.equal((await registry.query(other, { operation: 'history' })).total, 0);
});

test('worktrees comparten integración e historial y no autoimportan reglas', async t => {
  const { registry, root, home, ref } = await setup(t);
  execFileSync('git', ['-C', root, 'add', '.']);
  execFileSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '--quiet', '-m', 'fixture']);
  const child = path.join(home, 'child');
  execFileSync('git', ['-C', root, 'worktree', 'add', '--quiet', '--detach', child]);
  assert.equal((await registry.query(child, { operation: 'effective' })).effective.length, 0);
  await registry.integrate(root, integration(ref));
  assert.equal(projectIdentity(root).id, projectIdentity(child).id);
  assert.equal((await registry.query(child, { operation: 'effective' })).revision, 1);
  await registry.integrate(child, integration(ref, { expectedRevision: 1, decisions: [decision('tests', 'excepted')] }));
  assert.equal((await registry.query(root, { operation: 'effective' })).effective.length, 0);
  assert.equal((await registry.query(root, { operation: 'history' })).total, 2);
});

test('revisión esperada evita pérdida concurrente entre conexiones y conserva snapshots', async t => {
  const { registry, root, file, ref } = await setup(t);
  const second = new Conventions(file); t.after(() => second.close());
  const results = await Promise.allSettled([registry.integrate(root, integration(ref)), second.integrate(root, integration(ref))]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.match(results.find(r => r.status === 'rejected').reason.message, /revision_conflict/);
  await second.integrate(root, integration(ref, { expectedRevision: 1, decisions: [decision('tests', 'proposed', { text: 'Propuesta' })] }));
  const history = await registry.query(root, { operation: 'history', limit: 1 });
  assert.equal(history.total, 2); assert.equal(history.truncated, true); assert.equal(history.history[0].revision, 2);
  assert.equal((await registry.query(root, { operation: 'history', offset: 1 })).history[0].revision, 1);
  assert.equal((await registry.query(root, { operation: 'effective', revision: 1 })).effective[0].text, 'Comprobar el cambio');
  assert.equal((await registry.query(root, { operation: 'effective' })).effective.length, 0);
  await assert.rejects(registry.query(root, { operation: 'effective', revision: 3 }), /not_found/);
});

test('solo adopted es efectivo; observaciones, propuestas, excepciones y omisiones no son normas', async t => {
  const { registry, root } = await setup(t);
  const rules = ['adopted', 'observed', 'proposed', 'excepted', 'unselected'].map(id => rule(id));
  const { ref } = await registry.register(null, { target: 'global', base: mother({ id: 'states', conventions: rules }) });
  const decisions = ['adopted', 'observed', 'proposed', 'excepted'].map(state => decision(state, state));
  await registry.integrate(root, integration(ref, { decisions }));
  const result = await registry.query(root, { operation: 'effective' });
  assert.deepEqual(result.effective.map(c => c.id), ['adopted']);
  assert.deepEqual(result.decisions, decisions);
  assert.deepEqual(result.unselected, ['unselected']);
  for (const state of ['observed', 'proposed', 'excepted']) {
    await assert.rejects(registry.integrate(root, integration(ref, { expectedRevision: 1, decisions: [decision(state, state, { reason: ' ' })] })));
    await assert.rejects(registry.integrate(root, integration(ref, { expectedRevision: 1, decisions: [decision(state, state, { sources: [] })] })));
  }
});

test('adaptaciones y convenciones locales conservan procedencia y filtros por intersección', async t => {
  const { registry, root, ref } = await setup(t);
  const local = rule('local', { scope: { actions: [], paths: ['docs'] } });
  await registry.integrate(root, integration(ref, { localConventions: [local], decisions: [
    decision('tests', 'adopted', { text: 'Usar pruebas focalizadas', scope: { actions: ['change.validate'], paths: ['src'] } }),
    decision('local', 'observed', { scope: { actions: [], paths: ['.'] } }),
  ] }));
  const filtered = await registry.query(root, { operation: 'effective', action: 'change.validate', path: 'src/new.mjs' });
  assert.equal(filtered.effective[0].text, 'Usar pruebas focalizadas');
  assert.equal(filtered.effective[0].originalText, 'Comprobar el cambio'); assert.equal(filtered.effective[0].adapted, true);
  assert.equal(filtered.effective[0].sources.length, 2);
  assert.equal((await registry.query(root, { operation: 'effective', path: 'src-other/a' })).effective.length, 0);
  assert.equal((await registry.query(root, { operation: 'effective', action: 'commit.prepare' })).effective.length, 0);
  assert.equal((await registry.query(root, { operation: 'effective', path: 'docs/guide.md' })).decisions[0].state, 'observed');
});

test('conflictos declarados requieren resolución explícita; no hay precedencia silenciosa', async t => {
  const { registry, root } = await setup(t);
  const { ref } = await registry.register(null, { target: 'global', base: mother({ id: 'conflicts', conventions: [rule('one', { conflictsWith: ['two'] }), rule('two')] }) });
  await assert.rejects(registry.integrate(root, integration(ref, { decisions: [decision('one'), decision('two')] })), /conflict/);
  await registry.integrate(root, integration(ref, { decisions: [decision('one'), decision('two', 'excepted')] }));
  const result = await registry.query(root, { operation: 'effective' });
  assert.deepEqual(result.effective.map(c => c.id), ['one']); assert.equal(result.conflicts.length, 1);
  await assert.rejects(registry.register(null, { target: 'global', base: mother({ conventions: [rule('one', { conflictsWith: ['missing'] })] }) }), /reference/);
});

test('rechaza referencias, versiones, hashes, duplicados y campos desconocidos también en backend', async t => {
  const { registry, root, ref } = await setup(t);
  await assert.rejects(registry.query(root, { operation: 'base', ref: { ...ref, sha256: '0'.repeat(64) } }), /integrity/);
  await assert.rejects(registry.query(root, { operation: 'base', ref: { ...ref, version: '9.0.0' } }), /not_found/);
  await assert.rejects(registry.register(null, { target: 'global', base: mother(), sha256: '0'.repeat(64) }), /integrity/);
  await assert.rejects(registry.register(null, { target: 'global', base: mother({ version: 'latest' }) }));
  await assert.rejects(registry.register(null, { target: 'global', base: mother({ conventions: [rule(), rule()] }) }), /duplicate/);
  await assert.rejects(registry.register(null, { target: 'global', base: mother({ conventions: [rule('tests', { unexpected: true })] }) }));
  await assert.rejects(registry.integrate(root, integration(ref, { decisions: [decision('missing')] })), /reference/);
  await assert.rejects(registry.integrate(root, integration(ref, { decisions: [decision(), decision()] })), /duplicate/);
  await assert.rejects(registry.integrate(root, integration(ref, { localConventions: [rule()] })), /duplicate/);
  await assert.rejects(registry.integrate(root, integration(ref, { surprise: 1 })));
  await assert.rejects(registry.query(root, { operation: 'effective', ref }), /incompatible/);
  await assert.rejects(registry.query(null, { operation: 'base' }), /ref requerida/);
});

test('rutas inseguras y enlaces simbólicos se rechazan sin leer sus destinos', async t => {
  const { registry, root, home, ref } = await setup(t);
  for (const p of ['../secret', '/etc/passwd', 'a/../b', '.git/config', '.phantom/a', 'C:/a', 'a\\b', 'a//b', 'src/**', 'a\0b']) {
    await assert.rejects(registry.query(root, { operation: 'effective', path: p }));
    await assert.rejects(registry.register(null, { target: 'global', base: mother({ conventions: [rule('tests', { scope: { actions: [], paths: [p] } })] }) }));
  }
  await symlink(home, path.join(root, 'escape'));
  await assert.rejects(registry.query(root, { operation: 'effective', path: 'escape/secret' }), /simbólicos/);
  await assert.rejects(registry.integrate(root, integration(ref, { decisions: [decision('tests', 'adopted', { sources: [{ kind: 'file', value: 'escape/secret' }] })] })), /simbólicos/);
});

test('registro global explícito no necesita repo; MCP vinculado impide otro proyecto', async t => {
  const { root, home } = await setup(t), data = path.join(home, 'portable');
  const unbound = new Toolkit({ data }), bound = new Toolkit({ data, workspace: root });
  t.after(() => { unbound.close(); bound.close(); });
  await assert.rejects(unbound.call('conventions_register', { base: mother() }));
  const { ref } = await unbound.call('conventions_register', { target: 'global', base: mother() });
  assert.equal((await unbound.call('conventions_query', { operation: 'bases' })).total, 1);
  assert.equal((await unbound.call('conventions_query', { operation: 'base', ref })).ref.scope, 'global');
  await assert.rejects(unbound.call('conventions_register', { target: 'project', base: mother() }), /workspace_required/);
  const other = path.join(home, 'other'); await mkdir(other); execFileSync('git', ['init', '--quiet', other]);
  for (const target of ['global', 'project']) await assert.rejects(bound.call('conventions_register', { workspace: other, target, base: mother() }), /workspace_scope/);
  await assert.rejects(bound.call('conventions_integrate', { workspace: other, ...integration(ref) }), /workspace_scope/);
  await assert.rejects(bound.call('conventions_query', { workspace: other, operation: 'bases' }), /workspace_scope/);
  const own = await bound.call('conventions_register', { target: 'project', base: mother({ id: 'own' }) });
  assert.equal(own.ref.scope, `project:${projectIdentity(root).id}`);
  await bound.call('conventions_integrate', integration(own.ref));
  assert.equal((await bound.call('conventions_query', { operation: 'effective' })).effective.length, 1);
});

test('las comprobaciones se almacenan como declaraciones sin ejecutar ni cambiar archivos', async t => {
  const { registry, root, home } = await setup(t), before = await readFile(path.join(root, 'sum.mjs'));
  const marker = path.join(home, 'should-not-exist');
  const checks = [{ id: 'probe', description: 'Solo declaración', argv: [process.execPath, '-e', `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'executed')`], cwd: '.' }];
  const { ref } = await registry.register(root, { target: 'project', base: mother({ conventions: [rule('tests', { checks })] }) });
  await registry.integrate(root, integration(ref));
  const result = await registry.query(root, { operation: 'effective' });
  assert.equal(result.effective[0].checks[0].id, 'probe'); assert.match(result.execution, /declarative_only/);
  await assert.rejects(access(marker), { code: 'ENOENT' });
  assert.deepEqual(await readFile(path.join(root, 'sum.mjs')), before);
  await assert.rejects(registry.integrate(root, integration(ref, { expectedRevision: 1, decisions: [decision('tests', 'adopted', { checks })] })), /duplicate/);
});

test('límites de tamaño y cardinalidad se validan antes de persistir', async t => {
  const { registry, root, ref } = await setup(t);
  assert.throws(() => conventionInput('conventions_register', { target: 'global', base: mother({ description: 'x'.repeat(128001) }) }), /size/);
  await assert.rejects(registry.register(null, { target: 'global', base: mother({ conventions: Array.from({ length: 101 }, (_, i) => rule(`rule-${i}`)) }) }));
  await assert.rejects(registry.integrate(root, integration(ref, { expectedRevision: -1 })));
  await assert.rejects(registry.query(null, { operation: 'bases', limit: 101 }));
  assert.equal((await registry.query(root, { operation: 'history' })).total, 0);
});

test('promover adaptación exige nueva versión y readopción explícita', async t => {
  const { registry, root, ref } = await setup(t);
  await registry.integrate(root, integration(ref, { decisions: [decision('tests', 'adopted', { text: 'Acuerdo promovido' })] }));
  const next = await registry.register(null, { target: 'global', base: mother({ version: '1.1.0', conventions: [rule('tests', { text: 'Acuerdo promovido' })] }) });
  assert.deepEqual((await registry.query(root, { operation: 'effective' })).base, ref);
  await registry.integrate(root, integration(next.ref, { expectedRevision: 1 }));
  const result = await registry.query(root, { operation: 'effective' });
  assert.equal(result.effective[0].adapted, false); assert.deepEqual(result.base, next.ref);
  assert.equal((await registry.query(root, { operation: 'effective', revision: 1 })).effective[0].adapted, true);
});
