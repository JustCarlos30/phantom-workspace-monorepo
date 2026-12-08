import { build } from 'esbuild';

// Compila el módulo TS real sin arrancar Electron. Solo la fuente demo se sustituye: no es parte del test.
export async function loadModule(file) {
  const result = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'esm', alias: { '@ds': new URL('../../../packages/ui/src', import.meta.url).pathname },
    plugins: [{ name: 'demo-boundary', setup(builder) {
      builder.onResolve({ filter: /^\.\/demo$/ }, args => args.importer.endsWith('/data/harness.ts') ? { path: 'demo', namespace: 'test' } : undefined);
      builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const createDemoSource = () => ({workspace:{tasks:[]}, connect(){return ()=>{}}});' }));
    } }],
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
}

export const document = (id, fields = {}) => ({
  readVersion: 1, id, kind: 'task', status: 'ready', updatedAt: new Date().toISOString(),
  contract: { goal: id, lane: 'direct', scope: ['a.txt'], checks: [], dependencies: [], budget: {} },
  run: null, controller: null, ...fields,
});

export async function until(predicate, timeout = 3000) {
  const end = Date.now() + timeout;
  while (!predicate()) {
    if (Date.now() > end) throw new Error('timeout esperando el estado observable');
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}
