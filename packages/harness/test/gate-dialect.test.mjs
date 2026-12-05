import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { contract } from '../src/contract.mjs';
import { authorize, startGate } from '../src/gate.mjs';
import { opencodeDialect } from '../integrations/opencode/dialect.mjs';

const claudeDialect = {
  name: 'claude-test',
  classify(tool, args) {
    if (['Read', 'Glob', 'Grep'].includes(tool)) return { kind: 'read', path: args.file_path ?? args.path ?? '.' };
    if (tool === 'Edit' || tool === 'Write') return { kind: 'write', create: tool === 'Write', paths: () => [args.file_path] };
    if (tool === 'Bash') return { kind: 'shell', command: args.command };
    return null;
  },
};

async function fixture(t) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'phantom-gate-dialect-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'file.mjs'), 'export const value = 1;\n');
  const spec = contract({ goal: 'Autorizar acciones neutrales', lane: 'direct', workspace: root, scope: ['file.mjs'],
    checks: [{ name: 'test', argv: ['node', '--test', 'check.mjs'] }], shell: { commands: ['git status --short'] } });
  return { root, spec };
}

test('authorize aplica root, scope y carril al dialecto alternativo', async t => {
  const { root, spec } = await fixture(t);
  for (const [tool, args] of [['Read', { file_path: path.join(root, 'file.mjs') }], ['Glob', { path: root }], ['Grep', { path: '.' }]]) {
    assert.deepEqual(await authorize(root, spec, tool, args, claudeDialect), []);
  }
  assert.deepEqual(await authorize(root, spec, 'Edit', { file_path: 'file.mjs' }, claudeDialect), ['file.mjs']);
  await assert.rejects(authorize(root, spec, 'Edit', { file_path: 'other.mjs' }, claudeDialect), { message: 'Edición fuera del alcance: other.mjs' });
  const inspect = contract({ goal: spec.goal, workspace: root, lane: 'inspect' });
  await assert.rejects(authorize(root, inspect, 'Edit', { file_path: 'file.mjs' }, claudeDialect), { message: 'El mandato solo permite lectura' });
  await assert.rejects(authorize(root, spec, 'Unknown', {}, claudeDialect), { message: 'Herramienta fuera del contrato de etapa 1: Unknown' });
  await assert.rejects(authorize(root, spec, 'Read', { file_path: '../outside' }, claudeDialect), /Ruta fuera del ámbito permitido/);
  await assert.rejects(authorize(root, spec, 'Write', { file_path: 'file.mjs' }, claudeDialect), { message: 'Usa edit para modificar un archivo existente' });
  assert.deepEqual(await authorize(root, spec, 'Bash', { command: 'git status --short' }, claudeDialect), spec.scope);
});

test('los nombres OpenCode solo se autorizan con su dialecto', async t => {
  const { root, spec } = await fixture(t);
  for (const tool of ['edit', 'read']) {
    const args = { filePath: 'file.mjs' };
    await assert.rejects(authorize(root, spec, tool, args, claudeDialect), { message: `Herramienta fuera del contrato de etapa 1: ${tool}` });
    assert.deepEqual(await authorize(root, spec, tool, args), tool === 'edit' ? ['file.mjs'] : []);
  }
});

test('startGate aplica el dialecto una vez por /before y conserva la acción para /after', async t => {
  const { root, spec } = await fixture(t);
  let classifications = 0, readiness = 0, policies = 0;
  const invalidated = [];
  const dialect = { ...claudeDialect, classify(tool, args) { classifications++; return claudeDialect.classify(tool, args); } };
  const gate = await startGate({ root, spec, dialect,
    skills: { assertReady() { readiness++; } },
    knowledge: {
      async assertPolicy(r, scope) { assert.equal(r, root); assert.deepEqual(scope, spec.scope); policies++; },
      async invalidate(r, paths) { assert.equal(r, root); invalidated.push(paths); },
    },
  });
  t.after(() => gate.close());
  gate.bind('session');
  const send = (endpoint, data = {}) => fetch(`${gate.url}${endpoint}`, { method: 'POST',
    headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'session', ...data }) });
  assert.equal((await send('/before', { tool: 'Edit', callID: 'inside', args: { file_path: 'file.mjs' } })).status, 200);
  const outside = await send('/before', { tool: 'Edit', callID: 'outside', args: { file_path: 'other.mjs' } });
  assert.equal(outside.status, 403);
  const rejected = await outside.json();
  assert.equal(rejected.error, 'Edición fuera del alcance: other.mjs');
  assert.match(rejected.guidance, /revisión del contrato/);
  assert.equal(classifications, 2);
  assert.equal(readiness, 2);
  assert.equal(policies, 2);
  assert.equal((await send('/after', { tool: 'Read', callID: 'inside', output: 'Edición aplicada' })).status, 200);
  assert.deepEqual(invalidated, [['file.mjs']]);
  const { context } = await (await send('/compacting')).json();
  assert.ok(context.join('\n').includes('Archivos ya editados en este intento:\n- file.mjs'));
  assert.equal(classifications, 2);
});

for (const [name, dialect, tool, key] of [['claude', claudeDialect, 'Edit', 'file_path'], ['opencode', opencodeDialect, 'edit', 'filePath']]) {
  test(`el gate HTTP orienta rechazos de rutas y autoriza la llamada corregida (${name})`, async t => {
    const { root, spec } = await fixture(t);
    const gate = await startGate({ root, spec, dialect });
    t.after(() => gate.close());
    gate.bind('session');
    const send = (endpoint, data) => fetch(`${gate.url}${endpoint}`, { method: 'POST',
      headers: { Authorization: `Bearer ${gate.token}` }, body: JSON.stringify({ sessionID: 'session', ...data }) });
    const readTool = name === 'claude' ? 'Read' : 'read';
    const readKey = name === 'claude' ? 'file_path' : 'filePath';
    const escape = await send('/before', { tool: readTool, callID: 'r1', args: { [readKey]: '../outside' } });
    assert.equal(escape.status, 403);
    const escaped = await escape.json();
    assert.match(escaped.error, /Ruta fuera del ámbito permitido/);
    assert.ok(escaped.guidance.includes(root));
    const absolute = await send('/before', { tool, callID: 'w1', args: { [key]: '/elsewhere/original/file.mjs' } });
    assert.equal(absolute.status, 403);
    assert.match((await absolute.json()).guidance, /Escritura/);
    const other = await send('/before', { tool, callID: 'w2', args: { [key]: path.join(root, 'other.mjs') } });
    assert.equal(other.status, 403);
    assert.equal((await other.json()).error, 'Edición fuera del alcance: other.mjs');
    await assert.rejects(readFile(path.join(root, 'other.mjs')), { code: 'ENOENT' });
    assert.equal((await send('/before', { tool, callID: 'w3', args: { [key]: path.join(root, 'file.mjs') } })).status, 200);
    assert.equal(await readFile(path.join(root, 'file.mjs'), 'utf8'), 'export const value = 1;\n');
  });
}

test('errores ajenos a rutas no reciben guidance', async t => {
  const { root, spec } = await fixture(t);
  const gate = await startGate({ root, spec, dialect: claudeDialect });
  t.after(() => gate.close());
  gate.bind('session');
  const res = await fetch(`${gate.url}/before`, { method: 'POST', headers: { Authorization: `Bearer ${gate.token}` },
    body: JSON.stringify({ sessionID: 'session', tool: 'Unknown', callID: 'u', args: {} }) });
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: 'Herramienta fuera del contrato de etapa 1: Unknown' });
});

test('opencodeDialect clasifica herramientas y conserva sus argumentos neutrales', () => {
  assert.equal(opencodeDialect.name, 'opencode');
  assert.equal(opencodeDialect.classify('Unknown', {}), null);
  assert.deepEqual(opencodeDialect.classify('bash', { command: 'git status --short', workdir: '.' }), { kind: 'shell', command: 'git status --short', workdir: '.' });
  for (const tool of ['read', 'glob', 'grep', 'list']) {
    assert.deepEqual(opencodeDialect.classify(tool, { filePath: 'first', path: 'second' }), { kind: 'read', path: 'first' });
    assert.deepEqual(opencodeDialect.classify(tool, { path: 'second' }), { kind: 'read', path: 'second' });
    assert.deepEqual(opencodeDialect.classify(tool, {}), { kind: 'read', path: '.' });
  }
  for (const tool of ['edit', 'write']) {
    const action = opencodeDialect.classify(tool, { filePath: 'file.mjs' });
    assert.equal(action.kind, 'write');
    assert.equal(action.create, tool === 'write');
    assert.deepEqual(action.paths(), ['file.mjs']);
  }
  const patch = opencodeDialect.classify('apply_patch', { patchText: '*** Begin Patch\n*** Add File: new.mjs\n*** Update File: file.mjs\n*** Move to: moved.mjs\n*** Delete File: old.mjs\n*** End Patch' });
  assert.equal(patch.kind, 'write');
  assert.equal(patch.create, false);
  assert.deepEqual(patch.paths(), ['new.mjs', 'file.mjs', 'moved.mjs', 'old.mjs']);
  for (const tool of ['phantom_context', 'phantom_source']) assert.deepEqual(opencodeDialect.classify(tool, {}), { kind: 'knowledge' });
  for (const method of ['resolve', 'load', 'resource']) assert.deepEqual(opencodeDialect.classify(`phantom_skills_${method}`, {}), { kind: 'skill', method });
});

test('los errores de parche se evalúan después del carril', async t => {
  const { root, spec } = await fixture(t);
  const inspect = contract({ goal: spec.goal, workspace: root, lane: 'inspect' });
  for (const [args, message] of [[{}, 'Parche inválido'], [{ patchText: '*** Begin Patch\n*** End Patch' }, 'Parche sin rutas identificables']]) {
    const action = opencodeDialect.classify('apply_patch', args);
    assert.equal(action.kind, 'write');
    assert.throws(() => action.paths(), { message });
    await assert.rejects(authorize(root, inspect, 'apply_patch', args), { message: 'El mandato solo permite lectura' });
    await assert.rejects(authorize(root, spec, 'apply_patch', args), { message });
  }
});
