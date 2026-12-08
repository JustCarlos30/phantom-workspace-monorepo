import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadModule, until } from './load.mjs';
const { WorkspaceController } = await loadModule('../src/main/workspace.ts');

// Un host mínimo por socket real, con el protocolo del host actual: `chat.models` responde por nodo.
test('el catálogo de modelos llega por proveedor desde chat.models y elegir uno se confirma en el host', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-models-')), socketPath = path.join(home, 'host.sock'), project = path.join(home, 'repo');
  execFileSync('git', ['init', '-q', '-b', 'main', project]);
  execFileSync('git', ['-c', 'user.name=prueba', '-c', 'user.email=prueba@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'inicio'], { cwd: project });
  const chats = {
    a: { provider: 'claude', running: false, model: null, models: {}, reasoning: {}, meta: { model: 'claude-observado' }, messages: [], queue: [] },
    b: { provider: 'codex', running: false, model: null, models: {}, reasoning: {}, messages: [], queue: [] },
    c: { provider: 'opencode', running: false, model: null, models: {}, reasoning: {}, messages: [], queue: [] },
  };
  const calls = [], peers = new Set();
  const answer = ({ method, payload }) => {
    calls.push({ method, payload });
    if (method === 'workspace.open') return { id: 'w', name: 'repo', canonicalPath: payload.path, nodes: [] };
    if (method === 'state.get') return { workspaces: [{ id: 'w', name: 'repo', canonicalPath: project, nodes: Object.entries(chats).map(([id, chat]) => ({ id, title: id, type: 'terminal', data: { chat: { provider: chat.provider } } })) }] };
    if (method === 'chat.get') return chats[payload.nodeId];
    if (method === 'chat.models') {
      const provider = chats[payload.nodeId].provider;
      if (provider === 'claude') return { provider, items: [{ id: 'opus', group: 'Alias' }, { id: 'sonnet', group: 'Alias' }, { id: 'opus', group: 'Repetido' }] };
      if (provider === 'opencode') return { provider, items: [{ id: 'zai/glm-5', group: 'zai', variants: ['high'] }] };
      throw new Error('Codex no pudo listar sus modelos: tiempo de espera agotado');
    }
    if (method === 'chat.configure') {
      const chat = chats[payload.nodeId];
      if (payload.model) chat.model = payload.model;
      if (payload.reasoning) chat.reasoning = { ...chat.reasoning, [chat.provider]: payload.reasoning };
      return chat;
    }
    throw new Error(`Método inesperado: ${method}`);
  };
  const server = net.createServer(socket => {
    peers.add(socket); socket.once('close', () => peers.delete(socket));
    let buffer = '';
    socket.on('data', data => {
      buffer += data;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const message = JSON.parse(buffer.slice(0, i)); buffer = buffer.slice(i + 1);
        let reply; try { reply = { id: message.id, result: answer(message) }; } catch (error) { reply = { id: message.id, error: { message: error.message } }; }
        socket.write(`${JSON.stringify(reply)}\n`);
      }
    });
  });
  await new Promise(resolve => server.listen(socketPath, resolve));
  const previous = process.env.PHANTOM_HOST_SOCKET; process.env.PHANTOM_HOST_SOCKET = socketPath;
  let state;
  const controller = new WorkspaceController(next => { state = next; }, async () => {});
  t.after(async () => {
    controller.close(); if (previous === undefined) delete process.env.PHANTOM_HOST_SOCKET; else process.env.PHANTOM_HOST_SOCKET = previous;
    for (const peer of peers) peer.destroy(); await new Promise(resolve => server.close(resolve)); await rm(home, { recursive: true, force: true });
  });
  await controller.open(project);
  await until(() => state.models.claude && state.models.opencode && calls.filter(call => call.method === 'chat.models').length === 3);
  // Ids sin repetir, tal como los publica el host; el proveedor cuyo listado falla queda sin catálogo.
  assert.deepEqual(state.models, { claude: ['opus', 'sonnet'], opencode: ['zai/glm-5'] });
  assert.equal(state.sessions.length, 3, 'un catálogo fallido no impide ver las sesiones');

  await controller.command('a', { type: 'configure', change: { model: 'sonnet' } });
  await controller.command('a', { type: 'configure', change: { effort: 'high' } });
  assert.deepEqual(calls.filter(call => call.method === 'chat.configure').map(call => call.payload), [
    { workspaceId: 'w', nodeId: 'a', model: 'sonnet' }, { workspaceId: 'w', nodeId: 'a', reasoning: 'high' },
  ]);
  const chat = state.sessions.find(session => session.id === 'a').chat;
  assert.equal(chat.model, 'sonnet'); assert.equal(chat.meta.model, 'claude-observado'); assert.deepEqual(chat.reasoning, { claude: 'high' });
  // Las relecturas posteriores no vuelven a pedir un catálogo reciente ni reintentan enseguida el fallido.
  assert.equal(calls.filter(call => call.method === 'chat.models').length, 3);
});
