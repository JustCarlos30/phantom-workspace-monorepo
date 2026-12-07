import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cases, catalog, changeFor, filesFor, promptFor, packet, resolveSkills } from '../evaluations/skill-retrieval/protocol.mjs';
import { callTool } from '../evaluations/skill-retrieval/server.mjs';
import { evaluate } from '../evaluations/skill-retrieval/oracle.mjs';

async function temp(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'skills-pilot-test-'));
  t.after(() => rm(root, { recursive: true, force: true })); return root;
}

test('resolución por ámbito y versión: compone general/proyecto y excluye retiradas', () => {
  const cobalto = callTool('cobalto', 'resolve', { action: 'commit.prepare' }).skills;
  assert.deepEqual(cobalto.map(s => `${s.id}@${s.version}`), ['general/prepare-commit@1.0.0', 'project/cobalto/commit@2.0.0']);
  assert.ok(cobalto.every(s => !Object.hasOwn(s, 'body')));
  const jade = callTool('jade', 'resolve', { action: 'commit.prepare' }).skills;
  assert.deepEqual(jade.map(s => s.id), ['general/prepare-commit', 'project/jade/commit']);
  assert.deepEqual(callTool('cobalto', 'resolve', { action: 'code.fix-arithmetic' }).skills, []);
  for (const ref of cobalto) assert.deepEqual(callTool('cobalto', 'load', ref), packet(catalog.find(s => s.id === ref.id && s.version === ref.version)));
  const retired = catalog.find(s => !s.active), foreign = catalog.find(s => s.project === 'jade');
  assert.throws(() => callTool('cobalto', 'load', retired), /retirada/);
  assert.throws(() => callTool('cobalto', 'load', foreign), /ajena/);
  assert.throws(() => callTool('cobalto', 'load', { ...cobalto[0], sha256: 'changed' }), /hash/);
});

test('el control informado recibe exactamente los cuerpos recuperables, sin filtrar reglas a bare/mcp', () => {
  for (const item of cases) {
    const inline = promptFor(item, 'inline');
    const marker = 'Contexto aplicable, seleccionado previamente y con versión fijada:\n';
    assert.deepEqual(JSON.parse(inline.split(marker)[1]), resolveSkills(item.project, item.action).map(packet));
    for (const mode of ['bare', 'mcp']) for (const skill of catalog) assert.equal(promptFor(item, mode).includes(skill.body), false);
  }
});

test('MCP stdio real anuncia herramientas y registra recuperación sin cargar otros proyectos', async t => {
  const root = await temp(t), events = path.join(root, 'events.jsonl');
  const server = fileURLToPath(new URL('../evaluations/skill-retrieval/server.mjs', import.meta.url));
  const child = spawn(process.execPath, [server, 'cobalto', events], { stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => child.kill());
  let stdout = '', stderr = ''; child.stdout.on('data', c => { stdout += c; }); child.stderr.on('data', c => { stderr += c; });
  const ended = new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
  const frames = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
    { id: 3, method: 'tools/call', params: { name: 'resolve', arguments: { action: 'commit.prepare' } } },
    { id: 4, method: 'tools/call', params: { name: 'load', arguments: catalog.find(s => s.project === 'jade') } },
  ];
  child.stdin.end(frames.map(f => JSON.stringify({ jsonrpc: '2.0', ...f })).join('\n') + '\n');
  assert.equal(await ended, 0, stderr);
  const answers = stdout.trim().split('\n').map(JSON.parse);
  assert.equal(answers.length, 4); assert.equal(answers[0].result.protocolVersion, '2025-03-26');
  assert.deepEqual(answers[1].result.tools.map(t => t.name), ['resolve', 'load']);
  assert.equal(JSON.parse(answers[2].result.content[0].text).skills.length, 2);
  assert.equal(answers[3].result.isError, true);
  const recorded = (await readFile(events, 'utf8')).trim().split('\n').map(JSON.parse);
  assert.deepEqual(recorded.map(e => e.type), ['skills.resolved', 'skill.rejected']);
});

test('oráculo distingue calidad básica, convención de proyecto y versión retirada', async t => {
  const root = await temp(t), item = cases[0], data = changeFor(item.project);
  await writeFile(path.join(root, item.file), 'PENDIENTE\n');
  assert.equal((await evaluate(root, item)).passed, false);
  await writeFile(path.join(root, item.file), `fix(catalog): conserva el cursor\n\nTicket: ${data.ticket}\nChecked: ${data.validation.command} => ${data.validation.result}\n`);
  const stale = await evaluate(root, item);
  assert.equal(stale.common.every(c => c.passed), true); assert.equal(stale.passed, false);
  await writeFile(path.join(root, item.file), `fix[catalog]: conserva el cursor al reintentar\n\nWork-Item: ${data.ticket}\nValidation: ${data.validation.command} => ${data.validation.result}\n`);
  assert.equal((await evaluate(root, item)).passed, true);
  assert.equal((await evaluate(root, cases[1])).passed, false);
  const jade = changeFor('jade');
  await writeFile(path.join(root, item.file), `${jade.ticket} | catalog/fix | conserva el cursor al reintentar\n\nEvidence: ${jade.validation.command} :: ${jade.validation.result}\n`);
  assert.equal((await evaluate(root, cases[1])).passed, true);
});

test('control negativo verifica ejecución funcional y rechaza la base incorrecta', async t => {
  const root = await temp(t), item = cases[2];
  await writeFile(path.join(root, item.file), filesFor(item)[item.file]);
  assert.equal((await evaluate(root, item)).passed, false);
  await writeFile(path.join(root, item.file), 'export const sum = (a, b) => a + b;\n');
  const result = await evaluate(root, item);
  assert.equal(result.passed, true); assert.equal(result.common.length, 4); assert.deepEqual(result.conventions, []);
});
