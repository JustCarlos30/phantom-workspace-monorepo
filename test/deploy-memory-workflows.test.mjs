import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { patchToolkit } from '../scripts/deploy-memory-workflows.mjs';

const conventionParts = {
  import: "import { conventionTools, Conventions } from './conventions.mjs';\n",
  tools: '  ...conventionTools,\n',
  getter: '  get conventions() { return this._conventions ??= new Conventions(); }\n',
  close: 'this._conventions?.close(); ',
  handler: "    if (name === 'conventions_list') return this.conventions.list(root);\n",
};
function fixture(conventions = false) {
  return `import { packageInfo, cliFile } from './package-info.mjs';
${conventions ? conventionParts.import : ''}export const toolkitTools = [
  { name: 'context' },
${conventions ? conventionParts.tools : ''}];
export const toolkitInstructions = 'Contexto y tareas. ${conventions ? 'Consulta convenciones sin elevarlas a mandato. ' : ''}';
export class Toolkit {
  constructor() { this.roots = 0; }
  get knowledge() { return this._knowledge ??= { add: (root, memory) => ({ root, ...memory }) }; }
${conventions ? conventionParts.getter : ''}  close() { ${conventions ? conventionParts.close : ''}this.closed = true; }
  async root(value) { this.roots++; if (value !== '/allowed') throw new Error('workspace_scope'); return value; }
  bindings() {
    return Object.fromEntries(['context', 'source', 'skills_resolve', 'skills_load', 'skills_resource'${conventions ? ", 'conventions_list'" : ''}].map(name => [name, name]));
  }
  async call(name, args, signal) {
    signal?.throwIfAborted();
    if (name === 'tasks' && args.operation === 'runtime') return { authority: 'Consulta contexto y tareas. ${conventions ? 'Conserva convenciones.' : ''}' };
    const root = await this.root(args.workspace);
${conventions ? conventionParts.handler : ''}    if (name === 'context') return { root };
    throw new Error('Herramienta desconocida');
  }
}
`;
}

for (const conventions of [false, true]) {
  test(`parche aditivo funcional ${conventions ? 'con' : 'sin'} conventions, idempotente y aislado de HOME`, async t => {
    const root = await mkdtemp(path.join(tmpdir(), 'phantom-patch-test-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const original = fixture(conventions), patched = patchToolkit(original);
    assert.equal(patchToolkit(patched), patched);
    if (conventions) for (const bytes of Object.values(conventionParts)) assert.ok(patched.includes(bytes), bytes);
    for (const file of ['memory-mcp.mjs', 'skill-format.mjs']) await writeFile(path.join(root, file), await readFile(new URL(`../src/${file}`, import.meta.url)));
    await writeFile(path.join(root, 'package-info.mjs'), "export const packageInfo = () => ({}), cliFile = '/fixture';\n");
    await writeFile(path.join(root, 'conventions.mjs'), `export const conventionTools = [{ name: 'conventions_list', description: 'Original' }];
export class Conventions { list(root) { return { root, conventions: ['original'] }; } close() { this.closed = true; } }
`);
    await writeFile(path.join(root, 'toolkit-mcp.mjs'), patched);
    const { Toolkit, toolkitTools, toolkitInstructions } = await import(pathToFileURL(path.join(root, 'toolkit-mcp.mjs')).href);
    const toolkit = new Toolkit();
    assert.ok(toolkitTools.some(t => t.name === 'memory_add'));
    assert.equal(toolkit.bindings().memory_query, 'memory_query');
    assert.match(toolkitInstructions, /card\.prepare/); assert.match(toolkitInstructions, /memory\.consolidate/);
    assert.match((await toolkit.call('tasks', { operation: 'runtime' })).authority, /memoria del operador/);
    const memory = { key: 'test', title: 'Test', kind: 'rule', body: 'Prueba' };
    assert.deepEqual(await toolkit.call('memory_add', { workspace: '/allowed', memory }), { root: '/allowed', ...memory });
    await assert.rejects(toolkit.call('memory_add', { workspace: '/other', memory }), /workspace_scope/);
    for (const args of [null, [], 'bad']) await assert.rejects(toolkit.call('memory_add', args), /Argumentos inválidos/);
    await assert.rejects(toolkit.call('memory_add', { workspace: '/allowed', memory, extra: true }), /campo desconocido/);
    const abort = new AbortController(); abort.abort(new Error('cancelled'));
    await assert.rejects(toolkit.call('memory_add', { workspace: '/allowed', memory }, abort.signal), /cancelled/);
    if (conventions) {
      assert.deepEqual(toolkitTools.find(t => t.name === 'conventions_list'), { name: 'conventions_list', description: 'Original' });
      assert.equal(toolkit.bindings().conventions_list, 'conventions_list');
      assert.deepEqual(await toolkit.call('conventions_list', { workspace: '/allowed' }), { root: '/allowed', conventions: ['original'] });
      const instance = toolkit.conventions; toolkit.close(); assert.equal(instance.closed, true);
    } else toolkit.close();
    assert.equal(toolkit.closed, true);
  });
}

test('rechaza estructura inesperada, ambigua e incorporaciones parciales sin devolver un parche', () => {
  const original = fixture(true), patched = patchToolkit(original);
  for (const invalid of ['', original.replace('export const toolkitTools = [', 'export const toolkitTools = Object.freeze(['),
    original.replace('    const root = await this.root(args.workspace);', '    const root = args.workspace;'),
    original.replace("authority: '", "authority: `"),
    original + "\nimport { memoryMcpTools } from './memory-mcp.mjs';\n",
    original.replace('export const toolkitTools = [', 'export const toolkitTools = [\n  ...memoryMcpTools,'),
    patched.replace('  ...memoryMcpTools,\n', ''),
    patched.replace('    if (memoryToolNames.has(name)) return dispatchMemory(this.knowledge, root, name, args, signal);\n', ''),
    original.replace('    signal?.throwIfAborted();', '    signal?.throwIfAborted();\n    signal?.throwIfAborted();')]) {
    assert.throws(() => patchToolkit(invalid), /toolkit_shape|toolkit_partial/);
  }
});
