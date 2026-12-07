// Contraparte real: host actual + servidor MCP del monorepo. Solo el proveedor es determinista.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { serveToolkitHttp } from '../../../packages/harness/src/toolkit-http.mjs';
import { Store } from '../../../packages/harness/src/store.mjs';
const hostRoot = process.env.PHANTOM_E2E_HOST_ROOT;
if (!hostRoot) throw new Error('Define PHANTOM_E2E_HOST_ROOT con el checkout del host actual');
const { createHost } = await import(pathToFileURL(path.join(hostRoot, 'host/server.mjs')));
const limits = { start() {}, stop() {}, subscribe() { return () => {}; }, list: async () => [], poke: async () => {} };
const startHost = () => createHost({ dataDir: process.env.PHANTOM_WORKSPACE_HOME, providerOptions: { limits }, hooksOptions: { enabled: false }, activityOptions: { launch: async () => null } });
const startHarness = () => serveToolkitHttp({ data: process.env.PHANTOM_HOME, port: 0, events: { pollIntervalMs: 10 } });
let host = await startHost(), harness = await startHarness();
await host.invoke('settings.update', { patch: { claudePath: process.env.PHANTOM_E2E_CLAUDE, phantomPath: process.env.PHANTOM_CLI, phantomData: process.env.PHANTOM_HOME } });
process.send?.({ type: 'ready', socket: host.socketPath });
process.on('message', async message => {
  try {
    if (message.type === 'restart-host') { await host.close(); host = await startHost(); }
    else if (message.type === 'restart-harness') {
      await harness.close();
      const store = new Store(path.join(process.env.PHANTOM_HOME, 'phantom.sqlite'));
      try { store.create({ goal: 'Tarea creada durante la desconexión', lane: 'direct', workspace: message.workspace, scope: ['sum.mjs'], checks: [{ name: 'Suma', argv: [process.execPath, 'check.mjs'] }] }); }
      finally { store.close(); }
      harness = await startHarness();
    } else if (message.type === 'close') {
      await host.close(); await harness.close(); process.send?.({ id: message.id, ok: true }); process.exit(0);
    } else throw new Error('Comando de fixture desconocido');
    process.send?.({ id: message.id, ok: true });
  } catch (error) { process.send?.({ id: message.id, error: error.message }); }
});
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => { await host.close(); await harness.close(); process.exit(0); });
