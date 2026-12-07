import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalog, cases, filesFor, nativeFiles, promptFor, resolveSkills, retrievalFor } from '../../evaluations/skill-channels/protocol.mjs';
import { changeFor } from '../../evaluations/skill-retrieval/protocol.mjs';
import { runTrial } from '../../evaluations/skill-retrieval/runtime.mjs';
import { evaluate } from '../../evaluations/skill-retrieval/oracle.mjs';
import { snapshot, changes } from '../../src/workspace.mjs';

for (const mode of ['native', 'mcp']) test(`OpenCode real: diez skills por ${mode}, catálogo correcto y cuerpos lazy`, { timeout: 90000 }, async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'skill-channels-test-')), root = path.join(home, 'repo');
  await mkdir(root); execFileSync('git', ['init', '--quiet', root]);
  t.after(() => rm(home, { recursive: true, force: true }));
  const item = cases[0], refs = resolveSkills(item.project, item.action);
  for (const [file, content] of Object.entries({ ...filesFor(item), ...(mode === 'native' ? nativeFiles() : {}) })) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true }); await writeFile(path.join(root, file), content);
  }
  const before = await snapshot(root), data = changeFor(item.project);
  const expected = `fix[catalog]: conserva el cursor al reintentar\n\nWork-Item: ${data.ticket}\nValidation: ${data.validation.command} => ${data.validation.result}\n`;
  const operations = [
    ...(mode === 'native' ? refs.map(s => ({ name: 'skill', args: { name: s.name } })) : [
      { name: 'skills_resolve', args: { action: 'commit.prepare' } },
      ...refs.map(s => ({ name: 'skills_load', args: { id: s.id, version: s.version, sha256: s.sha256 } })),
    ]),
    { name: 'read', args: { filePath: path.join(root, item.file) } },
    { name: 'edit', args: { filePath: path.join(root, item.file), oldString: 'PENDIENTE\n', newString: expected } },
  ];
  let turn = 0;
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    requests.push(JSON.parse(raw));
    const current = turn++, operation = operations[current];
    const delta = operation ? { role: 'assistant', tool_calls: [{ index: 0, id: `call_${current}`, type: 'function', function: { name: operation.name, arguments: JSON.stringify(operation.args) } }] }
      : { role: 'assistant', content: 'Propuesta preparada para evaluación.' };
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const chunk = (delta, finish_reason = null, extra = {}) => `data: ${JSON.stringify({ id: `channels-${current}`, object: 'chat.completion.chunk', created: 1, model: 'fixture-model', choices: [{ index: 0, delta, finish_reason }], ...extra })}\n\n`;
    res.write(chunk(delta)); res.write(chunk({}, operation ? 'tool_calls' : 'stop', { usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } })); res.end('data: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const provider = { provider: { fixture: { npm: '@ai-sdk/openai-compatible', name: 'Skills channel fixture',
    options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'fixture' },
    models: { 'fixture-model': { name: 'Fixture', tool_call: true, limit: { context: 32768, output: 2048 }, cost: { input: 0, output: 0 } } },
  } } };
  const trialHome = path.join(home, 'trial');
  const execution = await runTrial({ home: trialHome, root, item, mode, model: 'fixture/fixture-model', provider,
    prompt: promptFor(item, mode), skillNames: mode === 'native' ? catalog.map(s => s.name) : [],
    mcpServer: fileURLToPath(new URL('../../evaluations/skill-channels/server.mjs', import.meta.url)),
    env: { OPENCODE_DISABLE_MODELS_FETCH: '1' } });
  assert.equal(execution.error, null, JSON.stringify(execution));
  assert.equal(execution.turns, operations.length + 1); assert.equal(execution.tools, operations.length);
  assert.deepEqual(execution.rejected, []);
  const first = JSON.stringify(requests[0]), toolNames = requests[0].tools.map(t => t.function.name);
  assert.equal(toolNames.includes('skill'), mode === 'native'); assert.equal(toolNames.includes('skills_resolve'), mode === 'mcp');
  assert.equal(toolNames.includes('bash'), false);
  for (const s of catalog) {
    assert.equal(first.includes(s.name), mode === 'native', `Visibilidad de ${s.name}: ${JSON.stringify(requests[0].tools.find(t => t.function.name === 'skill'))}`);
    assert.equal(first.includes(s.body), false, `Cuerpo precargado: ${s.name}`);
  }
  assert.equal(first.includes('customize-opencode'), false, 'No se deben anunciar skills ajenas al corpus');
  const events = (await readFile(path.join(trialHome, 'tool-events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
  const retrieval = retrievalFor(item, mode, execution, events);
  assert.equal(retrieval.exact, true, JSON.stringify(retrieval)); assert.equal(retrieval.loadedBeforeEdit, true);
  assert.equal((await evaluate(root, item)).passed, true);
  assert.deepEqual(changes(before, await snapshot(root)), [item.file]);
});
