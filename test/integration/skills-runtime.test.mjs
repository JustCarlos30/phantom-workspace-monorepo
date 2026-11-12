import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture } from '../helpers.mjs';
import { Skills } from '../../src/skills.mjs';
import { execute } from '../../src/runtime.mjs';
import { toolSequenceProvider } from '../../examples/tool-sequence-provider.mjs';
import { hash } from '../../src/workspace.mjs';

const make = (id, body, extra = {}) => ({ id, version: '1.0.0', description: `Procedimiento ${id}`, actions: ['arithmetic.fix'], body, ...extra });
const options = (f, mock) => ({ model: 'fixture/fixture-model', provider: mock.config, artifacts: path.join(f.home, 'artifacts'),
  env: { OPENCODE_DB: path.join(f.home, 'engine.db'), OPENCODE_DISABLE_MODELS_FETCH: '1' } });

test('CLI do --action precarga general/proyecto, fija versiones y conserva evidencia en la tarea', { timeout: 90000 }, async t => {
  const f = await fixture(t), registry = new Skills(path.join(f.home, 'state/skills.sqlite')); t.after(() => registry.close());
  const general = await registry.publish(null, make('general/sum', 'GLOBAL_RULE_V1: suma ambos números.'));
  const projectRule = await registry.publish(f.root, make('project/sum', 'PROJECT_RULE_V1: conserva la firma sum y personal.txt.'));
  await registry.publish(null, make('unrelated', 'UNRELATED_BODY_MUST_NOT_LOAD', { actions: ['release.prepare'] }));
  const mock = await toolSequenceProvider(async (body, turn) => {
    if (turn === 0) {
      const initial = JSON.stringify(body);
      assert.ok(initial.includes('GLOBAL_RULE_V1')); assert.ok(initial.includes('PROJECT_RULE_V1'));
      assert.equal(initial.includes('UNRELATED_BODY_MUST_NOT_LOAD'), false);
      assert.ok(body.tools.some(t => t.function.name === 'phantom_skills_resolve'));
      assert.ok(body.tools.some(t => t.function.name === 'phantom_context'));
      await registry.publish(null, make('general/sum', 'GLOBAL_RULE_V2: nueva versión para próximos intentos.', { version: '2.0.0' }));
      return [{ name: 'read', args: { filePath: path.join(f.root, 'sum.mjs') } }];
    }
    if (turn === 1) return [{ name: 'edit', args: { filePath: path.join(f.root, 'sum.mjs'), oldString: 'a - b', newString: 'a + b' } }];
    return 'Suma corregida para verificación.';
  }); t.after(mock.close);
  const provider = path.join(f.home, 'provider.json'); await writeFile(provider, JSON.stringify(mock.config));
  const bin = fileURLToPath(new URL('../../bin/phantom.mjs', import.meta.url));
  const { stdout } = await promisify(execFile)(process.execPath, [bin, 'do', 'Corrige la suma', '--workspace', f.root, '--scope', 'sum.mjs',
    '--check', JSON.stringify([process.execPath, 'check.mjs']), '--protect', 'check.mjs', '--action', 'arithmetic.fix',
    '--model', 'fixture/fixture-model', '--provider-config', provider, '--data', path.join(f.home, 'state'), '--json'],
  { env: { ...process.env, ...options(f, mock).env }, timeout: 80000, maxBuffer: 2 * 1024 * 1024 });
  const { task, run } = JSON.parse(stdout);
  assert.deepEqual(mock.errors, []); assert.equal(task.status, 'completed');
  assert.deepEqual(task.contract.skills.actions, ['arithmetic.fix']);
  assert.deepEqual(run.skills.references, [general.ref, projectRule.ref]);
  assert.deepEqual(task.skillContext.references, run.skills.references);
  assert.equal(run.tools, 2); // la resolución del controlador no gasta turnos del modelo
  assert.equal((await registry.select(null, 'general/sum')).ref.version, '2.0.0');
  const saved = JSON.parse(await readFile(path.join(run.result.artifacts, 'skills.json'), 'utf8'));
  assert.equal(saved.loaded.length, 2); assert.equal(saved.loaded[0].ref.version, '1.0.0');
  assert.ok(f.store.events(task.id).some(e => e.type === 'skill.loaded' && e.data.via === 'initial'));
});

test('OpenCode consulta el MCP real bajo demanda, recupera recurso y deduplica el cuerpo', { timeout: 90000 }, async t => {
  const f = await fixture(t), registry = new Skills(path.join(f.home, 'state/skills.sqlite')); t.after(() => registry.close());
  const body = 'LAZY_SKILL_BODY: consulta references/operator.txt antes de corregir sum.';
  const content = 'LAZY_RESOURCE_CONTENT: el operador esperado es +.';
  const published = await registry.publish(null, make('sum-guide', body, { resources: [{ name: 'references/operator.txt', content }] }));
  const steps = [
    { name: 'phantom_skills_resolve', args: { action: 'arithmetic.fix' } },
    { name: 'phantom_skills_load', args: { ref: published.ref } },
    { name: 'phantom_skills_resource', args: { ref: published.ref, name: 'references/operator.txt' } },
    { name: 'phantom_skills_load', args: { ref: published.ref } },
    { name: 'read', args: { filePath: path.join(f.root, 'sum.mjs') } },
    { name: 'edit', args: { filePath: path.join(f.root, 'sum.mjs'), oldString: 'a - b', newString: 'a + b' } },
  ];
  const mock = await toolSequenceProvider((request, turn) => {
    if (turn === 0) { assert.equal(JSON.stringify(request).includes(body), false); assert.equal(JSON.stringify(request).includes(content), false); }
    return steps[turn] ? [steps[turn]] : 'Corrección lista.';
  }); t.after(mock.close);
  const task = f.store.create({ ...f.spec, budget: { ...f.spec.budget, maxTurns: 8, maxTools: 12 } });
  const result = await execute(f.store, task.id, { ...options(f, mock), skills: registry, knowledge: false });
  assert.deepEqual(mock.errors, []); assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun), events = f.store.events(task.id);
  assert.equal(run.tools, steps.length);
  assert.deepEqual(events.filter(e => e.type === 'control.rejected'), []);
  assert.equal(events.filter(e => e.type === 'skill.loaded').length, 1);
  assert.equal(events.filter(e => e.type === 'skill.reused').length, 1);
  assert.equal(events.filter(e => e.type === 'skill.resource_loaded').length, 1);
  assert.deepEqual(run.skills.references, [published.ref]); assert.equal(run.skills.resources.length, 1);
  const initial = JSON.parse(await readFile(path.join(run.result.artifacts, 'context.json'), 'utf8'));
  assert.deepEqual(initial.skills.required, []);
  const saved = JSON.parse(await readFile(path.join(run.result.artifacts, 'skills.json'), 'utf8'));
  assert.equal(saved.loaded[0].body, body); assert.equal(saved.resources[0].content, content);
  assert.equal(saved.bytes, Buffer.byteLength(body) + Buffer.byteLength(content));
  const reused = events.filter(e => e.type === 'action.observed' && e.data.tool === 'phantom_skills_load').at(-1);
  assert.match(reused.data.output, /already_loaded/); assert.equal(reused.data.output.includes(body), false);
});

test('retirar una skill fijada durante el modelo impide el efecto y el cierre', { timeout: 90000 }, async t => {
  const f = await fixture(t), registry = new Skills(path.join(f.home, 'state/skills.sqlite')); t.after(() => registry.close());
  await registry.publish(null, make('withdrawn', 'Esta revisión será retirada por el operador durante el intento.'));
  const mock = await toolSequenceProvider(async (_, turn) => {
    if (turn === 0) {
      await registry.retire(null, 'withdrawn', '1.0.0');
      return [{ name: 'edit', args: { filePath: path.join(f.root, 'sum.mjs'), oldString: 'a - b', newString: 'a + b' } }];
    }
    return 'No puedo continuar.';
  }); t.after(mock.close);
  const task = f.store.create({ ...f.spec, skills: { actions: ['arithmetic.fix'] } });
  const result = await execute(f.store, task.id, { ...options(f, mock), skills: registry, knowledge: false });
  assert.deepEqual(mock.errors, []); assert.equal(result.status, 'blocked');
  assert.match(await readFile(path.join(f.root, 'sum.mjs'), 'utf8'), /a - b/);
  assert.ok(f.store.events(task.id).some(e => e.type === 'control.rejected' && /skill_retired/.test(e.data.reason)));
});

test('contextFiles identifica un cuerpo precargado; Read y reload siguen devolviendo contenido íntegro', { timeout: 90000 }, async t => {
  const f = await fixture(t), registry = new Skills(path.join(f.home, 'state/skills.sqlite')); t.after(() => registry.close());
  const body = '# PROCEDURE_ALREADY_PRESENT\nConservar firma y código:\n  sum(a, b) → a + b.\n';
  await writeFile(path.join(f.root, 'procedure.md'), body);
  const published = await registry.publish(null, make('source-guide', body, { bodySource: 'procedure.md' }));
  const steps = [
    { name: 'read', args: { filePath: path.join(f.root, 'procedure.md') } },
    { name: 'phantom_skills_load', args: { ref: published.ref, reload: true } },
    { name: 'read', args: { filePath: path.join(f.root, 'sum.mjs') } },
    { name: 'edit', args: { filePath: path.join(f.root, 'sum.mjs'), oldString: 'a - b', newString: 'a + b' } },
  ];
  const mock = await toolSequenceProvider((request, turn) => {
    if (turn === 0) {
      const text = request.messages.map(m => typeof m.content === 'string' ? m.content : (m.content ?? []).filter(p => p.type === 'text').map(p => p.text).join('\n')).find(s => s.includes('CONTEXTO INICIAL (fuentes y hashes)\n'));
      const profile = JSON.parse(text.split('CONTEXTO INICIAL (fuentes y hashes)\n')[1]);
      assert.equal(profile.contextFiles[0].path, 'procedure.md'); assert.equal(profile.contextFiles[0].hash, hash(body));
      assert.equal(profile.skills.required[0].body, body); assert.equal(profile.contextFiles[0].contentRef, '#/skills/required/0/body');
    }
    if (turn === 1) assert.match(request.messages.findLast(m => m.role === 'tool').content, /PROCEDURE_ALREADY_PRESENT/);
    if (turn === 2) assert.equal(JSON.parse(request.messages.findLast(m => m.role === 'tool').content).body, body);
    return steps[turn] ? [steps[turn]] : 'Suma corregida.';
  }); t.after(mock.close);
  const task = f.store.create({ ...f.spec, skills: { actions: ['arithmetic.fix'] }, budget: { ...f.spec.budget, maxTurns: 8, maxTools: 12 } });
  const result = await execute(f.store, task.id, { ...options(f, mock), skills: registry });
  assert.deepEqual(mock.errors, []); assert.equal(result.status, 'completed', result.reason);
  const run = f.store.run(result.latestRun); assert.equal(run.contextDelivery.verifiedFiles, 1);
  const delivery = JSON.parse(await readFile(path.join(run.artifacts, 'prompt-context.json'), 'utf8'));
  assert.equal(delivery.contextFiles[0].hash, hash(body)); assert.equal(mock.requests.length, 5);
});
