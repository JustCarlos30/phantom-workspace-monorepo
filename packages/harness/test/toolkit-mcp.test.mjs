import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, rm, readFile, access } from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { Toolkit, toolkitTools } from '../src/toolkit-mcp.mjs';
import { Skills } from '../src/skills.mjs';
import { Knowledge } from '../src/knowledge.mjs';
import { cliFile } from '../src/package-info.mjs';
import { projectIdentity } from '../src/workspace.mjs';

function worktree(f) {
  execFileSync('git', ['-C', f.root, 'add', '.']);
  execFileSync('git', ['-C', f.root, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '--quiet', '-m', 'fixture']);
  const root = path.join(f.home, 'child');
  execFileSync('git', ['-C', f.root, 'worktree', 'add', '--quiet', '--detach', root]);
  return root;
}

test('tasks comparte proyecto entre worktrees, conserva el árbol y permite ámbito exacto', async t => {
  const f = await fixture(t), childRoot = worktree(f), data = path.join(f.home, 'state');
  const { workspace: _workspace, lane: _lane, ...fields } = f.spec;
  const childSpec = { ...fields, dependencies: [] };
  const parent = f.store.create({ ...f.spec, lane: 'coordinated', budget: { ...f.spec.budget, maxRepairs: 0 },
    coordination: { maxConcurrency: 1, children: [{ key: 'sum', ...childSpec }] } });
  const run = f.store.begin(parent.id, {}, f.root);
  const child = f.store.createChild(run.id, 'sum', { ...childSpec, workspace: childRoot, lane: 'direct' });
  const identity = await projectIdentity(f.root);
  assert.deepEqual(child.project, { id: identity.id, commonDir: identity.commonDir });
  assert.equal(child.contract.project, undefined);
  const toolkit = new Toolkit({ data }); t.after(() => toolkit.close());
  const call = args => toolkit.call('tasks', { workspace: f.root, ...args });
  const listed = await call({ operation: 'list' });
  const row = listed.tasks.find(task => task.id === child.id);
  assert.equal(listed.total, 2); assert.equal(row.workspace, childRoot);
  assert.deepEqual(row.project, child.project); assert.equal(row.parentTaskId, parent.id); assert.equal(row.childKey, 'sum');
  assert.equal((await call({ operation: 'list', scope: 'project' })).total, 2);
  assert.equal((await toolkit.call('tasks', { workspace: childRoot, operation: 'list', scope: 'project' })).total, 2);
  assert.equal((await call({ operation: 'list', scope: 'worktree' })).total, 1);
  assert.equal((await call({ operation: 'show', id: child.id })).workspace, childRoot);
  assert.equal((await call({ operation: 'events', id: child.id })).events[0].type, 'task.created');
  for (const operation of ['show', 'events']) await assert.rejects(call({ operation, id: child.id, scope: 'worktree' }), /task_scope/);
  await assert.rejects(call({ operation: 'list', scope: 'unknown' }), /scope/);
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, [cliFile, 'list', '--data', data, '--json', ...args], { encoding: 'utf8' }));
  assert.equal(cli('--workspace', f.root).length, 2);
  assert.deepEqual(cli('--workspace', f.root, '--scope', 'worktree').map(t => t.id), [parent.id]);
  assert.deepEqual(cli('--workspace', childRoot, '--scope', 'worktree').map(t => t.id), [child.id]);
  await rm(childRoot, { recursive: true });
  assert.equal((await call({ operation: 'show', id: child.id })).project.id, identity.id);
});

test('tareas antiguas desaparecidas se resuelven desde Knowledge sin escribir; otros proyectos quedan fuera', async t => {
  const f = await fixture(t), childRoot = worktree(f), data = path.join(f.home, 'state');
  const old = f.store.create({ ...f.spec, workspace: childRoot });
  delete old.project; f.store.saveTask(old);
  const knowledge = new Knowledge(path.join(data, 'knowledge.sqlite'));
  await knowledge.workspace(childRoot); knowledge.close();
  const knowledgeBefore = await readFile(path.join(data, 'knowledge.sqlite'));
  await rm(childRoot, { recursive: true });
  const other = path.join(f.home, 'other'); await mkdir(other); execFileSync('git', ['init', '--quiet', other]);
  const foreign = f.store.create({ ...f.spec, workspace: other });
  const legacyForeign = f.store.create({ ...f.spec, workspace: other }); delete legacyForeign.project; f.store.saveTask(legacyForeign);
  const missing = f.store.create(f.spec); delete missing.project; missing.contract.workspace = path.join(f.home, 'never-recorded'); f.store.saveTask(missing);
  const toolkit = new Toolkit({ data }); t.after(() => toolkit.close());
  const call = args => toolkit.call('tasks', { workspace: f.root, ...args });
  const rows = await call({ operation: 'list' });
  assert.deepEqual(rows.tasks.map(t => t.id), [old.id]);
  assert.deepEqual(rows.tasks[0].project, { id: (await projectIdentity(f.root)).id, commonDir: path.join(f.root, '.git') });
  assert.equal((await call({ operation: 'list', scope: 'worktree' })).total, 0);
  assert.equal((await call({ operation: 'show', id: old.id })).project.id, rows.tasks[0].project.id);
  assert.equal((await call({ operation: 'events', id: old.id })).total, 1);
  for (const task of [foreign, legacyForeign, missing]) {
    for (const operation of ['show', 'events']) await assert.rejects(call({ operation, id: task.id }), /task_scope/);
  }
  assert.equal(f.store.resolveProject(missing), null);
  assert.equal(f.store.task(old.id).project, undefined);
  assert.deepEqual(await readFile(path.join(data, 'knowledge.sqlite')), knowledgeBefore);
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, [cliFile, 'list', '--data', data, '--json', ...args], { encoding: 'utf8' }));
  assert.equal(cli().length, 4);
  assert.deepEqual(cli('--workspace', f.root).map(t => t.id), [old.id]);
  const fromOther = await toolkit.call('tasks', { workspace: other, operation: 'list' });
  assert.equal(fromOther.total, 2);
  await assert.rejects(toolkit.call('tasks', { workspace: other, operation: 'show', id: old.id }), /task_scope/);
  assert.deepEqual(f.store.migrateProjects({ dryRun: true }), { assigned: 2, unresolved: 1, already: 1 });
  assert.equal(f.store.task(old.id).project, undefined);
  assert.deepEqual(f.store.migrateProjects(), { assigned: 2, unresolved: 1, already: 1 });
  assert.deepEqual(f.store.task(old.id).project, rows.tasks[0].project);
  assert.deepEqual(f.store.migrateProjects(), { assigned: 0, unresolved: 1, already: 3 });
  assert.equal(f.store.events(old.id).filter(e => e.type === 'task.project_assigned').length, 1);
  assert.deepEqual(await readFile(path.join(data, 'knowledge.sqlite')), knowledgeBefore);
});

test('sin Knowledge una tarea antigua desaparecida queda unresolved y no crea la base', async t => {
  const f = await fixture(t), old = f.store.create(f.spec);
  delete old.project; old.contract.workspace = path.join(f.home, 'gone'); f.store.saveTask(old);
  assert.equal(f.store.resolveProject(old), null);
  assert.deepEqual(f.store.migrateProjects(), { assigned: 0, unresolved: 1, already: 0 });
  await assert.rejects(access(path.join(f.home, 'state', 'knowledge.sqlite')), { code: 'ENOENT' });
});

test('toolkit comparte memoria, citas y skills con el controlador sin ejecutar un motor', async t => {
  const f = await fixture(t), data = path.join(f.home, 'state');
  const knowledge = new Knowledge(path.join(data, 'knowledge.sqlite')), skills = new Skills(path.join(data, 'skills.sqlite'));
  const toolkit = new Toolkit({ data, client: 'claude' }); t.after(() => { toolkit.close(); skills.close(); knowledge.close(); });
  await knowledge.add(f.root, { key: 'policy', kind: 'rule', space: 'project', scope: '.', title: 'Norma privada', body: 'PROJECT_POLICY_VISIBLE' });
  const published = await skills.publish(f.root, { id: 'test-procedure', version: '1.0.0', description: 'Procedimiento para sumar', actions: ['sum.fix'],
    body: 'SKILL_BODY_LAZY', resources: [{ name: 'guide.txt', content: 'RESOURCE_BODY_LAZY' }], requiresTools: ['read'] });
  const runtime = await toolkit.call('tasks', { operation: 'runtime' }); assert.equal(runtime.managedEngine, 'opencode'); assert.equal(runtime.mode, 'toolkit');
  assert.ok(runtime.cli.includes(data)); assert.equal(f.store.list().length, 0);
  const context = await toolkit.call('context', { workspace: f.root, query: 'sum', path: 'sum.mjs' });
  assert.equal(context.memory.rules[0].body, 'PROJECT_POLICY_VISIBLE'); assert.ok(context.sources.length);
  const source = await toolkit.call('source', { workspace: f.root, citation: context.sources[0].citation });
  assert.equal(source.status, 'current');
  const resolved = await toolkit.call('skills_resolve', { workspace: f.root, action: 'sum.fix' });
  assert.equal(JSON.stringify(resolved).includes('SKILL_BODY_LAZY'), false);
  const loaded = await toolkit.call('skills_load', { workspace: f.root, ref: published.ref });
  assert.equal(loaded.body, 'SKILL_BODY_LAZY'); assert.equal(JSON.stringify(loaded).includes('RESOURCE_BODY_LAZY'), false);
  assert.equal(loaded.bindings.phantom_context.clientName, 'mcp__phantom__context');
  assert.equal(loaded.bindings.phantom_memory_add.clientName, 'mcp__phantom__memory_add');
  assert.equal(loaded.bindings.phantom_memory_query.tool, 'memory_query');
  assert.equal((await toolkit.call('skills_load', { workspace: f.root, ref: published.ref })).body, loaded.body, 'No se deduplica entre contextos nativos desconocidos');
  assert.equal((await toolkit.call('skills_resource', { workspace: f.root, ref: published.ref, name: 'guide.txt' })).content, 'RESOURCE_BODY_LAZY');
  await writeFile(path.join(f.root, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n');
  assert.equal((await toolkit.call('source', { workspace: f.root, citation: context.sources[0].citation })).status, 'stale');
  await skills.retire(f.root, 'test-procedure', '1.0.0');
  await assert.rejects(toolkit.call('skills_load', { workspace: f.root, ref: published.ref }), /skill_retired/);
});

test('proyectos y tareas están acotados; solo memoria y convencions exponen mutaciones y las tareas no admiten cierre', async t => {
  const f = await fixture(t), other = path.join(f.home, 'other'); await mkdir(other); execFileSync('git', ['init', '--quiet', other]);
  const ownTask = f.store.create(f.spec), foreign = f.store.create({ ...f.spec, workspace: other });
  const bound = new Toolkit({ data: path.join(f.home, 'state'), workspace: f.root }); t.after(() => bound.close());
  assert.equal((await bound.call('tasks', { operation: 'list' })).tasks.length, 1);
  assert.equal((await bound.call('tasks', { operation: 'show', id: ownTask.id })).status, 'ready');
  await assert.rejects(bound.call('tasks', { operation: 'show', id: foreign.id }), /task_scope/);
  await assert.rejects(bound.call('context', { workspace: other, query: 'sum' }), /workspace_scope/);
  await assert.rejects(bound.call('context', { path: '../outside' }), /fuera del ámbito/);
  await assert.rejects(bound.call('tasks', { operation: 'complete', id: ownTask.id }), /operation/);
  assert.deepEqual(toolkitTools.filter(t => !t.annotations.readOnlyHint).map(t => t.name), ['memory_add', 'memory_edit', 'memory_retire', 'conventions_register', 'conventions_integrate']);
  assert.deepEqual(toolkitTools.filter(t => t.annotations.destructiveHint).map(t => t.name), ['memory_retire']);
  assert.equal(f.store.task(ownTask.id).status, 'ready');
});

test('MCP stdio sirve herramientas desde la CLI sin OpenCode en PATH y cierra limpiamente', { timeout: 20000 }, async t => {
  const f = await fixture(t), data = path.join(f.home, 'state');
  const child = spawn(process.execPath, [cliFile, 'mcp', '--data', data, '--workspace', f.root, '--client', 'codex'],
    { env: { ...process.env, PATH: '/usr/bin:/bin' }, stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => child.kill());
  const pending = new Map(); let id = 0, stderr = '';
  child.stderr.on('data', c => { stderr += c; });
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => { const value = JSON.parse(line), waiter = pending.get(value.id); if (waiter) { pending.delete(value.id); value.error ? waiter.reject(new Error(value.error.message)) : waiter.resolve(value.result); } });
  const exited = new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  const request = (method, params) => new Promise((resolve, reject) => {
    const requestId = ++id; pending.set(requestId, { resolve, reject });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }) + '\n');
  });
  const initialized = await request('initialize', { protocolVersion: '2025-03-26', clientInfo: { name: 'probe', version: '1' }, capabilities: {} });
  assert.equal(initialized.serverInfo.name, 'phantom-harness'); assert.match(initialized.instructions, /ejecutor es Claude Code para modelos claude-code\/<modelo> y OpenCode para el resto/);
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const advertised = (await request('tools/list')).tools;
  assert.equal(advertised.length, 14);
  for (const name of ['conventions_register', 'conventions_integrate', 'conventions_query']) {
    const definition = advertised.find(tool => tool.name === name);
    assert.equal(definition.annotations.readOnlyHint, name === 'conventions_query');
    assert.equal(definition.annotations.destructiveHint, false);
    assert.equal(definition.annotations.openWorldHint, false);
    assert.equal(definition.inputSchema.additionalProperties, false);
    if (name !== 'conventions_query') assert.equal(definition.annotations.idempotentHint, false);
  }
  const runtime = await request('tools/call', { name: 'tasks', arguments: { operation: 'runtime' } });
  assert.equal(JSON.parse(runtime.content[0].text).client, 'codex');
  const context = await request('tools/call', { name: 'context', arguments: { query: 'sum', path: 'sum.mjs' } });
  assert.equal(context.isError, undefined, JSON.stringify(context)); assert.ok(JSON.parse(context.content[0].text).sources.length);
  const sources = [{ kind: 'conversation', value: 'Acuerdo de prueba MCP' }];
  const scope = { actions: ['change.validate'], paths: ['.'] };
  const base = { id: 'portable', version: '1.0.0', description: 'Base por MCP', conventions: [
    { id: 'tests', text: 'Probar cambios', scope, sources, checks: [], conflictsWith: [] },
  ] };
  const call = (name, args) => request('tools/call', { name, arguments: args });
  const decode = result => { assert.equal(result.isError, undefined, JSON.stringify(result)); return JSON.parse(result.content[0].text); };
  const registered = decode(await call('conventions_register', { target: 'global', base }));
  assert.equal(registered.ref.scope, 'global');
  assert.equal(decode(await call('conventions_query', { operation: 'base', ref: registered.ref })).base.id, 'portable');
  const integration = { base: registered.ref, expectedRevision: 0, reason: 'Adopción explícita', sources, localConventions: [], decisions: [
    { conventionId: 'tests', state: 'adopted', reason: 'Acordado', sources, scope, checks: [] },
  ] };
  assert.equal(decode(await call('conventions_integrate', integration)).revision, 1);
  const effective = decode(await call('conventions_query', { operation: 'effective', action: 'change.validate', path: 'sum.mjs' }));
  assert.equal(effective.effective[0].id, 'tests'); assert.match(effective.execution, /declarative_only/);
  assert.equal((await call('conventions_integrate', integration)).isError, true);
  assert.equal((await call('conventions_register', { target: 'global', base: { ...base, description: 'Mutación' } })).isError, true);
  assert.equal((await call('conventions_register', { target: 'global', base, unexpected: true })).isError, true);
  assert.equal((await call('conventions_query', { operation: 'effective', path: '../outside' })).isError, true);
  assert.equal((await call('conventions_query', { operation: 'base', ref: { ...registered.ref, sha256: '0'.repeat(64) } })).isError, true);
  const revised = { ...integration, expectedRevision: 1, decisions: [{ ...integration.decisions[0], state: 'excepted', reason: 'Excepción explícita' }] };
  assert.equal(decode(await call('conventions_integrate', revised)).revision, 2);
  assert.equal(decode(await call('conventions_query', { operation: 'effective' })).effective.length, 0);
  const history = decode(await call('conventions_query', { operation: 'history' }));
  assert.deepEqual(history.history.map(r => r.revision), [2, 1]);
  assert.equal(decode(await call('conventions_query', { operation: 'effective', revision: 1 })).effective.length, 1);
  assert.equal(f.store.list().length, 0);
  child.stdin.end(); assert.equal(await exited, 0, stderr); lines.close();
});

test('skills_resolve enumera con list:true y pagina con offset sin cambiar la búsqueda', async t => {
  const f = await fixture(t), data = path.join(f.home, 'state');
  const skills = new Skills(path.join(data, 'skills.sqlite')), toolkit = new Toolkit({ data, client: 'claude' });
  t.after(() => { toolkit.close(); skills.close(); });
  const ids = Array.from({ length: 23 }, (_, index) => `skill-${String(index).padStart(2, '0')}`);
  for (const id of ids) await skills.publish(null, { id, version: '1.0.0', description: `Procedimiento ${id}`, actions: [id === 'skill-07' ? 'sum.fix' : 'other.do'], body: `BODY_${id}` });
  // Sin vocales en id ni descripción: una consulta por vocales no la encuentra; la enumeración sí.
  await skills.publish(f.root, { id: 'xyz', version: '1.0.0', description: 'ZZZ', actions: ['xyz.zzz'], body: 'BODY_xyz' });
  const call = args => toolkit.call('skills_resolve', { workspace: f.root, ...args });

  const first = await call({ list: true });
  assert.equal(first.total, 24); assert.equal(first.offset, 0); assert.equal(first.skills.length, 20); assert.equal(first.truncated, true);
  const second = await call({ list: true, offset: 20 });
  assert.equal(second.total, 24); assert.equal(second.offset, 20); assert.equal(second.skills.length, 4); assert.equal(second.truncated, false);
  const listed = [...first.skills, ...second.skills];
  assert.deepEqual(listed.map(skill => skill.ref.id), [...ids, 'xyz'], 'orden estable: generales por id y después las del proyecto');
  assert.equal(listed.at(-1).ref.scope.startsWith('project:'), true);
  assert.equal(JSON.stringify(listed).includes('BODY_'), false, 'enumerar no entrega cuerpos');
  const all = await call({ list: true, limit: 100 });
  assert.deepEqual(all.skills, listed); assert.equal(all.truncated, false);
  assert.deepEqual((await call({ list: true, offset: 24 })).skills, []);
  assert.equal((await call({ list: true, offset: 24 })).truncated, false);
  // list admite los filtros de siempre, y pagina dentro del filtro.
  assert.deepEqual((await call({ list: true, action: 'sum.fix' })).skills.map(skill => skill.ref.id), ['skill-07']);
  const filtered = await call({ list: true, action: 'other.do', limit: 5, offset: 20 });
  assert.equal(filtered.total, 22); assert.deepEqual(filtered.skills.map(skill => skill.ref.id), ['skill-21', 'skill-22']);

  // El uso actual no cambia: exige action o query, 8 por defecto, 20 como máximo, y la misma página sin offset.
  await assert.rejects(call({}), /Indica action o query/);
  await assert.rejects(call({ list: false }), /Indica action o query/);
  await assert.rejects(call({ query: 'skill', limit: 21 }), /limit debe estar entre 1 y 20/);
  const search = await call({ query: 'procedimiento' });
  assert.equal(search.skills.length, 8); assert.equal(search.total, 23); assert.equal(search.truncated, true); assert.equal(search.offset, 0);
  assert.deepEqual((await call({ query: 'procedimiento', limit: 20, offset: 20 })).skills.map(skill => skill.ref.id), ['skill-20', 'skill-21', 'skill-22']);
  assert.equal((await call({ query: 'a e i o u', limit: 20 })).total, 23, 'la consulta por vocales que usaba la app no ve la skill sin vocales');
  await assert.rejects(call({ list: true, limit: 101 }), /limit debe estar entre 1 y 100/);
  await assert.rejects(call({ list: true, offset: -1 }), /offset/);
  await assert.rejects(call({ list: 'true' }), /list debe ser booleano/);
  await assert.rejects(call({ list: true, extra: 1 }));
  const schema = toolkitTools.find(tool => tool.name === 'skills_resolve').inputSchema;
  assert.equal(schema.properties.list.type, 'boolean'); assert.equal(schema.properties.offset.minimum, 0); assert.deepEqual(schema.required, []);
});
