import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { Toolkit, toolkitConnection, toolkitServerInfo } from '../src/toolkit-mcp.mjs';
import { UsageLedger, usageSummary } from '../src/usage-ledger.mjs';
import { cliFile } from '../src/package-info.mjs';

const INIT = { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'probe', version: '1' }, capabilities: {} } };

test('ledger de uso: registra sesiones, índice, memoria y errores, y el resumen mide el ciclo', async t => {
  const f = await fixture(t), data = path.join(f.home, 'state');
  const backend = new Toolkit({ data, client: 'claude' }); t.after(() => backend.close());
  const serverInfo = await toolkitServerInfo();
  const call = async (connection, id, name, args) => connection.dispatch({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }, { send: async () => {}, signal: new AbortController().signal });
  const a = toolkitConnection(backend, { serverInfo }), idle = toolkitConnection(backend, { serverInfo });
  for (const c of [a, idle]) await c.dispatch(INIT, { send: async () => {}, signal: new AbortController().signal });
  await call(a, 1, 'memory_query', { workspace: f.root, operation: 'list' });
  await call(a, 2, 'context', { workspace: f.root, query: 'sum', path: '.' });
  const added = JSON.parse((await call(a, 3, 'memory_add', { workspace: f.root, memory: { key: 'sum-impl', kind: 'fact', title: 'sum', body: 'sum suma.', scope: 'sum.mjs', evidence: ['sum.mjs'] } })).result.content[0].text);
  await call(a, 4, 'memory_edit', { workspace: f.root, id: added.id, revision: 1, reason: 'precisión', memory: { key: 'sum-impl', kind: 'fact', title: 'sum', body: 'sum suma dos números.', scope: 'sum.mjs', evidence: ['sum.mjs'] } });
  await call(a, 5, 'memory_retire', { workspace: f.root, id: added.id, revision: 2, reason: 'prueba' });
  await call(a, 6, 'source', { workspace: f.root, citation: 'x' });
  const ledger = new UsageLedger(path.join(data, 'usage.sqlite')); t.after(() => ledger.close());
  const summary = usageSummary(ledger, { since: '1h' });
  assert.equal(summary.sessions.total, 2);
  assert.equal(summary.sessions.noPhantomUse, 1, 'la sesión que solo inicializó cuenta como sin uso');
  assert.equal(summary.sessions.memoryFirst, 1);
  assert.equal(summary.sessions.indexUsed, 1);
  assert.equal(summary.sessions.memoryWritten, 1);
  assert.deepEqual([summary.memory.added, summary.memory.edited, summary.memory.retired], [1, 1, 1], JSON.stringify(summary.errors));
  assert.equal(summary.index.contextCalls, 1);
  assert.equal(summary.tools.source.errors, 1);
  assert.equal(summary.memory.recent[0].key, 'sum-impl');
  assert.equal(summary.sessions.byClient.claude, 2);
  const text = execFileSync(process.execPath, [cliFile, '--data', data, 'usage', '--since', '1h'], { encoding: 'utf8' });
  assert.match(text, /escribió memoria\s+1\/2/);
});
