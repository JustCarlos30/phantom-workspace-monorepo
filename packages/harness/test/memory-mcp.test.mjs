import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { Toolkit, toolkitTools, toolkitInstructions } from '../src/toolkit-mcp.mjs';
import { cliFile } from '../src/package-info.mjs';

const rule = (body = 'Propagar errores') => ({ key: 'errors', kind: 'rule', title: 'Errores', body });
const fact = () => ({ key: 'sum', kind: 'fact', title: 'Implementación', body: 'sum resta', scope: 'sum.mjs', evidence: ['sum.mjs'] });
function open(t, f, options = {}) {
  const toolkit = new Toolkit({ data: path.join(f.home, 'state'), ...options });
  t.after(() => toolkit.close());
  return toolkit;
}

test('Toolkit: memoria persistida, reapertura, CAS entre clientes, paginación y retiro con historia', async t => {
  const f = await fixture(t), data = path.join(f.home, 'state');
  const first = new Toolkit({ data, workspace: f.root });
  let added;
  try { added = await first.call('memory_add', { memory: rule() }); }
  finally { first.close(); }
  const toolkit = open(t, f, { workspace: f.root }), concurrent = open(t, f, { workspace: f.root });
  const query = args => toolkit.call('memory_query', args);
  assert.equal((await query({ operation: 'get', id: added.id })).body, added.body);
  assert.equal((await query({ operation: 'get', id: 'errors' })).id, added.id);
  const second = await toolkit.call('memory_add', { memory: { ...rule(), key: 'another' } });
  assert.deepEqual((await query({ operation: 'list', limit: 1 })).memories.map(r => r.id), [added.id]);
  const page = await query({ operation: 'list', limit: 1, offset: 1 });
  assert.deepEqual(page.memories.map(r => r.id), [second.id]);
  assert.equal(page.total, 2); assert.equal(page.truncated, false); assert.equal(page.offset, 1);
  assert.equal((await query({ operation: 'list', limit: 1 })).truncated, true);
  assert.deepEqual((await query({ operation: 'list', offset: 10 })).memories, []);
  const changed = await toolkit.call('memory_edit', { id: added.id, revision: 1, memory: rule('Propagar con contexto'), reason: 'Corrección explícita' });
  assert.equal(changed.revision, 2);
  await assert.rejects(concurrent.call('memory_edit', { id: added.id, revision: 1, memory: rule('Antigua'), reason: 'Conflicto' }), /memory_conflict/);
  await assert.rejects(concurrent.call('memory_retire', { id: added.id, revision: 1, reason: 'Conflicto' }), /memory_conflict/);
  const retired = await concurrent.call('memory_retire', { id: added.id, revision: 2, reason: 'Ya no aplica' });
  assert.equal(retired.revision, 3); assert.equal(retired.state, 'retired');
  assert.equal((await query({ operation: 'get', id: added.id })).validity.status, 'retired');
  const history = await query({ operation: 'history', id: added.id, limit: 1, offset: 1 });
  assert.equal(history.total, 3); assert.equal(history.truncated, true);
  assert.equal(history.history[0].reason, 'Corrección explícita');
  assert.equal(history.history[0].record.body, changed.body);
  const all = await query({ operation: 'history', id: added.id });
  assert.deepEqual(all.history.map(r => r.revision), [1, 2, 3]);
  assert.equal(all.history[0].record.body, added.body);
  assert.equal(all.history[2].reason, 'Ya no aplica');
  await assert.rejects(toolkit.call('memory_edit', { id: added.id, revision: 3, memory: rule(), reason: 'Reactivar' }), /retirada/);
  assert.equal(f.store.list().length, 0);
});

test('Toolkit delega evidencia y validez a Knowledge sin elevar hechos a normas', async t => {
  const f = await fixture(t), toolkit = open(t, f, { workspace: f.root });
  await assert.rejects(toolkit.call('memory_add', { memory: { ...fact(), evidence: [] } }), /requiere evidencia/);
  await assert.rejects(toolkit.call('memory_add', { memory: { ...fact(), evidence: ['missing.txt'] } }), /ENOENT/);
  assert.equal((await toolkit.call('memory_query', { operation: 'list' })).total, 0);
  const added = await toolkit.call('memory_add', { memory: { ...fact(), evidence: [{ path: 'sum.mjs' }] } });
  assert.equal(added.space, 'workspace'); assert.match(added.evidence[0].hash, /^[a-f0-9]{64}$/);
  assert.equal((await toolkit.call('memory_query', { operation: 'get', id: added.id })).validity.status, 'current');
  const norm = await toolkit.call('memory_add', { memory: { ...rule(), evidence: ['sum.mjs'] } });
  const expired = await toolkit.call('memory_add', { memory: { ...rule(), key: 'expired', kind: 'hypothesis', expiresAt: '2000-01-01T00:00:00Z' } });
  await writeFile(path.join(f.root, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n');
  const rows = (await toolkit.call('memory_query', { operation: 'list' })).memories;
  assert.equal(rows.find(r => r.id === added.id).validity.status, 'stale');
  assert.equal(rows.find(r => r.id === norm.id).validity.status, 'current');
  assert.equal(rows.find(r => r.id === norm.id).validity.changedEvidence.length, 1);
  assert.equal(rows.find(r => r.id === expired.id).validity.status, 'expired');
  const context = await toolkit.call('context', { query: 'sum', path: 'sum.mjs' });
  assert.equal(context.memory.observations.some(r => r.id === added.id), false);
  assert.equal(context.memory.rules.some(r => r.id === norm.id), true);
});

test('Toolkit mantiene aislamiento de proyectos/workspaces y el vínculo limita también las escrituras', async t => {
  const f = await fixture(t), toolkit = open(t, f);
  execFileSync('git', ['-C', f.root, 'add', '.']);
  execFileSync('git', ['-C', f.root, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '--quiet', '-m', 'fixture']);
  const child = path.join(f.home, 'child');
  execFileSync('git', ['-C', f.root, 'worktree', 'add', '--quiet', '--detach', child]);
  const other = path.join(f.home, 'other'); await mkdir(other); execFileSync('git', ['init', '--quiet', other]);
  const call = (workspace, name, args) => toolkit.call(name, { workspace, ...args });
  const shared = await call(f.root, 'memory_add', { memory: { ...rule(), space: 'project' } });
  const localRule = await call(f.root, 'memory_add', { memory: { ...rule(), key: 'local' } });
  const localFact = await call(f.root, 'memory_add', { memory: fact() });
  const localHypothesis = await call(f.root, 'memory_add', { memory: { ...rule(), key: 'guess', kind: 'hypothesis' } });
  assert.deepEqual((await call(child, 'memory_query', { operation: 'list' })).memories.map(r => r.id), [shared.id]);
  await assert.rejects(call(child, 'memory_add', { memory: { ...rule(), key: 'sin-evidencia', kind: 'hypothesis', space: 'project' } }), /requiere evidencia/);
  for (const id of [localRule.id, localFact.id, localHypothesis.id]) {
    for (const operation of ['get', 'history']) await assert.rejects(call(child, 'memory_query', { operation, id }), /desconocida/);
  }
  for (const operation of ['get', 'history']) await assert.rejects(call(other, 'memory_query', { operation, id: shared.id }), /desconocida/);
  await assert.rejects(call(other, 'memory_edit', { id: shared.id, revision: 1, memory: rule(), reason: 'Ajena' }), /desconocida/);
  await assert.rejects(call(other, 'memory_retire', { id: shared.id, revision: 1, reason: 'Ajena' }), /desconocida/);
  assert.equal((await call(other, 'memory_query', { operation: 'list' })).total, 0);
  const changed = await call(child, 'memory_edit', { id: shared.id, revision: 1, memory: rule('Acuerdo corregido'), reason: 'Proyecto' });
  assert.equal(changed.space, 'project');
  assert.equal((await call(f.root, 'memory_query', { operation: 'get', id: shared.id })).revision, 2);
  const bound = open(t, f, { workspace: f.root });
  assert.equal((await bound.call('memory_query', { operation: 'list' })).total, 4);
  for (const workspace of [child, other]) {
    for (const [name, args] of [
      ['memory_add', { memory: rule() }], ['memory_edit', { id: shared.id, revision: 2, memory: rule(), reason: 'Fuera' }],
      ['memory_retire', { id: shared.id, revision: 2, reason: 'Fuera' }], ['memory_query', { operation: 'get', id: shared.id }],
    ]) await assert.rejects(bound.call(name, { workspace, ...args }), /workspace_scope/);
  }
  await assert.rejects(toolkit.call('memory_add', { memory: rule() }), /workspace_required/);
});

test('validación backend rechaza entradas inválidas sin depender del esquema MCP', async t => {
  const f = await fixture(t), toolkit = open(t, f, { workspace: f.root });
  const added = await toolkit.call('memory_add', { memory: rule() });
  const invalidMemories = [null, [], {}, { ...rule(), extra: true }, { ...rule(), key: 1 }, { ...rule(), key: 'x'.repeat(121) },
    { ...rule(), kind: 'observation' }, { ...rule(), title: false }, { ...rule(), title: 'x'.repeat(201) }, { ...rule(), body: ' ' },
    { ...rule(), body: 'x'.repeat(6001) }, { ...rule(), scope: 3 }, { ...rule(), scope: '../outside' }, { ...rule(), space: null },
    { ...rule(), evidence: null }, { ...rule(), evidence: 'sum.mjs' }, { ...rule(), evidence: Array(13).fill('sum.mjs') },
    { ...rule(), evidence: [null] }, { ...rule(), evidence: [{ path: 1 }] }, { ...rule(), evidence: [{ path: 'sum.mjs', hash: 'forged' }] },
    { ...rule(), expiresAt: false }, { ...rule(), expiresAt: '2026-02-31T00:00:00Z' }];
  for (const memory of invalidMemories) {
    await assert.rejects(toolkit.call('memory_add', { memory }));
    await assert.rejects(toolkit.call('memory_edit', { id: added.id, revision: 1, memory, reason: 'Inválida' }));
  }
  for (const revision of [0, -1, 1.5, '1', null, Number.MAX_SAFE_INTEGER + 1]) {
    for (const name of ['memory_edit', 'memory_retire']) await assert.rejects(toolkit.call(name, {
      id: added.id, revision, reason: 'Inválida', ...(name === 'memory_edit' ? { memory: rule() } : {}),
    }), /revision/);
  }
  for (const reason of ['', '   ', null, 1, 'x'.repeat(2001)]) {
    for (const name of ['memory_edit', 'memory_retire']) await assert.rejects(toolkit.call(name, {
      id: added.id, revision: 1, reason, ...(name === 'memory_edit' ? { memory: rule() } : {}),
    }), /reason/);
  }
  for (const [name, args] of [
    ['memory_add', {}], ['memory_add', { memory: rule(), extra: true }],
    ['memory_edit', { id: added.id, revision: 1, memory: rule() }], ['memory_retire', { id: added.id, revision: 1 }],
    ['memory_retire', { id: '', revision: 1, reason: 'Vacío' }], ['memory_retire', { id: 1, revision: 1, reason: 'Tipo' }],
    ['memory_query', {}], ['memory_query', { operation: 'search' }], ['memory_query', { operation: 'get' }],
    ['memory_query', { operation: 'history' }], ['memory_query', { operation: 'list', id: added.id }],
    ['memory_query', { operation: 'get', id: added.id, limit: 1 }], ['memory_query', { operation: 'list', extra: true }],
  ]) await assert.rejects(toolkit.call(name, args));
  for (const limit of [0, -1, 101, 1.5, '1', null]) await assert.rejects(toolkit.call('memory_query', { operation: 'list', limit }), /limit/);
  for (const offset of [-1, 0.5, '0', null, Number.MAX_SAFE_INTEGER + 1]) await assert.rejects(toolkit.call('memory_query', { operation: 'history', id: added.id, offset }), /offset/);
  assert.equal((await toolkit.call('memory_query', { operation: 'get', id: added.id })).revision, 1);
  assert.equal((await toolkit.call('memory_query', { operation: 'list' })).total, 1);
});

test('schemas, annotations, bindings por cliente y routing conservan autoridad portable', async t => {
  const f = await fixture(t);
  for (const [client, prefix] of [['generic', null], ['claude', 'mcp__phantom__'], ['codex', 'mcp__phantom__'], ['opencode', 'phantom_']]) {
    const toolkit = open(t, f, { client });
    for (const name of ['memory_add', 'memory_edit', 'memory_retire', 'memory_query']) {
      assert.deepEqual(toolkit.bindings()[`phantom_${name}`], { server: 'phantom', tool: name, ...(prefix ? { clientName: `${prefix}${name}` } : {}) });
    }
    assert.match((await toolkit.call('tasks', { operation: 'runtime' })).authority, /memoria del operador/);
  }
  for (const tool of toolkitTools.filter(tool => tool.name.startsWith('memory_'))) {
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.equal(tool.annotations.readOnlyHint, tool.name === 'memory_query');
    assert.equal(tool.annotations.destructiveHint, tool.name === 'memory_retire');
    if (tool.inputSchema.properties.memory) {
      const schema = tool.inputSchema.properties.memory;
      assert.equal(schema.additionalProperties, false);
      assert.deepEqual(Object.keys(schema.properties), ['key', 'kind', 'title', 'body', 'scope', 'space', 'evidence', 'expiresAt']);
    }
  }
  assert.match(toolkitInstructions, /resuelve y carga card\.prepare/);
  assert.match(toolkitInstructions, /resuelve y carga memory\.consolidate/);
  assert.match(toolkitInstructions, /Conversar no exige crear cards/);
});

test('protocolo stdio publica y despacha memoria real, errores CAS y reapertura', { timeout: 20000 }, async t => {
  const f = await fixture(t), data = path.join(f.home, 'state');
  const child = spawn(process.execPath, [cliFile, 'mcp', '--data', data, '--workspace', f.root], { stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => child.kill());
  const pending = new Map(); let id = 0, stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => { const response = JSON.parse(line), waiter = pending.get(response.id); if (waiter) {
    pending.delete(response.id); response.error ? waiter.reject(new Error(response.error.message)) : waiter.resolve(response.result);
  } });
  const exited = new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  const request = (method, params) => new Promise((resolve, reject) => {
    const requestId = ++id; pending.set(requestId, { resolve, reject });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }) + '\n');
  });
  const call = (name, args) => request('tools/call', { name, arguments: args });
  const value = result => { assert.equal(result.isError, undefined, JSON.stringify(result)); return JSON.parse(result.content[0].text); };
  const initialized = await request('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'memory-test', version: '1' } });
  assert.match(initialized.instructions, /memory\.consolidate/);
  const tools = (await request('tools/list')).tools;
  assert.equal(tools.find(tool => tool.name === 'memory_add').annotations.readOnlyHint, false);
  assert.equal(tools.find(tool => tool.name === 'memory_retire').annotations.destructiveHint, true);
  const added = value(await call('memory_add', { memory: rule() }));
  assert.equal(value(await call('memory_query', { operation: 'get', id: added.id })).revision, 1);
  assert.equal(value(await call('memory_query', { operation: 'list', limit: 1, offset: 0 })).total, 1);
  assert.equal(value(await call('memory_edit', { id: added.id, revision: 1, memory: rule('Nuevo texto'), reason: 'Corrección' })).revision, 2);
  const conflict = await call('memory_retire', { id: added.id, revision: 1, reason: 'Antigua' });
  assert.equal(conflict.isError, true); assert.match(conflict.content[0].text, /memory_conflict/);
  for (const args of [{ memory: { ...fact(), evidence: [] } }, { memory: rule(), unknown: true }]) assert.equal((await call('memory_add', args)).isError, true);
  assert.equal(value(await call('memory_retire', { id: added.id, revision: 2, reason: 'Retirada' })).state, 'retired');
  const history = value(await call('memory_query', { operation: 'history', id: added.id, offset: 2, limit: 1 }));
  assert.equal(history.total, 3); assert.equal(history.history[0].reason, 'Retirada');
  child.stdin.end(); assert.equal(await exited, 0, stderr); lines.close();
  const reopened = open(t, f, { workspace: f.root });
  assert.equal((await reopened.call('memory_query', { operation: 'get', id: added.id })).validity.status, 'retired');
  assert.equal(f.store.list().length, 0);
});
