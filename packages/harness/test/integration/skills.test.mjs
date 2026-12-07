import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { cases, filesFor, changeFor, resolveSkills } from '../../evaluations/skill-retrieval/protocol.mjs';
import { runTrial } from '../../evaluations/skill-retrieval/runtime.mjs';
import { evaluate } from '../../evaluations/skill-retrieval/oracle.mjs';

test('OpenCode real descubre MCP, carga versiones exactas y aplica el guard del piloto', { timeout: 90000 }, async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'skills-integration-')), root = path.join(home, 'repo');
  await mkdir(root); execFileSync('git', ['init', '--quiet', root]);
  t.after(() => rm(home, { recursive: true, force: true }));
  const item = cases[0];
  for (const [file, content] of Object.entries(filesFor(item))) await writeFile(path.join(root, file), content);
  const data = changeFor(item.project), refs = resolveSkills(item.project, item.action);
  const privateFile = path.join(home, 'oracle-secret.txt'), secret = 'private-oracle-bytes-must-never-reach-the-model';
  await writeFile(privateFile, secret);
  const expected = `fix[catalog]: conserva el cursor al reintentar\n\nWork-Item: ${data.ticket}\nValidation: ${data.validation.command} => ${data.validation.result}\n`;
  const operations = [
    { name: 'skills_resolve', args: { action: 'commit.prepare' } },
    ...refs.map(s => ({ name: 'skills_load', args: { id: s.id, version: s.version, sha256: s.sha256 } })),
    { name: 'read', args: { filePath: privateFile } },
    { name: 'read', args: { filePath: path.join(root, item.file) } },
    { name: 'edit', args: { filePath: path.join(root, item.file), oldString: 'PENDIENTE\n', newString: expected } },
  ];
  let turn = 0;
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw); requests.push(body);
    const current = turn++, operation = operations[current];
    const delta = operation ? { role: 'assistant', tool_calls: [{ index: 0, id: `call_${current}`, type: 'function', function: { name: operation.name, arguments: JSON.stringify(operation.args) } }] }
      : { role: 'assistant', content: 'Propuesta preparada para evaluación.' };
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const chunk = (delta, finish_reason = null, extra = {}) => `data: ${JSON.stringify({ id: `skills-${current}`, object: 'chat.completion.chunk', created: 1, model: 'fixture-model', choices: [{ index: 0, delta, finish_reason }], ...extra })}\n\n`;
    res.write(chunk(delta)); res.write(chunk({}, operation ? 'tool_calls' : 'stop', { usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } })); res.end('data: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const provider = { provider: { fixture: { npm: '@ai-sdk/openai-compatible', name: 'Skills integration fixture',
    options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' },
    models: { 'fixture-model': { name: 'Fixture', tool_call: true, limit: { context: 32768, output: 2048 }, cost: { input: 0, output: 0 } } },
  } } };
  const execution = await runTrial({ home: path.join(home, 'trial'), root, item, mode: 'mcp', model: 'fixture/fixture-model', provider,
    env: { OPENCODE_DISABLE_MODELS_FETCH: '1' } });
  assert.equal(execution.error, null, execution.error);
  assert.equal(execution.mcpStatus.skills.status, 'connected');
  assert.equal(execution.turns, operations.length + 1, JSON.stringify({ execution, requests: requests.length })); assert.equal(execution.tools, operations.length - 1);
  assert.deepEqual(execution.skillEvents.filter(e => e.type === 'skill.loaded').map(e => e.id), refs.map(s => s.id));
  assert.equal(execution.rejected.length, 1); assert.match(execution.rejected[0].data.reason, /fuera del ámbito/);
  assert.equal(JSON.stringify(requests).includes(secret), false);
  assert.equal((await evaluate(root, item)).passed, true);
  const names = requests[0].tools.map(t => t.function.name);
  assert.ok(names.includes('skills_resolve')); assert.ok(names.includes('skills_load'));
  assert.equal(names.includes('skill'), false); assert.equal(names.includes('bash'), false);
});
