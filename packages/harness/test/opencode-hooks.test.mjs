import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile, stat, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { opencodeHooks, opencodeHooksFile, OPENCODE_HOOK_EVENTS } from '../src/opencode-hooks.mjs';
import { serveToolkitHttp, httpToken } from '../src/toolkit-http.mjs';
import { Knowledge } from '../src/knowledge.mjs';
import { cliFile } from '../src/package-info.mjs';
import phantomHooks from '../integrations/opencode/hooks.mjs';

test('opencode-hooks: instala el plugin de usuario, es idempotente, respeta un archivo ajeno y desinstala lo suyo', async t => {
  const f = await fixture(t), home = path.join(f.home, 'h'), data = path.join(f.home, 'state'), env = {};
  const file = opencodeHooksFile({ home, env });
  assert.equal(file, path.join(home, '.config/opencode/plugin/phantom-hooks.js'));
  assert.deepEqual(await opencodeHooks('status', { data, home, env }), { file, installed: false, events: [] });
  assert.deepEqual(await opencodeHooks('install', { data, home, env, port: 47998, dryRun: true }), { file, changed: true, dryRun: true });
  await assert.rejects(access(file), 'dry-run no escribe');
  assert.equal((await opencodeHooks('install', { data, home, env, port: 47998 })).changed, true);
  const text = await readFile(file, 'utf8');
  assert.match(text, /^\/\/ phantom-harness:opencode-hooks/);
  assert.ok(text.includes(JSON.stringify({ url: 'http://127.0.0.1:47998/hooks/memory?client=opencode', token: await httpToken(data, { create: false }) })));
  assert.equal((await stat(file)).mode & 0o777, 0o600, 'lleva el token');
  assert.equal((await opencodeHooks('install', { data, home, env, port: 47998 })).changed, false, 'idempotente');
  assert.deepEqual((await opencodeHooks('status', { data, home, env })).events, [...OPENCODE_HOOK_EVENTS]);
  assert.equal((await opencodeHooks('uninstall', { data, home, env, dryRun: true })).dryRun, true);
  assert.equal((await opencodeHooks('uninstall', { data, home, env })).changed, true);
  await assert.rejects(access(file));
  await writeFile(file, 'export default async () => ({});\n');
  await assert.rejects(opencodeHooks('install', { data, home, env }), /install_conflict/);
  await assert.rejects(opencodeHooks('uninstall', { data, home, env }), /install_conflict/);
  assert.equal(await readFile(file, 'utf8'), 'export default async () => ({});\n', 'un plugin ajeno no se toca');
  assert.equal(opencodeHooksFile({ home, env: { XDG_CONFIG_HOME: path.join(f.home, 'x') } }), path.join(f.home, 'x/opencode/plugin/phantom-hooks.js'));
});

test('install --user --transport http con opencode instala también el plugin, y uninstall/install-status son simétricos', async t => {
  const f = await fixture(t), home = path.join(f.home, 'home'), data = path.join(f.home, 'state');
  await mkdir(home, { recursive: true });
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config') };
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, [cliFile, ...args, '--data', data], { env, encoding: 'utf8' }));
  const file = path.join(home, '.config/opencode/plugin/phantom-hooks.js');
  assert.equal(cli('install', '--target', 'opencode', '--user', '--transport', 'http', '--dry-run').hooks.opencode.dryRun, true);
  await assert.rejects(access(file));
  assert.equal(cli('install', '--target', 'opencode', '--user', '--transport', 'http').hooks.opencode.changed, true);
  assert.equal(cli('install-status', '--target', 'opencode', '--user').hooks.opencode.installed, true);
  assert.equal(cli('uninstall', '--target', 'opencode', '--user').hooks.opencode.changed, true);
  await assert.rejects(access(file));
  assert.equal(cli('install-status', '--target', 'opencode', '--user').hooks.opencode.installed, false);
});

test('plugin de OpenCode: memoria en el system prompt, guardia de git y compuerta de consolidación contra el servidor real', async t => {
  const f = await fixture(t), data = path.join(f.home, 'state');
  // Checkout en main: la guardia de git solo actúa en el checkout compartido.
  const repo = path.join(f.home, 'shared');
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  const k = new Knowledge(path.join(data, 'knowledge.sqlite'));
  await k.add(repo, { key: 'docs-es', kind: 'decision', space: 'project', title: 'Idioma', body: 'Documentos en español.', scope: '.' });
  k.close();
  const served = await serveToolkitHttp({ data, port: 0, discovery: false }); t.after(() => served.close());
  const config = { url: `${served.url.replace('/mcp', '/hooks/memory')}?client=opencode`, token: await httpToken(data, { create: false }) };
  const prompts = [];
  const transcript = [
    { info: { role: 'user' }, parts: [{ type: 'text', text: 'arregla sum' }] },
    { info: { role: 'assistant' }, parts: [{ type: 'tool', tool: 'edit', callID: 'c1', state: { status: 'completed', input: { filePath: path.join(repo, 'sum.mjs') } } },
      { type: 'text', text: 'Listo.' }] },
  ];
  const client = { session: {
    get: async () => ({ data: { id: 's1', directory: repo } }),
    messages: async () => ({ data: transcript }),
    promptAsync: async request => { prompts.push(request); return { data: null }; },
  } };
  const hooks = await phantomHooks({ client, directory: repo }, { config });
  assert.deepEqual(Object.keys(hooks).sort(), ['chat.message', 'event', 'experimental.chat.system.transform', 'tool.execute.before']);

  await hooks['chat.message']({ sessionID: 's1' }, { message: {}, parts: [{ type: 'text', text: 'hola' }] });
  const output = { system: ['base'] };
  await hooks['experimental.chat.system.transform']({ sessionID: 's1' }, output);
  assert.equal(output.system.length, 2);
  assert.match(output.system[1], /docs-es: Idioma\. Documentos en español\./);
  const other = { system: [] };
  await hooks['experimental.chat.system.transform']({ sessionID: 'otra' }, other);
  assert.deepEqual(other.system, [], 'solo la sesión cebada');

  await assert.rejects(hooks['tool.execute.before']({ tool: 'bash', sessionID: 's1', callID: 'x' }, { args: { command: 'git reset --hard' } }), /Phantom: main es un checkout compartido/);
  await hooks['tool.execute.before']({ tool: 'bash', sessionID: 's1', callID: 'y' }, { args: { command: 'git status' } });
  await hooks['tool.execute.before']({ tool: 'read', sessionID: 's1', callID: 'z' }, { args: {} });

  await hooks.event({ event: { type: 'session.idle', properties: { sessionID: 's1' } } });
  assert.equal(prompts.length, 1, 'cambió código sin decidir memoria: se le pide una vez');
  assert.match(prompts[0].body.parts[0].text, /sum\.mjs/);
  assert.equal(prompts[0].path.id, 's1');
  await hooks.event({ event: { type: 'session.idle', properties: { sessionID: 's1' } } });
  assert.equal(prompts.length, 1, 'una sola vez por sesión');

  transcript[1].parts[1].text = 'Listo.\nmemoria: noop (sin hallazgos)';
  const justified = await phantomHooks({ client: { session: { ...client.session, get: async () => ({ data: { id: 's2', directory: repo } }) } }, directory: repo }, { config });
  await justified.event({ event: { type: 'session.idle', properties: { sessionID: 's2' } } });
  assert.equal(prompts.length, 1, 'justificado en el último mensaje');
});

test('plugin de OpenCode: sin configuración o dentro de una corrida de Phantom no engancha nada; un fallo nunca bloquea', async t => {
  assert.deepEqual(await phantomHooks({}, { config: null }), {});
  const saved = process.env.PHANTOM_CONTROL_URL;
  process.env.PHANTOM_CONTROL_URL = 'http://127.0.0.1:1';
  t.after(() => { if (saved === undefined) delete process.env.PHANTOM_CONTROL_URL; else process.env.PHANTOM_CONTROL_URL = saved; });
  assert.deepEqual(await phantomHooks({}, { config: { url: 'http://x', token: 't' } }), {});
  delete process.env.PHANTOM_CONTROL_URL;
  const hooks = await phantomHooks({ directory: '/' }, { config: { url: 'http://127.0.0.1:9/hooks/memory', token: 't' }, fetch: async () => { throw new Error('caído'); } });
  await hooks['tool.execute.before']({ tool: 'bash', sessionID: 's' }, { args: { command: 'git reset --hard' } });
  await hooks['chat.message']({ sessionID: 's' }, { parts: [] });
});

test('toTranscript traduce ediciones, apply_patch, bash con resultado y herramientas de memoria al formato de Claude Code', () => {
  const lines = phantomHooks.toTranscript([
    { info: { role: 'assistant' }, parts: [
      { type: 'tool', tool: 'write', callID: 'w', state: { status: 'completed', input: { filePath: '/r/a.mjs' } } },
      { type: 'tool', tool: 'apply_patch', callID: 'p', state: { status: 'completed', input: { patchText: '*** Begin Patch\n*** Update File: src/b.mjs\n*** Add File: src/c.mjs\n*** End Patch' } } },
      { type: 'tool', tool: 'bash', callID: 'b', state: { status: 'completed', input: { command: 'node --test' }, output: '# fail 1' } },
      { type: 'tool', tool: 'phantom_memory_add', callID: 'm', state: { status: 'completed', input: {} } },
    ] },
  ]).split('\n').map(line => JSON.parse(line));
  const uses = lines.flatMap(line => line.message.content).filter(block => block.type === 'tool_use');
  assert.deepEqual(uses.map(use => [use.name, use.input.file_path ?? use.input.command ?? null]), [
    ['Write', '/r/a.mjs'], ['Edit', 'src/b.mjs'], ['Edit', 'src/c.mjs'], ['Bash', 'node --test'], ['phantom_memory_add', null]]);
  const result = lines.flatMap(line => line.message.content).find(block => block.type === 'tool_result');
  assert.deepEqual([result.tool_use_id, result.content], ['b', '# fail 1']);
});
