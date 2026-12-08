import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Knowledge } from '../../../packages/harness/src/knowledge.mjs';
import { serveToolkitHttp } from '../../../packages/harness/src/toolkit-http.mjs';
import { loadModule } from './load.mjs';
const { ContextReader, memoryEditSchema, memoryRetireSchema } = await loadModule('../src/main/context.ts');
const { toContextView, conflictNotice } = await loadModule('../src/renderer/data/context.ts');
const { freshness, memoryGroups, memoriesIn, needsUpdate, skillsFor } = await loadModule('../../../packages/ui/src/patterns/context/model.ts');

const project = { id: 'w', name: 'repo', path: '/repo', branch: 'main' };
const memory = (id, fields = {}) => ({
  id, key: `clave.${id}`, kind: 'fact', title: `Memoria ${id}`, body: `Cuerpo de ${id}`, scope: '.', space: 'project', revision: 1, state: 'active',
  validity: { status: 'current', changedEvidence: [] }, evidence: [{ root: '/repo', path: 'a.txt', hash: 'h', observedAt: '2026-12-07T00:00:00Z' }],
  origin: { kind: 'local_operator', declared: true }, createdAt: '2026-12-07T00:00:00Z', updatedAt: '2026-12-07T00:00:00Z', expiresAt: null,
  workspaceId: 'x', projectId: 'y', evidenceMeaning: 'Hashes…', ...fields,
});

/** Servidor MCP falso: JSON-RPC por HTTP con sesión y Bearer, como `toolkit-http`. Las herramientas las da la prueba. */
async function fakeMcp(t, tools) {
  const calls = [];
  const server = http.createServer((request, response) => {
    if (request.headers.authorization !== 'Bearer secreto') { response.writeHead(401).end('sin token'); return; }
    if (request.method === 'DELETE') { response.writeHead(200).end(); return; }
    let body = '';
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      const message = JSON.parse(body);
      if (message.id === undefined) { response.writeHead(202).end(); return; }
      let result;
      if (message.method === 'initialize') result = { serverInfo: { name: 'falso', version: '9.9.9' } };
      else {
        const { name, arguments: args } = message.params; calls.push({ name, args });
        try { result = { content: [{ type: 'text', text: JSON.stringify(tools[name](args)) }] }; }
        catch (error) { result = { isError: true, content: [{ type: 'text', text: error.message }] }; }
      }
      response.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 's1' }).end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const reader = new ContextReader({ locate: async () => ({ url: `http://127.0.0.1:${server.address().port}/mcp`, token: 'secreto', workspace: '/repo' }), timeoutMs: 2000 });
  t.after(async () => { reader.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  return { reader, calls };
}
const skill = (id, scope = 'global') => ({ ref: { scope, id, version: '1.0.0', sha256: 'a'.repeat(64) }, description: `Skill ${id}`, actions: [`${id}.hacer`], requiresTools: [], resourceCount: 0, state: 'published' });
const tools = (overrides = {}) => ({
  memory_query: ({ operation, offset = 0, limit }) => {
    if (operation === 'history') return { history: [{ revision: 1, reason: 'created', at: '2026-12-06T00:00:00Z', record: { title: 'Antes' } }, { revision: 2, reason: 'La fuente cambió de sitio', at: '2026-12-07T00:00:00Z', record: { title: 'Después' } }], total: 2, limit, offset, truncated: false };
    const all = [
      memory('vigente', { kind: 'decision', body: 'Decidido en task_ed03c947 y confirmado después.' }),
      memory('cambiada', { validity: { status: 'stale', changedEvidence: [{ path: 'a.txt', reason: 'hash_changed' }] } }),
      memory('perdida', { validity: { status: 'current', changedEvidence: [{ path: 'a.txt', reason: 'ENOENT: no such file' }] } }),
      memory('retirada', { state: 'retired', validity: { status: 'retired' } }),
    ];
    // Dos por página, para ejercitar la paginación aunque se pidan cien.
    const memories = all.slice(offset, offset + 2);
    return { memories, total: all.length, limit, offset, truncated: offset + memories.length < all.length };
  },
  docs: () => ({ root: '/repo', total: 2, stale: 1, next: '…', docs: [
    { path: 'docs/arquitectura/a.md', status: 'stale', sources: ['src/a.ts'], commits: [{ hash: 'abc1234', date: '2026-12-07', subject: 'Cambia a' }], commitCount: 1, uncommitted: ['src/a.ts'], lastUpdate: 'def5678' },
    { path: 'docs/arquitectura/b.md', status: 'current', sources: ['src/b.ts'], lastUpdate: 'def5678' },
  ] }),
  skills_resolve: ({ list, offset = 0 }) => {
    if (list !== true) throw new Error('Indica action o query, o list:true para enumerar');
    // Una por página, para ejercitar la paginación aunque se pidan cien.
    const all = [skill('phantom-card'), skill('local', 'project:p')], skills = all.slice(offset, offset + 1);
    return { project: 'p', skills, total: all.length, offset, truncated: offset + skills.length < all.length, conflicts: [], compatibility: '…' };
  },
  ...overrides,
});

test('lee memoria paginada, documentos y skills del harness y los traduce a la hoja sin escribir nada', async t => {
  const { reader, calls } = await fakeMcp(t, tools());
  const document = await reader.read(project);
  assert.deepEqual(document.project, { id: 'w', name: 'repo', path: '/repo' });
  assert.ok(document.memory.ok && document.documents.ok && document.skills.ok);
  assert.deepEqual(document.memory.value.map(item => item.id), ['vigente', 'cambiada', 'perdida', 'retirada']);
  // Del registro de Knowledge solo sale lo que la hoja usa: ni la raíz absoluta ni el hash de la evidencia.
  assert.deepEqual(document.memory.value[0].evidence, [{ path: 'a.txt', observedAt: '2026-12-07T00:00:00Z' }]);
  assert.equal('workspaceId' in document.memory.value[0], false);
  assert.deepEqual(calls.map(call => call.name).sort(), ['docs', 'memory_query', 'memory_query', 'skills_resolve', 'skills_resolve']);
  assert.deepEqual(calls.filter(call => call.name === 'skills_resolve').map(call => [call.args.list, call.args.limit, call.args.offset, call.args.query]), [[true, 100, 0, undefined], [true, 100, 1, undefined]]);
  assert.ok(calls.every(call => call.args.workspace === '/repo'), 'cada llamada nombra la raíz del proyecto abierto');
  assert.deepEqual(calls.filter(call => call.name === 'memory_query').map(call => [call.args.operation, call.args.offset]), [['list', 0], ['list', 2]]);

  const { data, problems } = toContextView(document);
  assert.deepEqual(problems, {});
  const [entry] = data.projects;
  assert.deepEqual(entry.memories.map(freshness), ['current', 'changed', 'missing', 'retired']);
  assert.deepEqual(memoryGroups(memoriesIn(data, entry.id)).map(group => [group.id, group.items.length]), [['attention', 2], ['current', 1], ['retired', 1]]);
  assert.equal(entry.memories[0].body, 'Decidido en task_ed03c947 y confirmado después.');
  assert.deepEqual(entry.memories[0].bodyTasks, ['task_ed03c947']);
  assert.deepEqual(entry.drift.map(doc => [doc.path, needsUpdate(doc)]), [['docs/arquitectura/a.md', true], ['docs/arquitectura/b.md', false]]);
  // El harness no guarda propuestas ni quién lee cada documento: van vacíos, no de demostración.
  assert.deepEqual([entry.proposals, entry.documents], [[], []]);
  assert.deepEqual(skillsFor(data.skills, entry.id).map(item => [item.id, item.origin, item.version, item.project]), [['phantom-card', 'catalog', '1.0.0', undefined], ['local', 'project', '1.0.0', 'repo']]);

  const history = await reader.history(project, 'cambiada');
  assert.deepEqual(history.revisions.map(item => [item.revision, item.reason, item.title]), [[1, 'created', 'Antes'], [2, 'La fuente cambió de sitio', 'Después']]);
  assert.deepEqual(toContextView(document, { cambiada: history }).data.projects[0].memories[1].history, history.revisions);
  assert.deepEqual(calls.at(-1), { name: 'memory_query', args: { workspace: '/repo', operation: 'history', id: 'cambiada', limit: 100, offset: 0 } });
});

test('una parte que falla o llega incompleta se dice en su pestaña y no tapa las demás', async t => {
  const { reader } = await fakeMcp(t, tools({
    docs: () => { throw new Error('git no respondió a tiempo'); },
    // Un harness que dice tener más y repite la primera página: se dice, no se da la lista por completa.
    skills_resolve: () => ({ project: 'p', skills: [skill('a')], total: 31, offset: 0, truncated: true, conflicts: [], compatibility: '…' }),
  }));
  const document = await reader.read(project);
  assert.equal(document.memory.ok, true);
  assert.deepEqual(document.documents, { ok: false, message: 'git no respondió a tiempo' });
  const { data, problems } = toContextView(document);
  assert.equal(problems.documents.text, 'git no respondió a tiempo');
  assert.match(problems.skills.text, /Paginación de las skills sin avance/);
  assert.equal(problems.memory, undefined);
  assert.equal(data.projects[0].drift, undefined, 'sin lectura no se afirma que no haya documentos viejos');
  assert.equal(data.projects[0].memories.length, 4);
});

test('una respuesta con otra forma o una paginación que no avanza se rechaza, no se pinta a medias', async t => {
  const { reader } = await fakeMcp(t, tools({
    memory_query: ({ limit, offset }) => ({ memories: [memory('rara', { kind: 'recuerdo' })], total: 1, limit, offset, truncated: false }),
    docs: () => ({ docs: [{ path: 'a.md', status: 'obsoleto', sources: [] }] }),
  }));
  const document = await reader.read(project);
  assert.equal(document.memory.ok, false); assert.equal(document.documents.ok, false); assert.equal(document.skills.ok, true);
  const stuck = await fakeMcp(t, tools({ memory_query: ({ limit }) => ({ memories: [memory('a')], total: 9, limit, offset: 0, truncated: true }) }));
  assert.match((await stuck.reader.read(project)).memory.message, /sin avance/);
});

test('sin servicio del harness, la lectura dice cómo iniciarlo', async () => {
  const reader = new ContextReader({ locate: async () => ({ url: 'http://127.0.0.1:9/mcp', token: 'x', workspace: '/repo' }), timeoutMs: 1000 });
  await assert.rejects(reader.read(project), /phantom mcp-service install/);
  await assert.rejects(new ContextReader({ locate: async () => ({ url: 'https://example.com/mcp', token: 'x', workspace: '/repo' }) }).read(project), /loopback/);
});

test('servidor MCP real: vigencia por evidencia, retiro con historial y documento que quedó viejo', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-desktop-context-'));
  const root = path.join(home, 'repo'), data = path.join(home, 'data');
  await mkdir(path.join(root, 'docs'), { recursive: true }); await mkdir(data);
  const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=prueba', '-c', 'user.email=prueba@example.invalid', ...args]);
  execFileSync('git', ['init', '-q', '-b', 'main', root]);
  await writeFile(path.join(root, 'a.txt'), 'uno'); await writeFile(path.join(root, 'b.txt'), 'uno');
  await writeFile(path.join(root, 'docs/a.md'), '---\nsources: [a.txt]\n---\n# A\n');
  await writeFile(path.join(root, 'docs/b.md'), '---\nsources: [b.txt]\n---\n# B\n');
  git('add', '.'); git('commit', '-qm', 'base');
  const knowledge = new Knowledge(path.join(data, 'knowledge.sqlite'));
  const kept = await knowledge.add(root, { key: 'regla.vigente', kind: 'rule', title: 'Regla vigente', body: 'Así se trabaja aquí.', space: 'project' });
  const drifted = await knowledge.add(root, { key: 'bug.a', kind: 'fact', title: 'Hecho sobre a', body: 'a.txt dice uno.', evidence: ['a.txt'], space: 'project' });
  const gone = await knowledge.add(root, { key: 'bug.b', kind: 'fact', title: 'Hecho retirado', body: 'b.txt dice uno.', evidence: ['b.txt'], space: 'project' });
  await knowledge.retire(root, gone.id, 1, 'Ya no aplica');
  knowledge.close();
  await writeFile(path.join(root, 'a.txt'), 'dos'); git('commit', '-qam', 'Cambia a');
  const served = await serveToolkitHttp({ data, port: 0, token: 'test-token-'.repeat(4), discovery: false });
  const reader = new ContextReader({ locate: async () => ({ url: served.url, token: 'test-token-'.repeat(4), workspace: root }) });
  t.after(async () => { reader.close(); await served.close(); await rm(home, { recursive: true, force: true }); });

  const document = await reader.read({ id: 'w', name: 'repo', path: root, branch: 'main' });
  assert.ok(document.memory.ok, document.memory.message); assert.ok(document.documents.ok, document.documents.message); assert.ok(document.skills.ok, document.skills.message);
  const { data: view } = toContextView(document);
  const byId = new Map(view.projects[0].memories.map(record => [record.id, record]));
  assert.deepEqual([kept, drifted, gone].map(record => freshness(byId.get(record.id))), ['current', 'changed', 'retired']);
  assert.deepEqual(byId.get(drifted.id).validity.changedEvidence, [{ path: 'a.txt', reason: 'hash_changed' }]);
  assert.equal(byId.get(drifted.id).body, 'a.txt dice uno.');
  assert.deepEqual(view.projects[0].drift.map(doc => [doc.path, doc.status, doc.commits?.map(commit => commit.subject)]), [['docs/a.md', 'stale', ['Cambia a']], ['docs/b.md', 'current', undefined]]);
  assert.deepEqual(document.skills.value, { entries: [], total: 0, truncated: false });
  const history = await reader.history({ id: 'w', name: 'repo', path: root, branch: 'main' }, gone.id);
  assert.deepEqual(history.revisions.map(item => [item.revision, item.reason]), [[1, 'created'], [2, 'Ya no aplica']]);
});

test('servidor MCP real: corregir y retirar con la revisión leída; un choque de revisión no escribe y se dice', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-desktop-context-write-'));
  const root = path.join(home, 'repo'), data = path.join(home, 'data');
  await mkdir(root, { recursive: true }); await mkdir(data);
  execFileSync('git', ['init', '-q', '-b', 'main', root]);
  await writeFile(path.join(root, 'a.txt'), 'uno');
  execFileSync('git', ['-C', root, '-c', 'user.name=prueba', '-c', 'user.email=prueba@example.invalid', 'add', '.']);
  execFileSync('git', ['-C', root, '-c', 'user.name=prueba', '-c', 'user.email=prueba@example.invalid', 'commit', '-qm', 'base']);
  const knowledge = new Knowledge(path.join(data, 'knowledge.sqlite'));
  const fact = await knowledge.add(root, { key: 'bug.a', kind: 'fact', title: 'Hecho sobre a', body: 'a.txt dice uno.', evidence: ['a.txt'], space: 'project', scope: 'a.txt' });
  const rule = await knowledge.add(root, { key: 'regla.x', kind: 'rule', title: 'Regla', body: 'Así se trabaja.', space: 'project' });
  knowledge.close();
  await writeFile(path.join(root, 'a.txt'), 'dos');
  const served = await serveToolkitHttp({ data, port: 0, token: 'test-token-'.repeat(4), discovery: false });
  const reader = new ContextReader({ locate: async () => ({ url: served.url, token: 'test-token-'.repeat(4), workspace: root }) });
  t.after(async () => { reader.close(); await served.close(); await rm(home, { recursive: true, force: true }); });
  const repo = { id: 'w', name: 'repo', path: root, branch: 'main' };
  const record = async id => (await reader.read(repo)).memory.value.find(item => item.id === id);
  assert.equal((await record(fact.id)).validity.status, 'stale');

  // Corregir: cambia título y texto; clave, tipo, alcance, espacio y fuentes se conservan; la fuente se vuelve a observar.
  assert.deepEqual(await reader.edit(repo, { id: fact.id, revision: 1, title: 'Hecho corregido', body: 'a.txt dice dos.', reason: 'El archivo cambió' }), { ok: true, revision: 2 });
  const edited = await record(fact.id);
  assert.deepEqual([edited.title, edited.body, edited.key, edited.kind, edited.scope, edited.space, edited.revision, edited.validity.status, edited.evidence.map(item => item.path)],
    ['Hecho corregido', 'a.txt dice dos.', 'bug.a', 'fact', 'a.txt', 'project', 2, 'current', ['a.txt']]);
  assert.deepEqual((await reader.history(repo, fact.id)).revisions.map(item => [item.revision, item.reason]), [[1, 'created'], [2, 'El archivo cambió']]);

  // Con la revisión vieja (otra sesión escribió antes): no se escribe nada y vuelve como conflicto, al corregir y al retirar.
  const stale = await reader.edit(repo, { id: fact.id, revision: 1, title: 'Pisa', body: 'Pisa lo de otro.', reason: 'Llego tarde' });
  assert.deepEqual(stale, { ok: false, conflict: true, message: 'Otra sesión la cambió (ahora va por la revisión 2).' });
  assert.deepEqual(await reader.retire(repo, { id: fact.id, revision: 1, reason: 'Llego tarde' }), { ok: false, conflict: true, message: 'Otra sesión la cambió antes.' });
  assert.equal((await record(fact.id)).title, 'Hecho corregido');
  assert.match(conflictNotice('Hecho corregido', stale.message).text, /«Hecho corregido» no se tocó\. Otra sesión la cambió \(ahora va por la revisión 2\)\. La lista se recargó/);

  // Retirar: queda retirada con su motivo en el historial; una retirada ya no se corrige ni se retira otra vez.
  assert.deepEqual(await reader.retire(repo, { id: rule.id, revision: 1, reason: 'Ya no aplica' }), { ok: true, revision: 2 });
  assert.equal((await record(rule.id)).state, 'retired');
  assert.deepEqual((await reader.history(repo, rule.id)).revisions.at(-1).reason, 'Ya no aplica');
  assert.deepEqual(await reader.edit(repo, { id: rule.id, revision: 2, title: 'Revive', body: 'No debe.', reason: 'Intento' }), { ok: false, conflict: true, message: 'La memoria ya está retirada.' });
  await assert.rejects(reader.retire(repo, { id: rule.id, revision: 2, reason: 'Otra vez' }), /ya está retirada/);

  // Lo que entra del renderer se valida: motivo obligatorio, revisión entera, sin campos de más.
  for (const bad of [{ id: fact.id, revision: 2, title: 'T', body: 'B', reason: '  ' }, { id: fact.id, revision: 2, title: '', body: 'B', reason: 'r' }, { id: '../x', revision: 2, title: 'T', body: 'B', reason: 'r' }, { id: fact.id, revision: 2, title: 'T', body: 'B', reason: 'r', key: 'otra' }]) assert.throws(() => memoryEditSchema.parse(bad));
  for (const bad of [{ id: fact.id, revision: 0, reason: 'r' }, { id: fact.id, revision: 2 }, { id: fact.id, revision: 2.5, reason: 'r' }]) assert.throws(() => memoryRetireSchema.parse(bad));
});
