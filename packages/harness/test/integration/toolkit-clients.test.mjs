import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { createInterface } from 'node:readline';
import { createServer } from 'node:http';
import path from 'node:path';
import { fixture } from '../helpers.mjs';
import { installToolkit, installationStatus, clientLayout } from '../../src/installation.mjs';
import { Knowledge } from '../../src/knowledge.mjs';
import { stopProcess } from '../../src/checks.mjs';

const exec = promisify(execFile);
const available = command => spawnSync(command, ['--version'], { stdio: 'ignore' }).status === 0;
async function setup(t, target) {
  const f = await fixture(t), home = path.join(f.home, 'client-home'); await mkdir(home);
  const env = { PATH: process.env.PATH, LANG: 'C.UTF-8', HOME: home, USER: process.env.USER ?? 'phantom-test',
    CLAUDE_CONFIG_DIR: path.join(home, 'claude'), CODEX_HOME: path.join(home, 'codex'),
    XDG_CONFIG_HOME: path.join(home, 'config'), XDG_CACHE_HOME: path.join(home, 'cache'), XDG_DATA_HOME: path.join(home, 'data'), XDG_STATE_HOME: path.join(home, 'state'),
    OPENCODE_DB: path.join(home, 'opencode.db'), OPENCODE_DISABLE_MODELS_FETCH: '1', OPENCODE_DISABLE_AUTOUPDATE: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1', ENABLE_TOOL_SEARCH: 'false' };
  const options = { home, env, target, scope: 'user', data: path.join(f.home, 'state') };
  const layout = clientLayout(target, { ...options, root: home });
  const knowledge = new Knowledge(path.join(options.data, 'knowledge.sqlite'));
  await knowledge.add(f.root, { key: 'native-client-proof', kind: 'rule', scope: '.', space: 'project', title: 'Norma de prueba', body: 'NATIVE_TOOLKIT_MEMORY' }); knowledge.close();
  return { ...f, home, env, options, layout };
}

test('OpenCode reconoce el MCP y descubre el bootstrap instalado', { skip: !available('opencode'), timeout: 60000 }, async t => {
  const f = await setup(t, 'opencode'); await installToolkit(f.options);
  const result = await exec('opencode', ['mcp', 'list'], { cwd: f.root, env: f.env, timeout: 30000 });
  assert.match(result.stdout, /phantom/); assert.match(result.stdout, /connected/i);
  const skills = await exec('opencode', ['debug', 'skill'], { cwd: f.root, env: f.env, timeout: 30000 });
  assert.match(skills.stdout, /"name":\s*"phantom"/); assert.match(skills.stdout, /Phantom toolkit/);
  assert.equal((await installationStatus(f.options)).clients[0].healthy, true);
});

test('Claude Code carga la skill nativa y consulta el MCP instalado con proveedor local de prueba', { skip: !available('claude'), timeout: 90000 }, async t => {
  const f = await setup(t, 'claude'); await installToolkit(f.options);
  const requests = [], errors = [];
  const api = createServer(async (req, res) => {
    let text = ''; for await (const chunk of req) text += chunk;
    if (req.url.includes('count_tokens')) { res.setHeader('Content-Type', 'application/json'); res.end('{"input_tokens":100}'); return; }
    if (!req.url.startsWith('/v1/messages')) { res.setHeader('Content-Type', 'application/json'); res.end('{"data":[]}'); return; }
    const body = JSON.parse(text), turn = requests.length; requests.push(body);
    try {
      if (turn === 0) {
        assert.ok(body.tools.some(t => t.name === 'Skill'), 'Skill tool ausente');
        assert.ok(body.tools.some(t => t.name === 'mcp__phantom__context'), 'MCP tool ausente');
      } else if (turn === 1) assert.match(JSON.stringify(body.messages), /Phantom toolkit/);
      else assert.match(JSON.stringify(body.messages), /NATIVE_TOOLKIT_MEMORY/);
    } catch (e) { errors.push(e.message); }
    const block = turn === 0 ? { type: 'tool_use', id: 'toolu_phantom_skill', name: 'Skill', input: { skill: 'phantom' } }
      : turn === 1 ? { type: 'tool_use', id: 'toolu_phantom_probe', name: 'mcp__phantom__context', input: { workspace: f.root, query: 'sum', path: 'sum.mjs' } }
      : { type: 'text', text: 'PHANTOM_TOOLKIT_OK' };
    const stopReason = turn < 2 ? 'tool_use' : 'end_turn';
    const message = { id: `msg_probe_${turn}`, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } };
    if (!body.stream) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ...message, content: [block], stop_reason: stopReason })); return; }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const event = (type, value) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...value })}\n\n`);
    event('message_start', { message });
    event('content_block_start', { index: 0, content_block: block.type === 'tool_use' ? { ...block, input: {} } : { type: 'text', text: '' } });
    event('content_block_delta', { index: 0, delta: block.type === 'tool_use' ? { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } : { type: 'text_delta', text: block.text } });
    event('content_block_stop', { index: 0 });
    event('message_delta', { delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 20 } });
    event('message_stop', {}); res.end();
  });
  await new Promise(resolve => api.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { api.closeAllConnections(); api.close(resolve); }));
  const result = await exec('claude', ['--setting-sources', 'user', '--print', '/phantom', '--model', 'claude-sonnet-4-6', '--output-format', 'json', '--no-session-persistence',
    '--tools', 'Skill', '--allowedTools', 'Skill,mcp__phantom__context'],
  { cwd: f.root, env: { ...f.env, ANTHROPIC_API_KEY: 'fixture-only', ANTHROPIC_BASE_URL: `http://127.0.0.1:${api.address().port}` }, timeout: 75000, maxBuffer: 2 * 1024 * 1024 });
  assert.deepEqual(errors, []); assert.ok(requests.length >= 2); assert.match(result.stdout, /PHANTOM_TOOLKIT_OK/);
  assert.equal((await installationStatus(f.options)).clients[0].healthy, true);
});

function rpcProcess(command, args, options) {
  const child = spawn(command, args, { ...options, detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const pending = new Map(); let id = 0, stderr = '';
  child.stderr.on('data', c => { stderr = (stderr + c).slice(-12000); });
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => {
    let value; try { value = JSON.parse(line); } catch { return; }
    const waiter = pending.get(value.id);
    if (waiter) { pending.delete(value.id); clearTimeout(waiter.timer); value.error ? waiter.reject(new Error(JSON.stringify(value.error))) : waiter.resolve(value.result); }
  });
  const exited = new Promise(resolve => child.once('close', resolve));
  return { request(method, params) { return new Promise((resolve, reject) => {
    const requestId = ++id, timer = setTimeout(() => { pending.delete(requestId); reject(new Error(`Timeout ${method}: ${stderr}`)); }, 30000);
    pending.set(requestId, { resolve, reject, timer }); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }) + '\n');
  }); }, notify(method, params) { child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n'); },
  async close() { child.stdin.end(); const timer = setTimeout(() => stopProcess(child), 2000), kill = setTimeout(() => stopProcess(child, 'SIGKILL'), 5000); await exited;
    clearTimeout(timer); clearTimeout(kill); lines.close(); for (const waiter of pending.values()) { clearTimeout(waiter.timer); waiter.reject(new Error('RPC closed')); } },
  get diagnostics() { return stderr; } };
}

test('Codex valida TOML, descubre la skill y llama al MCP desde su app-server', { skip: !available('codex'), timeout: 120000 }, async t => {
  const f = await setup(t, 'codex');
  await mkdir(path.dirname(f.layout.candidates[0]), { recursive: true });
  await writeFile(f.layout.candidates[0], 'model = "fixture-model"\nmodel_provider = "fixture"\n[model_providers.fixture]\nname = "No inference fixture"\nbase_url = "http://127.0.0.1:9/v1"\nwire_api = "responses"\nrequires_openai_auth = false\n');
  await installToolkit(f.options);
  const result = await exec('codex', ['mcp', 'get', 'phantom', '--json'], { cwd: f.root, env: f.env, timeout: 15000 });
  assert.match(result.stdout, /phantom/); assert.match(result.stdout, /mcp/);
  const client = rpcProcess('codex', ['app-server', '--stdio', '--strict-config'], { cwd: f.root, env: f.env });
  try {
    await client.request('initialize', { clientInfo: { name: 'phantom_probe', version: '1.0.0' }, capabilities: { experimentalApi: true } }); client.notify('initialized', {});
    const listed = await client.request('skills/list', { cwds: [f.root], forceReload: true });
    assert.ok(listed.data.some(row => row.skills.some(s => s.name === 'phantom' && s.enabled)), JSON.stringify(listed));
    const started = await client.request('thread/start', { cwd: f.root, ephemeral: true, model: 'fixture-model', modelProvider: 'fixture', approvalPolicy: 'never', sandbox: 'read-only' });
    const threadId = started.thread.id;
    const status = await client.request('mcpServerStatus/list', { serverName: 'phantom', threadId, detail: 'toolsAndAuthOnly' });
    const server = status.data.find(s => s.name === 'phantom'); assert.ok(server, JSON.stringify(status));
    assert.equal(server.toolsError, null, JSON.stringify(server));
    assert.deepEqual(Object.keys(server.tools).sort(), [
      'context', 'source', 'docs', 'skills_resolve', 'skills_load', 'skills_resource', 'tasks',
      'memory_query', 'memory_add', 'memory_edit', 'memory_retire',
      'conventions_register', 'conventions_query', 'conventions_integrate',
    ].sort());
    const response = await client.request('mcpServer/tool/call', { threadId, server: 'phantom', tool: 'context', arguments: { workspace: f.root, query: 'sum', path: 'sum.mjs' } });
    assert.notEqual(response.isError, true, JSON.stringify(response)); assert.match(JSON.stringify(response.content), /NATIVE_TOOLKIT_MEMORY/);
  } finally { await client.close(); }
  assert.equal((await installationStatus(f.options)).clients[0].healthy, true);
});
