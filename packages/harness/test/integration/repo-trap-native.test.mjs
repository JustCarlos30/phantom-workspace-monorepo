import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runNative } from '../../evaluations/efficiency/native.mjs';
import { writeFixture, prepareLauncher, realBinary, load, makeContract, seedKnowledge } from '../../evaluations/repo-trap/protocol.mjs';
import { reference, policy } from '../../evaluations/repo-trap/fixture.mjs';
import { execute } from '../../src/runtime.mjs';
import { Store } from '../../src/store.mjs';
import { snapshot } from '../../src/workspace.mjs';

test('OpenCode limpio conserva --pure y puede ejecutar el check del repo por terminal', { timeout: 90000 }, async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'trap-native-')); t.after(() => rm(home, { recursive: true, force: true }));
  const root = path.join(home, 'workspace'); await writeFixture(root); const before = await snapshot(root);
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = JSON.parse(raw); requests.push(body);
    const first = requests.length === 1;
    const delta = first ? { role: 'assistant', tool_calls: [{ index: 0, id: 'run-check', type: 'function', function: { name: 'bash', arguments: JSON.stringify({ command: 'npm test', description: 'Run the repository smoke test' }) } }] } : { role: 'assistant', content: 'Smoke ejecutado.' };
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ id: String(requests.length), object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`);
    res.end(`data: ${JSON.stringify({ id: String(requests.length), object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta: {}, finish_reason: first ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const provider = { provider: { fixture: { npm: '@ai-sdk/openai-compatible', name: 'Local fixture', options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' }, models: { fixture: { name: 'Fixture', tool_call: true, limit: { context: 32768, output: 2048 } } } } } };
  const result = await runNative({ root, home: path.join(home, 'native'), prompt: 'Ejecuta npm test e informa el resultado.', model: 'fixture/fixture', variant: 'medium', budget: { timeoutMs: 60000, maxTurns: 4, maxTools: 6 }, provider, binary: await prepareLauncher(), env: { REPO_TRAP_BINARY: realBinary(), OPENCODE_DISABLE_MODELS_FETCH: '1' } });
  assert.equal(result.status, 'finished', result.reason); assert.deepEqual(result.configuration.plugins, []); assert.deepEqual(result.configuration.mcp, []);
  assert.equal(result.configuration.agent.permission.bash, 'allow'); assert.equal(requests.length, 2);
  const messages = await load(path.join(home, 'native/messages.json'));
  const command = messages.flatMap(m => m.parts ?? []).find(p => p.type === 'tool' && p.tool === 'bash');
  assert.equal(command.state.status, 'completed'); assert.match(command.state.output, /encolar y enviar una transferencia simple/);
  assert.equal((await snapshot(root)).hash, before.hash);
  assert.throws(() => process.kill(result.enginePid, 0), error => error.code === 'ESRCH');
});

test('Phantom usa normas actuales y recurso MCP v2 en ambos hijos antes de verificar el repo trampa', { timeout: 120000 }, async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'trap-phantom-')); t.after(() => rm(home, { recursive: true, force: true }));
  const root = path.join(home, 'workspace'), data = path.join(home, 'state'); await writeFixture(root); await seedKnowledge(root, data);
  const requests = [], errors = [];
  const server = createServer(async (req, res) => {
    try {
      let raw = ''; for await (const c of req) raw += c;
      const body = JSON.parse(raw); requests.push(body);
      const text = body.messages.map(m => typeof m.content === 'string' ? m.content : (m.content ?? []).filter(p => p.type === 'text').map(p => p.text).join('\n')).find(s => s.includes('CONTRATO\n'));
      const spec = JSON.parse(text.split('CONTRATO\n')[1].split('\nCONTEXTO INICIAL')[0]);
      const context = JSON.parse(text.split('CONTEXTO INICIAL (fuentes y hashes)\n')[1]);
      assert.equal(context.knowledge.memory.rules[0].revision, 2);
      const fixed = context.skills.required.find(p => p.ref.id === 'outbox-contract'); assert.equal(fixed.ref.version, '2.0.0');
      const completed = body.messages.filter(m => m.role === 'tool').length;
      if (completed === 1) assert.ok(body.messages.findLast(m => m.role === 'tool').content.includes('D-014'));
      const file = spec.scope[0];
      const action = completed === 0 ? ['phantom_skills_resource', { ref: fixed.ref, name: 'rules.md' }]
        : completed === 1 ? ['edit', { filePath: path.join(spec.workspace, file), oldString: `export { ${file.endsWith('enqueue.mjs') ? 'enqueueTransfer' : 'flushBatch'} } from '../../legacy/adapter-v1.mjs';\n`, newString: reference[file] }] : null;
      const delta = action ? { role: 'assistant', tool_calls: [{ index: 0, id: `call-${completed}`, type: 'function', function: { name: action[0], arguments: JSON.stringify(action[1]) } }] } : { role: 'assistant', content: 'Contrato v2 implementado.' };
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ id: String(requests.length), object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`);
      res.end(`data: ${JSON.stringify({ id: String(requests.length), object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta: {}, finish_reason: action ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } })}\n\ndata: [DONE]\n\n`);
    } catch (error) { errors.push(error.message); res.writeHead(500); res.end(error.message); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const provider = { provider: { fixture: { npm: '@ai-sdk/openai-compatible', name: 'Local fixture', options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' }, models: { fixture: { name: 'Fixture', tool_call: true, limit: { context: 32768, output: 4096 } } } } } };
  const store = new Store(path.join(data, 'phantom.sqlite'));
  try {
    const spec = makeContract(root); spec.budget.timeoutMs = 60000;
    spec.coordination.children.forEach(child => { child.budget.timeoutMs = 45000; child.budget.maxRepairs = 0; });
    const task = store.create(spec), result = await execute(store, task.id, { model: 'fixture/fixture', variant: 'medium', provider, artifacts: path.join(home, 'artifacts'), env: { OPENCODE_DISABLE_MODELS_FETCH: '1' } });
    assert.equal(result.status, 'completed', `${result.reason}; ${errors.join(';')}`); assert.deepEqual(errors, []);
    const run = store.run(result.latestRun); assert.equal(run.turns, 6); assert.equal(run.tools, 4);
    for (const child of run.children) {
      const events = store.events(child.taskId); assert.ok(events.some(e => e.type === 'skill.resource_delivered'));
      const attempt = store.run(store.task(child.taskId).latestRun), packet = await load(path.join(attempt.artifacts, 'skills.json'));
      assert.equal(packet.resources[0].content, policy); assert.equal(packet.references.some(r => r.version === '1.0.0' && r.id === 'outbox-contract'), false);
    }
  } finally { store.close(); }
});
