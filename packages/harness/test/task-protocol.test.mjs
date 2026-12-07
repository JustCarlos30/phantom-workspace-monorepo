import test from 'node:test';
import assert from 'node:assert/strict';
import { taskDocumentSchema, taskTokens, TASK_READ_VERSION } from '../src/task-protocol.mjs';
import { fixture } from './helpers.mjs';
import { Toolkit } from '../src/toolkit-mcp.mjs';
import path from 'node:path';

test('MCP full publica y valida el contrato compartido sin alterar los documentos persistidos', async t => {
  const f = await fixture(t), task = f.store.create(f.spec);
  const toolkit = new Toolkit({ data: path.dirname(f.store.file) }); t.after(() => toolkit.close());
  const full = await toolkit.call('tasks', { workspace: f.root, operation: 'show', id: task.id, detail: 'full' });
  assert.equal(full.readVersion, TASK_READ_VERSION);
  assert.equal(taskDocumentSchema.parse(full).contract.goal, task.contract.goal);
  assert.equal(f.store.task(task.id).readVersion, undefined);
  for (const change of [{ status: 'new-status' }, { readVersion: 99 }, { contract: { ...full.contract, lane: 'new-lane' } }]) {
    assert.equal(taskDocumentSchema.safeParse({ ...full, ...change }).success, false);
  }
});

test('los contadores ausentes o no medidos nunca se normalizan a cero', () => {
  assert.equal(taskTokens(null), null);
  assert.equal(taskTokens({}), null);
  assert.equal(taskTokens({ tokensSpent: 0 }), 0);
  assert.equal(taskTokens({ tokensSpent: null, childTokens: { a: 10 } }), null);
  assert.equal(taskTokens({ childTokens: {} }), null);
  assert.equal(taskTokens({ childTokens: { a: 0, b: 7 } }), 7);
  assert.equal(taskTokens({ childTokens: { a: null, b: 7 } }), null);
});
