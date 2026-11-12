import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture } from './helpers.mjs';
import { Skills, SkillSession } from '../src/skills.mjs';
import { skillHash, readSkillPackage, skillRequirements } from '../src/skill-format.mjs';
import { projectIdentity, snapshot } from '../src/workspace.mjs';
import { startGate } from '../src/gate.mjs';
import { execute } from '../src/runtime.mjs';
import { contract } from '../src/contract.mjs';

const definition = (id = 'procedure', extra = {}) => ({ id, version: '1.0.0', description: `Procedimiento ${id}`, actions: ['change.validate'], body: 'Regla privada: conserva el contrato y verifica el resultado.', ...extra });
async function setup(t) {
  const f = await fixture(t), registry = new Skills(path.join(f.home, 'state/skills.sqlite'));
  t.after(() => registry.close());
  const identity = await projectIdentity(f.root);
  return { ...f, registry, project: identity.id };
}

test('catálogo combina general/proyecto, comparte worktrees y separa repositorios homónimos', async t => {
  const f = await setup(t);
  const global = await f.registry.publish(null, definition('general/procedure'));
  const local = await f.registry.publish(f.root, definition('project/convention', { body: 'Convención de este proyecto.' }));
  const other = path.join(f.home, 'other', path.basename(f.root)); await mkdir(other, { recursive: true }); execFileSync('git', ['init', '--quiet', other]);
  const worktree = path.join(f.home, 'review');
  execFileSync('git', ['worktree', 'add', '--orphan', '-b', 'skills-review', worktree], { cwd: f.root, stdio: 'pipe' });
  assert.equal((await projectIdentity(worktree)).id, f.project);
  assert.notEqual((await projectIdentity(other)).id, f.project);
  assert.deepEqual((await f.registry.list(worktree)).map(m => m.ref.id), ['general/procedure', 'project/convention']);
  assert.deepEqual((await f.registry.list(other)).map(m => m.ref.id), ['general/procedure']);
  const otherProject = (await projectIdentity(other)).id;
  assert.equal(f.registry.get(otherProject, global.ref).manifest.id, 'general/procedure');
  assert.throws(() => f.registry.get(otherProject, local.ref), /skill_scope/);
});

test('versiones inmutables: actualizar afecta al siguiente intento; retirar invalida el actual', async t => {
  const f = await setup(t), first = await f.registry.publish(null, definition());
  const current = new SkillSession(f.registry, f.project); current.prepare({ actions: ['change.validate'] });
  await assert.rejects(f.registry.publish(null, definition('procedure', { body: 'Cambio bajo la misma versión' })), /skill_immutable/);
  const next = await f.registry.publish(null, definition('procedure', { version: '2.0.0', body: 'Convención nueva.' }));
  current.assertReady(); assert.equal(current.resolve({ action: 'change.validate' }).skills[0].ref.version, '1.0.0');
  assert.equal(new SkillSession(f.registry, f.project).prepare({ actions: ['change.validate'] }).required[0].ref.version, '2.0.0');
  const pinned = new SkillSession(f.registry, f.project).prepare({ actions: ['change.validate'], required: [first.ref] });
  assert.equal(pinned.required[0].ref.version, '1.0.0');
  await f.registry.publish(null, definition()); // republicar idéntico no hace rollback
  assert.equal((await f.registry.select(null, 'procedure')).ref.version, '2.0.0');
  await f.registry.retire(null, 'procedure', '1.0.0');
  assert.throws(() => current.assertReady(), /skill_retired/);
  assert.throws(() => new SkillSession(f.registry, f.project).prepare({ required: [first.ref] }), /skill_retired/);
  assert.equal(f.registry.get(f.project, next.ref).manifest.body, 'Convención nueva.');
  await assert.rejects(f.registry.activate(null, 'procedure', '1.0.0'), /retirada/);
});

test('descubrimiento sin cuerpos, recursos lazy, deduplicación y recarga explícita', async t => {
  const f = await setup(t), body = 'INSTRUCCIÓN PRIVADA UTF-8: precisión.', content = 'RECURSO PRIVADO: ejemplos de índice.';
  await f.registry.publish(null, definition('procedure', { body, resources: [{ name: 'references/index.md', content, mediaType: 'text/markdown' }] }));
  const events = [], session = new SkillSession(f.registry, f.project, { record: (type, data) => events.push({ type, data }) });
  const prepared = session.prepare({}); assert.deepEqual(prepared.required, []);
  const resolved = session.resolve({ query: 'procedure' });
  assert.equal(JSON.stringify(resolved).includes(body), false); assert.equal(JSON.stringify(resolved).includes(content), false);
  const ref = resolved.skills[0].ref;
  const loaded = session.load({ ref }); assert.equal(loaded.body, body); assert.equal(loaded.resources[0].sha256, skillHash(content));
  assert.equal(JSON.stringify(loaded).includes(content), false);
  const bytes = session.bytes;
  assert.equal(session.load({ ref }).status, 'already_loaded'); assert.equal(session.bytes, bytes);
  assert.equal(session.resource({ ref, name: 'references/index.md' }).content, content);
  assert.equal(session.resource({ ref, name: 'references/index.md' }).status, 'already_loaded');
  assert.equal(session.load({ ref, reload: true }).body, body);
  assert.equal(session.bytes, 2 * Buffer.byteLength(body) + Buffer.byteLength(content));
  assert.ok(events.some(e => e.type === 'skill.reused'));
  assert.throws(() => session.resource({ ref, name: '../outside' }), /segura/);
  assert.throws(() => session.resource({ ref, name: 'missing.md' }), /skill_resource_missing/);
  f.registry.db.prepare('UPDATE skill_versions SET document=? WHERE id=?').run('{}', 'procedure');
  assert.throws(() => session.assertReady(), /skill_integrity/);
});

test('presupuesto, capacidades incompatibles y conflictos no se ocultan con truncamiento', async t => {
  const f = await setup(t);
  await f.registry.publish(null, definition('large', { body: 'x'.repeat(2000) }));
  assert.throws(() => new SkillSession(f.registry, f.project).prepare({ actions: ['change.validate'], maxBytes: 1024 }), /skill_budget/);
  const unavailable = await f.registry.publish(null, definition('index', { actions: ['code.locate'], requiresTools: ['phantom_context'] }));
  assert.throws(() => new SkillSession(f.registry, f.project).prepare({ required: [unavailable.ref] }), /skill_incompatible/);
  assert.equal(new SkillSession(f.registry, f.project, { tools: ['phantom_context'] }).prepare({ actions: ['code.locate'] }).required.length, 1);
  await f.registry.publish(f.root, definition('large', { body: 'Otra definición.' }));
  assert.throws(() => new SkillSession(f.registry, f.project).prepare({ actions: ['change.validate'] }), /skill_conflict/);
  assert.throws(() => skillRequirements({ required: [unavailable.ref, { ...unavailable.ref, version: '2.0.0' }] }), /skill_version_conflict/);
});

test('una respuesta MCP perdida no causa deduplicación antes de confirmar la entrega', async t => {
  const f = await setup(t), published = await f.registry.publish(null, definition('delivery', { resources: [{ name: 'guide.txt', content: 'Guía' }] }));
  const session = new SkillSession(f.registry, f.project); session.prepare({}); session.resolve({ action: 'change.validate' });
  const args = { ref: published.ref };
  assert.equal(session.load(args, 'mcp_pending').status, 'loaded');
  assert.deepEqual(session.snapshot().references, []);
  assert.throws(() => session.resource({ ...args, name: 'guide.txt' }), /skill_not_loaded/);
  assert.equal(session.load(args, 'mcp_pending').status, 'loaded', 'Debe reenviar tras una entrega incierta');
  session.acknowledge('load', args);
  assert.equal(session.load(args, 'mcp_pending').status, 'already_loaded');
  const resource = { ...args, name: 'guide.txt' };
  assert.equal(session.resource(resource, 'mcp_pending').status, 'loaded');
  assert.equal(session.resource(resource, 'mcp_pending').status, 'loaded');
  session.acknowledge('resource', resource);
  assert.equal(session.resource(resource, 'mcp_pending').status, 'already_loaded');
});

test('dos ámbitos con el mismo paquete no duplican instrucciones; un fallo de evidencia bloquea', async t => {
  const f = await setup(t), entry = definition();
  const a = await f.registry.publish(null, entry), b = await f.registry.publish(f.root, entry);
  const session = new SkillSession(f.registry, f.project);
  session.prepare({ required: [a.ref, b.ref] });
  assert.equal(session.bytes, Buffer.byteLength(entry.body)); session.assertReady();
  assert.equal(session.snapshot().loaded.filter(p => p.body).length, 1);
  const automatic = new SkillSession(f.registry, f.project).prepare({ actions: ['change.validate'] });
  assert.equal(automatic.required.length, 1); assert.equal(automatic.required[0].ref.scope, b.ref.scope);
  const broken = new SkillSession(f.registry, f.project, { record: () => { throw new Error('disco lleno'); } });
  assert.throws(() => broken.prepare({ required: [a.ref] }), /skill_evidence/);
  assert.throws(() => broken.assertReady(), /skill_evidence/);
});

test('una capacidad requerida ausente bloquea antes del modelo y queda registrada', async t => {
  const f = await setup(t), task = f.store.create({ ...f.spec, skills: { actions: ['commit.prepare'] } });
  const result = await execute(f.store, task.id, { model: 'fixture/model', knowledge: false, skills: f.registry, artifacts: path.join(f.home, 'artifacts') });
  assert.equal(result.status, 'blocked'); assert.match(result.reason, /skill_required_missing/);
  const run = f.store.run(result.latestRun); assert.equal(run.turns, 0); assert.equal(run.sessionId, null);
  assert.match(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), /a - b/);
  assert.ok(f.store.events(task.id).some(e => e.type === 'skills.resolved'));
});

test('MCP exige autorización de herramienta, respeta sesión y rechaza retiradas antes del efecto', async t => {
  const f = await setup(t), entry = await f.registry.publish(null, definition());
  const session = new SkillSession(f.registry, f.project); session.prepare({});
  const task = f.store.create(f.spec), run = f.store.begin(task.id, await snapshot(f.root), f.root);
  const gate = await startGate({ store: f.store, runId: run.id, root: f.root, spec: task.contract, skills: session }); t.after(() => gate.close()); gate.bind('session');
  const send = (route, body) => fetch(`${gate.url}${route}`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const rpc = async (method, params) => (await send('/mcp/skills', { jsonrpc: '2.0', id: 1, method, params })).json();
  assert.equal((await rpc('initialize', { protocolVersion: '2025-03-26' })).result.protocolVersion, '2025-03-26');
  assert.equal((await rpc('tools/list')).result.tools.length, 3);
  assert.equal((await rpc('tools/call', { name: 'resolve', arguments: { action: 'change.validate' } })).result.isError, true);
  const before = async (tool, callID, args) => (await send('/before', { sessionID: 'session', tool, callID, args })).status;
  assert.equal(await before('phantom_skills_resolve', 'resolve', { action: 'change.validate' }), 200);
  const resolved = await rpc('tools/call', { name: 'resolve', arguments: { action: 'change.validate' } });
  assert.equal(JSON.parse(resolved.result.content[0].text).skills[0].ref.sha256, entry.ref.sha256);
  assert.equal((await rpc('tools/call', { name: 'resolve', arguments: { action: 'change.validate' } })).result.isError, true, 'No se reutiliza una autorización consumida');
  assert.equal(await before('phantom_skills_load', 'load', { ref: entry.ref }), 200);
  assert.equal(JSON.parse((await rpc('tools/call', { name: 'load', arguments: { ref: { version: entry.ref.version, id: entry.ref.id, scope: entry.ref.scope, sha256: entry.ref.sha256 } } })).result.content[0].text).status, 'loaded');
  await f.registry.retire(null, 'procedure', '1.0.0');
  assert.equal(await before('edit', 'edit', { filePath: 'sum.mjs', oldString: '-', newString: '+' }), 403);
  assert.equal(f.store.run(run.id).tools, 2);
  f.store.finish(run.id, 'blocked', 'retirada');
  assert.equal((await rpc('tools/call', { name: 'load', arguments: { ref: entry.ref } })).result.isError, true);
});

test('CLI importa un paquete, conserva el contenido y resuelve referencias utilizables en contratos', async t => {
  const f = await setup(t), base = path.join(f.home, 'package'); await mkdir(base);
  await writeFile(path.join(base, 'SKILL.md'), '# Convención\nContenido para la prueba.\n');
  await writeFile(path.join(base, 'guide.md'), 'Guía selectiva.');
  const manifest = { ...definition('cli-procedure'), bodyFile: 'SKILL.md', resources: [{ name: 'references/guide.md', file: 'guide.md' }] }; delete manifest.body;
  const file = path.join(base, 'skill.json'); await writeFile(file, JSON.stringify(manifest));
  assert.equal((await readSkillPackage(file)).body, '# Convención\nContenido para la prueba.\n');
  const bin = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url)), data = path.join(f.home, 'cli-state');
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, [bin, ...args, '--data', data], { encoding: 'utf8' }));
  const published = cli('skill-publish', file, '--global');
  const resolved = cli('skill-resolve', 'change.validate', '--workspace', f.root);
  assert.deepEqual(resolved.skills[0].ref, published.ref);
  const spec = contract({ ...f.spec, skills: { actions: ['change.validate'], required: [published.ref] } });
  assert.deepEqual(spec.skills.required[0], published.ref);
  assert.equal(cli('skill-list', '--global').length, 1);
  assert.equal(cli('skill-show', 'cli-procedure', '--global').manifest.resources[0].content, 'Guía selectiva.');
  assert.equal(cli('skill-retire', 'cli-procedure', '--version', '1.0.0', '--global').state, 'retired');
  assert.equal(cli('skill-list', '--global').length, 0);
  assert.equal(cli('skill-list', '--global', '--all-versions')[0].state, 'retired');
  await writeFile(file, JSON.stringify({ ...manifest, bodyFile: '../secret.md' }));
  await assert.rejects(readSkillPackage(file), /segura/);
});
