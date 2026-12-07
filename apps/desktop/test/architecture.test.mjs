import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { judgePolicy, judgeRequiredFiles } from '../../../packages/harness/src/policy.mjs';
const root = fileURLToPath(new URL('../../../', import.meta.url));
async function graph(entries) {
  return (await build({ absWorkingDir: root, entryPoints: entries, outdir: 'unused-architecture-output', write: false, bundle: true, platform: 'node', format: 'esm', metafile: true, external: ['electron'] })).metafile.inputs;
}

test('los módulos extraídos conservan la protección de juez del proyecto', async () => {
  const files = ['contract-schema.mjs', 'path-rules.mjs', 'engine-connection.mjs', 'task-protocol.mjs', 'task-vocabulary.mjs'].map(file => `packages/harness/src/${file}`);
  assert.deepEqual(judgeRequiredFiles(await judgePolicy(root), files), files);
});

test('el main de Electron solo puede importar el contrato puro del harness', async () => {
  const inputs = await graph(['apps/desktop/src/main/index.ts', 'apps/desktop/src/shared/harness.ts']);
  const harness = Object.keys(inputs).filter(file => file.startsWith('packages/harness/'));
  assert.deepEqual(harness.sort(), ['packages/harness/src/task-protocol.mjs', 'packages/harness/src/task-vocabulary.mjs']);
  for (const file of harness) assert.ok(inputs[file].imports.every(item => !item.path.startsWith('node:')), 'el contrato no debe hacer I/O ni abrir bases/procesos');
});

test('el modelo de UI importa vocabulario sin arrastrar validadores ni runtime al renderer', async () => {
  const inputs = await graph(['packages/ui/src/patterns/task/model.ts']);
  assert.deepEqual(Object.keys(inputs).filter(file => file.startsWith('packages/harness/')), ['packages/harness/src/task-vocabulary.mjs']);
  assert.ok(!Object.keys(inputs).some(file => file.includes('node_modules/zod/')));
});

test('contrato, política, juez y runtime forman un grafo sin ciclos, incluidos imports dinámicos', async () => {
  const inputs = await graph(['packages/harness/src/runtime.mjs', 'packages/harness/src/toolkit-http.mjs']);
  const active = new Set(), seen = new Set(), stack = [];
  const visit = file => {
    if (!inputs[file] || !file.startsWith('packages/harness/')) return;
    assert.ok(!active.has(file), `Ciclo de arquitectura: ${[...stack, file].join(' → ')}`);
    if (seen.has(file)) return;
    active.add(file); stack.push(file);
    for (const entry of inputs[file].imports) if (!entry.external) visit(entry.path);
    stack.pop(); active.delete(file); seen.add(file);
  };
  for (const file of Object.keys(inputs)) visit(file);
});
