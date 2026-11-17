import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture } from './helpers.mjs';
import { Skills, SkillSession } from '../src/skills.mjs';
import { readSkillPackage } from '../src/skill-format.mjs';
import { Toolkit, toolkitTools } from '../src/toolkit-mcp.mjs';
import { mcpResponse } from '../src/skills-mcp.mjs';
import { projectIdentity } from '../src/workspace.mjs';

const packages = [
  { id: 'phantom-card', version: '1.3.0', actions: ['card.prepare'] },
  { id: 'phantom-memory', version: '1.2.0', actions: ['memory.recall', 'memory.consolidate'] },
];

for (const { id, version, actions } of packages) {
  test(`${id}: paquete real publicable, resolución y carga MCP con ciclo de retirada`, async t => {
    const f = await fixture(t), data = path.join(f.home, 'state');
    const registry = new Skills(path.join(data, 'skills.sqlite'));
    const toolkit = new Toolkit({ data, client: 'codex' });
    t.after(() => { toolkit.close(); registry.close(); });
    let requestId = 0;
    const rpc = (method, params) => mcpResponse({ jsonrpc: '2.0', id: ++requestId, method, params }, {
      tools: toolkitTools, call: (name, args) => toolkit.call(name, args),
      serverInfo: { name: 'workflow-skills-test', version: '1.0.0' },
    });
    const call = async (name, args) => {
      const response = await rpc('tools/call', { name, arguments: { workspace: f.root, ...args } });
      assert.equal(response.error, undefined);
      assert.notEqual(response.result.isError, true, response.result.content[0].text);
      return JSON.parse(response.result.content[0].text);
    };
    assert.equal((await rpc('initialize', { protocolVersion: '2025-03-26' })).result.protocolVersion, '2025-03-26');
    const tools = (await rpc('tools/list')).result.tools.map(tool => tool.name);
    assert.ok(tools.includes('skills_resolve')); assert.ok(tools.includes('skills_load'));
    for (const action of actions) assert.deepEqual((await call('skills_resolve', { action })).skills, []);

    const manifestFile = fileURLToPath(new URL(`../toolkit/${id}.json`, import.meta.url));
    const raw = JSON.parse(await readFile(manifestFile, 'utf8'));
    assert.equal(raw.bodyFile, `${id}.md`);
    const manifest = await readSkillPackage(manifestFile);
    assert.equal(manifest.id, id); assert.equal(manifest.version, version);
    assert.deepEqual(manifest.actions, [...actions].sort()); assert.deepEqual(manifest.resources, []);
    const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(manifest.body);
    assert.ok(frontmatter, 'El cuerpo publica frontmatter');
    const fields = Object.fromEntries(frontmatter[1].split(/\r?\n/).map(line => {
      const separator = line.indexOf(':');
      assert.ok(separator > 0);
      return [line.slice(0, separator), line.slice(separator + 1).trim()];
    }));
    assert.equal(fields.name, id); assert.equal(fields.description, manifest.description);
    const available = ['read', 'phantom_context', 'phantom_source'];
    assert.ok(manifest.requiresTools.every(tool => available.includes(tool)));

    const published = await registry.publish(null, manifest);
    await assert.rejects(() => registry.publish(null, { ...manifest, body: manifest.body + '\nChanged\n' }), /immutable|inmutable|conflict/i);
    for (const action of actions) {
      const resolved = await call('skills_resolve', { action });
      assert.equal(resolved.total, 1); assert.deepEqual(resolved.conflicts, []);
      assert.deepEqual(resolved.skills[0].ref, published.ref);
      assert.equal(resolved.skills[0].body, undefined, 'Resolver entrega metadatos sin el cuerpo');
      const loaded = await call('skills_load', { ref: resolved.skills[0].ref, reload: true });
      assert.equal(loaded.status, 'loaded'); assert.equal(loaded.body, manifest.body);
      assert.deepEqual(loaded.ref, published.ref);
      assert.deepEqual(loaded.requiresTools, manifest.requiresTools);
      assert.deepEqual(loaded.resources, []);
      assert.equal(loaded.bindings.phantom_context.tool, 'context');
      assert.equal(loaded.bindings.phantom_source.tool, 'source');
    }

    const project = (await projectIdentity(f.root)).id;
    assert.equal(new SkillSession(registry, project, { tools: available }).prepare({ actions }).required.length, 1);
    assert.throws(() => new SkillSession(registry, project, { tools: [] }).prepare({ actions }), /skill_incompatible/);
    const invalid = await rpc('tools/call', { name: 'skills_load', arguments: {
      workspace: f.root, ref: { ...published.ref, sha256: '0'.repeat(64) },
    } });
    assert.equal(invalid.result.isError, true, 'No carga una referencia con hash ajeno');
    await registry.retire(null, id, version);
    for (const action of actions) assert.deepEqual((await call('skills_resolve', { action })).skills, []);
    const retired = await rpc('tools/call', { name: 'skills_load', arguments: { workspace: f.root, ref: published.ref } });
    assert.equal(retired.result.isError, true);
    assert.equal(f.store.list().length, 0, 'Consultar skills no crea tareas ni runs');
  });
}
