import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { authorize } from '../../src/gate.mjs';
import { stopProcess } from '../../src/checks.mjs';
import { modelRef, usage } from '../../src/opencode.mjs';
import { budget as defaultBudget, promptFor } from './protocol.mjs';

const bridge = fileURLToPath(new URL('./bridge.mjs', import.meta.url));
const defaultMcpServer = fileURLToPath(new URL('./server.mjs', import.meta.url));
const files = new Set(['read', 'glob', 'grep', 'list', 'edit', 'write', 'apply_patch']);
const mcpTools = new Set(['skills_resolve', 'skills_load']);
const save = (file, data) => writeFile(file, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });

async function control({ home, root, item, mode, budget, skillNames }) {
  const token = randomBytes(32).toString('hex');
  let ready = false, sessionId, turns = 0, tools = 0;
  const calls = new Set(), started = Date.now();
  const events = [];
  const record = (type, data) => {
    const event = { at: new Date().toISOString(), type, data }; events.push(event);
    appendFileSync(path.join(home, 'tool-events.jsonl'), JSON.stringify(event) + '\n', { mode: 0o600 });
  };
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    try {
      if (req.headers.authorization !== `Bearer ${token}`) { res.writeHead(401); res.end('{}'); return; }
      if (req.method !== 'POST') throw new Error('Método no permitido');
      let raw = ''; for await (const chunk of req) { raw += chunk; if (Buffer.byteLength(raw) > 2 * 1024 * 1024) throw new Error('Evento excesivo'); }
      const data = JSON.parse(raw);
      if (req.url === '/hello') { res.end('{"ok":true}'); return; }
      if (req.url === '/ready') { ready = true; res.end('{"ok":true}'); return; }
      if (!sessionId || data.sessionID !== sessionId) throw new Error('Sesión ajena al piloto');
      if (Date.now() - started >= budget.timeoutMs) throw new Error('Presupuesto de tiempo agotado');
      if (req.url === '/model') {
        if (turns >= budget.maxTurns) throw new Error('Presupuesto de turnos agotado');
        turns++; record('model.requested', data);
      } else if (req.url === '/before') {
        if (tools >= budget.maxTools) throw new Error('Presupuesto de herramientas agotado');
        if (!data.callID || calls.has(data.callID)) throw new Error('Llamada sin identidad o duplicada');
        if (data.tool === 'skill' && skillNames.includes(data.args?.name)) { /* Skill nativa de la fixture, fijada y protegida. */ }
        else if (files.has(data.tool)) await authorize(root, { lane: 'direct', scope: [item.file] }, data.tool, data.args ?? {});
        else if (mode !== 'mcp' || !mcpTools.has(data.tool)) throw new Error(`Herramienta fuera del piloto: ${data.tool}`);
        tools++; calls.add(data.callID); record('action.intended', data);
      } else if (req.url === '/after') {
        if (!calls.has(data.callID)) throw new Error('Resultado sin llamada autorizada');
        record('action.observed', data);
      } else throw new Error('Endpoint desconocido');
      res.end('{"ok":true}');
    } catch (error) { record('control.rejected', { endpoint: req.url, reason: error.message }); res.writeHead(403); res.end(JSON.stringify({ error: error.message })); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { url: `http://127.0.0.1:${server.address().port}`, token, get ready() { return ready; },
    get turns() { return turns; }, get tools() { return tools; }, events,
    bind(id) { if (sessionId) throw new Error('Sesión ya vinculada'); sessionId = id; },
    close() { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); },
  };
}

// Launcher experimental aislado: mismo motor y restricciones en los tres brazos.
// La única capacidad adicional del brazo mcp es el catálogo read-only de skills.
async function startEngine({ home, root, item, mode, gate, budget, skillNames, mcpServer, provider = {}, env = {} }) {
  for (const key of Object.keys(provider)) if (!['provider', 'providers'].includes(key)) throw new Error('Solo configuración de proveedor');
  const temp = await mkdtemp(path.join(home, 'engine-config-'));
  await mkdir(path.join(temp, 'config'));
  const password = randomBytes(32).toString('hex');
  const config = { $schema: 'https://opencode.ai/config.json', ...provider,
    share: 'disabled', autoupdate: false, snapshot: false, formatter: false, lsp: false,
    plugin: [bridge],
    ...(skillNames.length ? { skills: { paths: [path.join(root, '.opencode/skills')] } } : {}),
    agent: { phantom: { mode: 'primary', description: 'Ejecutor del piloto de skills', steps: budget.maxTurns,
      permission: { '*': 'deny', read: 'allow', glob: 'allow', grep: 'allow', list: 'allow', edit: 'allow',
        ...(skillNames.length ? { skill: Object.fromEntries([['*', 'deny'], ...skillNames.map(name => [name, 'allow'])]) } : {}),
        ...(mode === 'mcp' ? { 'skills_*': 'allow' } : {}) } }, title: { disable: true } },
    ...(mode === 'mcp' ? { mcp: { skills: { type: 'local', command: [process.execPath, mcpServer, item.project, path.join(home, 'skill-events.jsonl')], enabled: true } } } : {}),
  };
  const childEnv = { ...process.env, ...env };
  for (const key of ['OPENCODE_CONFIG', 'OPENCODE_CONFIG_CONTENT', 'OPENCODE_CONFIG_DIR', 'OPENCODE_PURE', 'OPENCODE_PERMISSION']) delete childEnv[key];
  Object.assign(childEnv, { XDG_CONFIG_HOME: path.join(temp, 'config'), OPENCODE_CONFIG_DIR: path.join(temp, 'config'),
    OPENCODE_CONFIG_CONTENT: JSON.stringify(config), OPENCODE_DISABLE_PROJECT_CONFIG: '1', OPENCODE_DISABLE_AUTOUPDATE: '1',
    OPENCODE_DISABLE_EXTERNAL_SKILLS: '1', OPENCODE_DB: path.join(home, 'engine.db'),
    OPENCODE_SERVER_USERNAME: 'phantom', OPENCODE_SERVER_PASSWORD: password,
    PHANTOM_CONTROL_URL: gate.url, PHANTOM_CONTROL_TOKEN: gate.token });
  const child = spawn('opencode', ['serve', '--hostname', '127.0.0.1', '--port', '0'], { cwd: root, env: childEnv, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '', stdout = '', closed = false;
  const exited = new Promise(resolve => child.once('close', () => { closed = true; resolve(); }));
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-20000); });
  const stop = async () => {
    stopProcess(child); const timer = setTimeout(() => stopProcess(child, 'SIGKILL'), 2000);
    await exited; clearTimeout(timer); await rm(temp, { recursive: true, force: true });
  };
  let base;
  try {
    base = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`OpenCode no inició: ${stderr}`)), 30000);
      const finish = (fn, value) => { clearTimeout(timer); fn(value); };
      child.stdout.on('data', chunk => { stdout = (stdout + chunk).slice(-20000); const found = stdout.match(/http:\/\/127\.0\.0\.1:\d+/); if (found) finish(resolve, found[0]); });
      child.once('error', error => finish(reject, error));
      child.once('exit', code => finish(reject, new Error(`OpenCode terminó (${code}): ${stderr}`)));
    });
  } catch (error) { await stop(); throw error; }
  const auth = `Basic ${Buffer.from(`phantom:${password}`).toString('base64')}`;
  return { stop, async request(method, route, body, signal = AbortSignal.timeout(15000)) {
    if (closed) throw new Error(`OpenCode terminó: ${stderr}`);
    const url = new URL(route, base); url.searchParams.set('directory', root);
    const response = await fetch(url, { method, headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal });
    if (!response.ok) throw new Error(`OpenCode ${route}: ${response.status} ${await response.text()}`);
    return response.status === 204 ? null : response.json();
  } };
}

export async function runTrial({ home, root, item, mode, model, variant = 'medium', provider, env, signal,
  prompt: initialPrompt, budget = defaultBudget, skillNames = [], mcpServer = defaultMcpServer }) {
  await mkdir(home, { recursive: true, mode: 0o700 });
  const prompt = initialPrompt ?? promptFor(item, mode);
  await writeFile(path.join(home, 'prompt.txt'), prompt, { mode: 0o600 });
  const gate = await control({ home, root, item, mode, budget, skillNames });
  const deadline = AbortSignal.timeout(budget.timeoutMs), started = Date.now();
  const stopSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  let engine, sessionId, response, messages = [], error = null, health, mcpStatus;
  try {
    engine = await startEngine({ home, root, item, mode, gate, budget, skillNames, mcpServer, provider, env });
    health = await engine.request('GET', '/global/health');
    const session = await engine.request('POST', '/session', { title: `Skills pilot · ${item.id} · ${mode}` });
    sessionId = session.id;
    if (!sessionId || !gate.ready) throw new Error('Falta sesión o control del piloto');
    gate.bind(sessionId);
    mcpStatus = await engine.request('GET', '/mcp');
    if (mode === 'mcp' && mcpStatus.skills?.status !== 'connected') throw new Error(`MCP no conectado: ${JSON.stringify(mcpStatus)}`);
    response = await engine.request('POST', `/session/${sessionId}/message`, {
      agent: 'phantom', model: modelRef(model), variant, parts: [{ type: 'text', text: prompt }],
    }, stopSignal);
    await save(path.join(home, 'response.json'), response);
    if (response.info?.error) throw new Error(JSON.stringify(response.info.error));
  } catch (failure) {
    error = failure.message;
    if (engine && sessionId) try { await engine.request('POST', `/session/${sessionId}/abort`, undefined, AbortSignal.timeout(2000)); } catch { /* El proceso se detiene en finally. */ }
  } finally {
    if (engine && sessionId) try { messages = await engine.request('GET', `/session/${sessionId}/message`); } catch (failure) { error ??= failure.message; }
    await engine?.stop(); await gate.close();
  }
  await save(path.join(home, 'messages.json'), messages);
  let skillEvents = [];
  try { skillEvents = (await readFile(path.join(home, 'skill-events.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse); }
  catch (failure) { if (failure.code !== 'ENOENT') throw failure; }
  const text = (response?.parts ?? []).filter(p => p.type === 'text' && !p.ignored).map(p => p.text).join('\n').trim();
  if (!text && !error) error = 'Sin respuesta final';
  const result = { model, variant, engineVersion: health?.version, mcpStatus, sessionId, error, text,
    seconds: (Date.now() - started) / 1000, turns: gate.turns, tools: gate.tools,
    promptBytes: Buffer.byteLength(prompt), usage: usage(messages), skillEvents,
    observedModels: [...new Set(messages.filter(m => m.info.role === 'assistant').map(m => `${m.info.providerID}/${m.info.modelID}`))],
    observedVariants: [...new Set(messages.filter(m => m.info.role === 'user').map(m => m.info.model?.variant ?? null))],
    rejected: gate.events.filter(e => e.type === 'control.rejected'),
  };
  await save(path.join(home, 'execution.json'), result);
  return result;
}
