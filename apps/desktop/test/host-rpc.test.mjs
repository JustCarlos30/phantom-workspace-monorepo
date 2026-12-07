import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadModule, until } from './load.mjs';
const { HostRpc } = await loadModule('../src/main/host-rpc.ts');
const { sessionCommandSchema } = await loadModule('../src/main/workspace.ts');

test('socket real: correlaciona RPC, informa resultado ambiguo y reconecta sin reproducir escrituras', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-rpc-')), socketPath = path.join(home, 'host.sock');
  let calls = 0;
  const peers = new Set(), states = [];
  const server = net.createServer(socket => {
    peers.add(socket); socket.once('close', () => peers.delete(socket));
    let buffer = '';
    socket.on('data', data => {
      buffer += data;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const message = JSON.parse(buffer.slice(0, i)); buffer = buffer.slice(i + 1); calls++;
        if (message.method === 'write') socket.destroy();
        else socket.write(`${JSON.stringify({ id: message.id, result: { value: message.payload.value } })}\n`);
      }
    });
  });
  await new Promise(resolve => server.listen(socketPath, resolve));
  const rpc = new HostRpc(socketPath, connected => states.push(connected), () => {});
  t.after(async () => { rpc.close(); for (const peer of peers) peer.destroy(); await new Promise(resolve => server.close(resolve)); await rm(home, { recursive: true, force: true }); });
  assert.deepEqual(await rpc.request('read', { value: 3 }), { value: 3 });
  await assert.rejects(rpc.request('write', {}), /desconocido/);
  await until(() => states.filter(Boolean).length === 2);
  assert.equal(calls, 2, 'no se reprodujo la escritura al reconectar');
  assert.deepEqual(await rpc.request('read', { value: 4 }), { value: 4 });
  rpc.close(); await assert.rejects(rpc.request('read'), /cerrada/);
});

test('el IPC admite únicamente comandos conocidos y parámetros acotados', () => {
  assert.equal(sessionCommandSchema.safeParse({ type: 'send', text: 'hola' }).success, true);
  for (const command of [{ type: 'host.shutdown' }, { type: 'stop', arbitrary: true }, { type: 'send', text: '' }, { type: 'permission', requestId: 'x', decision: 'total' }]) {
    assert.equal(sessionCommandSchema.safeParse(command).success, false);
  }
});
