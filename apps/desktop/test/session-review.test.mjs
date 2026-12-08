import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadModule } from './load.mjs';
const { parseFileDiff, revertHunk, revertHunks, touchedPaths, changesMessage, resolveMessage, fileId, signature, leftoverSummary } = await loadModule('../src/shared/session-review.ts');
const { SessionReviewController, registerSessionReview } = await loadModule('../src/main/session-review.ts');

const numbered = (count, change = {}) => Array.from({ length: count }, (_, index) => change[index + 1] ?? `línea ${index + 1}`);

/** Un repositorio real: el diff que se interpreta y se deshace es el que escribe Git, no uno hecho a mano. */
async function repository(t, before) {
  const dir = await mkdtemp(path.join(tmpdir(), 'phantom-review-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...args], { encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  await writeFile(path.join(dir, 'a.txt'), before); git('add', '.'); git('commit', '-qm', 'base');
  return { dir, diff: async after => { await writeFile(path.join(dir, 'a.txt'), after); return git('diff', '--no-color', 'HEAD', '--', 'a.txt'); } };
}

test('deshacer un trozo deja el resto del archivo intacto y deshacerlos todos devuelve la base', async t => {
  const before = `${numbered(30).join('\n')}\n`, after = `${numbered(30, { 2: 'cambio arriba', 27: 'cambio abajo' }).join('\n')}\nlínea añadida\n`;
  const repo = await repository(t, before);
  const { hunks, binary } = parseFileDiff(await repo.diff(after), 'file-x');
  assert.equal(binary, false); assert.equal(hunks.length, 2);
  assert.deepEqual(hunks.map(hunk => hunk.id), ['file-x-h1', 'file-x-h24'], 'el id sale de la línea de la base');
  assert.equal(hunks[1].gap.count, 18);
  assert.deepEqual(hunks[0].lines.filter(line => line.kind !== 'context').map(line => [line.kind, line.old, line.new, line.text]), [['del', 2, undefined, 'línea 2'], ['add', undefined, 2, 'cambio arriba']]);
  const onlyTop = revertHunk(after, hunks[1]);
  assert.equal(onlyTop, `${numbered(30, { 2: 'cambio arriba' }).join('\n')}\n`);
  assert.equal(revertHunk(onlyTop, hunks[0]), before);
  assert.equal(revertHunks(after, hunks), before);
  // Tras descartar el de arriba, Git vuelve a dar el de abajo con el mismo id: la hoja abierta sigue apuntando bien.
  assert.deepEqual(parseFileDiff(await repo.diff(revertHunk(after, hunks[0])), 'file-x').hunks.map(hunk => hunk.id), ['file-x-h24']);
});

test('el salto de línea final se restituye en los dos sentidos y un borrado puro se reinserta', async t => {
  for (const [before, after] of [['uno\ndos\n', 'uno\ntres'], ['uno\ndos', 'uno\ntres\n'], ['uno\ndos', 'uno\ntres'], ['uno\ndos\ntres\n', 'uno\n'], ['uno\n', ''], ['', 'nuevo\n'], ['a\nb\nc\n', 'x\na\nb\nc\n']]) {
    const repo = await repository(t, before);
    const { hunks } = parseFileDiff(await repo.diff(after), 'f');
    assert.equal(revertHunks(after, hunks), before, JSON.stringify([before, after]));
  }
});

test('un archivo que cambió desde la lectura no se toca: ni se adivina el sitio ni se elige entre dos iguales', async t => {
  const before = `${numbered(12).join('\n')}\n`, after = `${numbered(12, { 6: 'editada' }).join('\n')}\n`;
  const [hunk] = parseFileDiff(await (await repository(t, before)).diff(after), 'f').hunks;
  assert.throws(() => revertHunk(after.replace('editada', 'otra cosa'), hunk), /cambió desde que leíste/);
  assert.throws(() => revertHunk(`${after}${after}`.replace('línea 1\n', ''), hunk), /cambió desde que leíste/, 'el bloque está dos veces y ninguna donde se leyó');
  // Desplazado por líneas nuevas arriba, pero sigue siendo único: se deshace ahí.
  assert.equal(revertHunk(`nueva\n${after}`, hunk), `nueva\n${before}`);
});

test('diff binario, atribución por herramientas y mensajes a la sesión', () => {
  assert.equal(parseFileDiff('diff --git a/x.png b/x.png\nindex 1..2 100644\nBinary files a/x.png and b/x.png differ\n', 'f').binary, true);
  const chat = { provider: 'claude', running: false, queue: [], messages: [{ id: 'a', role: 'assistant', parts: [
    { type: 'tool', id: '1', name: 'Edit', detail: 'src/a.ts', status: 'done' }, { type: 'tool', id: '2', name: 'Bash', detail: 'rm src/b.ts', status: 'done' },
    { type: 'tool', id: '3', name: 'Write', detail: '/repo/src/c.ts', status: 'done' }, { type: 'tool', id: '4', name: 'apply_patch', detail: './d.ts, e.ts', status: 'done' }, { type: 'text', text: 'Edit src/z.ts' },
  ] }] };
  assert.deepEqual([...touchedPaths(chat, '/repo')].sort(), ['d.ts', 'e.ts', 'src/a.ts', 'src/c.ts']);
  const review = { branch: 'phantom/terminal-1', files: [{ id: 'file-1', path: 'src/deep/a.ts' }] };
  assert.match(changesMessage(review, [{ id: 'c', fileId: 'file-1', hunkId: 'h', at: 0, label: 'línea 4', text: 'usa const' }]), /este comentario:\n- src\/deep\/a\.ts, línea 4: usa const$/);
  assert.match(resolveMessage('rama', 'main', ['a.ts'], true), /choca con main en a\.ts.*git merge main.*solicita de nuevo la incorporación/s);
  assert.equal(fileId('a"]b', new Set()), `file-${signature('a"]b')}`); assert.match(fileId('a', new Set([fileId('a', new Set())])), /b$/);
});

/* ---------- Controlador contra un host de guion: qué RPC se piden, con qué y en qué orden ---------- */

const project = { id: 'w', name: 'p', path: '/repo', branch: 'main' };
const chat = (running = false, tools = []) => ({ provider: 'claude', running, queue: [], messages: [{ id: 'u', role: 'user', parts: [{ type: 'text', text: 'Arregla la suma' }] }, { id: 'r', role: 'assistant', status: 'done', parts: tools.map((detail, index) => ({ type: 'tool', id: `t${index}`, name: 'Edit', detail, status: 'done' })) }] });
const DIFF = '--- a/sum.mjs\n+++ b/sum.mjs\n@@ -1,3 +1,3 @@\n uno\n-dos\n+DOS\n tres\n@@ -20,3 +20,3 @@ fn\n veinte\n-veintiuno\n+VEINTIUNO\n veintidós\n';
function host({ node, running = false, tools = [], files, overview, status, answers = {} }) {
  const calls = [];
  const data = node ?? { worktree: { path: '/wt/s', branch: 'phantom/terminal-s' }, cwd: '/wt/s', sessionId: 'pty-1' };
  const link = {
    project: () => project, node: id => id === 's' ? { id, title: 'Suma', data } : undefined, session: id => id === 's' ? { id, title: 'Suma', chat: chat(running, tools) } : undefined,
    async request(method, payload, timeoutMs) {
      calls.push({ method, payload, ...(timeoutMs ? { timeoutMs } : {}) });
      if (answers[method]) return typeof answers[method] === 'function' ? answers[method](payload) : answers[method];
      if (method === 'repo.changes') return { base: 'main', mergeBase: 'abc', head: 'def', files: files ?? [{ path: 'sum.mjs', status: 'M', added: 2, removed: 2, committed: false, uncommitted: true }] };
      if (method === 'repo.diff') return { text: DIFF, truncated: false };
      if (method === 'branch.overview') return overview ?? { available: true, integration: { enabled: false }, branches: [{ name: 'phantom/terminal-s', ahead: 1, behind: 0, conflicts: [], request: null }] };
      if (method === 'merge.status') return status ?? { available: true, enabled: false, auto: false, base: { branch: 'main' }, checks: { command: 'npm test', configured: false }, orchestrator: null };
      return {};
    },
  };
  return { controller: new SessionReviewController(link), calls, methods: () => calls.map(call => call.method) };
}

test('antes de cerrar: una sesión con copia propia y cambios dice qué rama y qué carpeta se quedan en disco', async () => {
  const dirty = host({ files: [{ path: 'sum.mjs', status: 'M', added: 2, removed: 2, committed: true, uncommitted: false }, { path: 'nuevo.txt', status: 'A', added: 1, removed: 0, committed: false, uncommitted: true }] });
  const left = await dirty.controller.leftover('s');
  assert.deepEqual(left, { branch: 'phantom/terminal-s', path: '/wt/s', files: 2, uncommitted: 1 });
  assert.deepEqual(dirty.calls, [{ method: 'repo.changes', payload: { workspaceId: 'w', tree: '/wt/s' } }], 'una sola lectura, de su copia');
  assert.equal(leftoverSummary(left), 'Tiene 2 archivos con cambios sin incorporar (1 sin registrar). Si la cierras, el host no los borra: su copia y su rama se quedan en disco.');
  assert.match(leftoverSummary({ ...left, files: 1, uncommitted: 1 }), /^Tiene 1 archivo con cambios sin incorporar, sin registrar\./);
  assert.match(leftoverSummary({ ...left, files: 3, uncommitted: 0 }), /^Tiene 3 archivos con cambios sin incorporar\./);
});

test('antes de cerrar: sin cambios, o sin copia propia, no hay nada que avisar y no se le pregunta a Git de más', async () => {
  const clean = host({ files: [] });
  assert.equal(await clean.controller.leftover('s'), null, 'copia limpia e incorporada: el host la retira al cerrar');
  const checkout = host({ node: { cwd: '/repo' } });
  assert.equal(await checkout.controller.leftover('s'), null, 'trabaja en la carpeta del proyecto: cerrar no deja copia');
  assert.deepEqual(checkout.calls, []);
  await assert.rejects(clean.controller.leftover('otra'), /no pertenece al proyecto abierto/);
  // Si el host no puede leer la copia, el fallo llega a la mesa, que pregunta sin saber: no se da por limpia.
  const broken = host({ answers: { 'repo.changes': () => { throw new Error('git no responde'); } } });
  await assert.rejects(broken.controller.leftover('s'), /git no responde/);
});

test('lee los cambios de la rama de la sesión: archivos, trozos, cuenta y estado de integración', async () => {
  const { controller, calls } = host({});
  const doc = await controller.read('s');
  assert.deepEqual([doc.scope, doc.branch, doc.base, doc.integration, doc.uncommitted, doc.queue], ['worktree', 'phantom/terminal-s', 'main', 'ready', 1, false]);
  assert.deepEqual(doc.changes, { files: 1, added: 2, removed: 2, list: [{ path: 'sum.mjs', added: 2, removed: 2 }] });
  assert.equal(doc.review.goal, 'Arregla la suma'); assert.equal(doc.review.integration, 'ready');
  assert.deepEqual(doc.review.files.map(file => [file.path, file.kind, file.hunks.length]), [['sum.mjs', 'modified', 2]]);
  assert.deepEqual(Object.keys(doc.review.files[0].hunks[0]).sort(), ['id', 'lines'], 'los datos internos del trozo no cruzan el IPC');
  assert.equal(doc.signatures['sum.mjs'], signature(DIFF));
  assert.deepEqual(calls.map(call => [call.method, call.payload.tree, call.payload.against]), [['repo.changes', '/wt/s', undefined], ['branch.overview', undefined, undefined], ['repo.diff', '/wt/s', 'base']]);
});

test('el conflicto previsto y la solicitud en cola salen del host; sin cambios no hay revisión', async () => {
  const clash = await host({ overview: { available: true, integration: { enabled: true }, branches: [{ name: 'phantom/terminal-s', conflicts: ['sum.mjs'], request: null }] } }).controller.read('s');
  assert.deepEqual([clash.integration, clash.queue, clash.review.files[0].conflict, clash.review.integration], ['conflict', true, true, 'conflict']);
  const queued = await host({ overview: { available: true, branches: [{ name: 'phantom/terminal-s', conflicts: [], request: 'merging' }] } }).controller.read('s');
  assert.equal(queued.integration, 'queued');
  const unknown = await host({ overview: { available: false, reason: 'sin rama', branches: [] } }).controller.read('s');
  assert.equal(unknown.integration, 'ready'); assert.match(unknown.notes[0], /no se sabe si choca/);
  const clean = await host({ files: [] }).controller.read('s');
  assert.deepEqual([clean.review, clean.changes, clean.integration], [null, null, undefined]);
});

test('una sesión sin copia propia solo responde de lo que su conversación editó en la carpeta del proyecto', async () => {
  const files = [{ path: 'sum.mjs', status: 'M', added: 1, removed: 1, uncommitted: true }, { path: 'ajeno.txt', status: 'A', added: 3, removed: 0, uncommitted: true }];
  const mine = host({ node: {}, tools: ['sum.mjs'], files });
  const doc = await mine.controller.read('s');
  assert.deepEqual([doc.scope, doc.branch, doc.integration, doc.uncommitted, doc.review.branch], ['checkout', 'main', undefined, 1, 'main · carpeta del proyecto']);
  assert.deepEqual(doc.review.files.map(file => file.path), ['sum.mjs']);
  assert.ok(!mine.methods().includes('branch.overview'));
  await assert.rejects(mine.controller.integrate('s'), /no tiene una rama propia que integrar/);
  await assert.rejects(mine.controller.commit('s'), /cambios sin registrar que esta sesión no editó \(ajeno\.txt\)/);
  assert.ok(!mine.methods().includes('branch.commit'));
  const alone = host({ node: {}, tools: ['sum.mjs'], files: [files[0]] });
  await alone.controller.commit('s');
  assert.deepEqual(alone.calls.find(call => call.method === 'branch.commit').payload, { workspaceId: 'w', branch: 'main', message: 'Suma: cambios de la sesión' });
  assert.equal((await host({ node: {}, files }).controller.read('s')).review, null, 'sin ediciones propias no se le atribuye nada');
  await assert.rejects(host({ node: { cwd: '/otra' } }).controller.read('s'), /no es del proyecto/);
  await assert.rejects(host({}).controller.read('otra'), /no pertenece al proyecto abierto/);
});

test('descartar un trozo lee el archivo, deshace solo ese trozo y lo guarda con la versión leída', async () => {
  const content = `uno\nDOS\ntres\n${numbered(16).map((_, index) => `l${index + 4}`).join('\n')}\nveinte\nVEINTIUNO\nveintidós\n`;
  const { controller, calls } = host({ answers: { 'repo.file.read': { editable: true, content, hash: 'h1' } } });
  await assert.rejects(controller.discard('s', { fileId: 'file-x' }), /vuelve a abrirla/, 'sin revisión servida no hay ids que resolver');
  const doc = await controller.read('s'), file = doc.review.files[0];
  await controller.discard('s', { fileId: file.id, hunkId: file.hunks[1].id });
  const write = calls.find(call => call.method === 'repo.file.write').payload;
  assert.deepEqual([write.tree, write.path, write.hash], ['/wt/s', 'sum.mjs', 'h1']);
  assert.equal(write.content, content.replace('VEINTIUNO', 'veintiuno'));
  await controller.discard('s', { fileId: file.id });
  assert.equal(calls.filter(call => call.method === 'repo.file.write').at(-1).payload.content, content.replace('VEINTIUNO', 'veintiuno').replace('DOS', 'dos'));
  await assert.rejects(controller.discard('s', { fileId: file.id, hunkId: 'file-x-h999' }), /ya no está en la revisión/);
});

test('descartar se niega cuando no puede hacerse bien: sesión trabajando, archivo nuevo, diff recortado o no editable', async () => {
  const busy = host({ running: true }); await busy.controller.read('s');
  await assert.rejects(busy.controller.discard('s', { fileId: 'x' }), /está trabajando/);
  const added = host({ files: [{ path: 'nuevo.txt', status: 'A', added: 3, removed: 0, uncommitted: true }] });
  const doc = await added.controller.read('s');
  await assert.rejects(added.controller.discard('s', { fileId: doc.review.files[0].id }), /nuevo\.txt es nuevo: pídele a la sesión/);
  const big = host({ answers: { 'repo.diff': { text: DIFF.slice(0, 60), truncated: true } } });
  const cut = await big.controller.read('s');
  assert.deepEqual(cut.review.files[0].hunks, []); assert.match(cut.notes[0], /demasiado grande/);
  await assert.rejects(big.controller.discard('s', { fileId: cut.review.files[0].id }), /no se leyó completo/);
  const binary = host({ answers: { 'repo.file.read': { editable: false, reason: 'Archivo binario' } } });
  const read = await binary.controller.read('s');
  await assert.rejects(binary.controller.discard('s', { fileId: read.review.files[0].id }), /Archivo binario/);
  for (const item of [busy, added, big, binary]) assert.ok(!item.methods().includes('repo.file.write'));
});

test('integrar sin cola registra lo pendiente y usa branch.integrate, que espera a las pruebas del host', async () => {
  const merged = host({ answers: { 'branch.integrate': { status: 'merged', branch: 'phantom/terminal-s', base: 'main', mergedOid: 'x', checks: { command: 'npm test', ok: true, durationMs: 5 } } } });
  const result = await merged.controller.integrate('s');
  assert.equal(result.outcome, 'integrated'); assert.match(result.detail, /pasaron las pruebas \(npm test\)/);
  assert.deepEqual(merged.methods().slice(0, 5), ['repo.changes', 'merge.status', 'repo.changes', 'branch.commit', 'branch.integrate']);
  const call = merged.calls.find(item => item.method === 'branch.integrate');
  assert.deepEqual(call.payload, { workspaceId: 'w', branch: 'phantom/terminal-s' }); assert.ok(call.timeoutMs >= 15 * 60_000);
  assert.ok(!merged.methods().includes('merge.submit') && !merged.methods().includes('merge.configure'), 'no activa la cola por su cuenta');
  const clash = await host({ files: [{ path: 'sum.mjs', status: 'M', added: 1, removed: 1, committed: true, uncommitted: false }], answers: { 'branch.integrate': { status: 'conflict', branch: 'b', base: 'main', conflicts: ['sum.mjs'] } } });
  const conflict = await clash.controller.integrate('s');
  assert.deepEqual([conflict.outcome, conflict.conflicts], ['conflict', ['sum.mjs']]); assert.ok(!clash.methods().includes('branch.commit'), 'sin cambios sueltos no hay commit');
  const failed = await host({ answers: { 'branch.integrate': { status: 'checks-failed', branch: 'b', base: 'main', checks: { command: 'npm test', ok: false, code: 1, timedOut: false, output: 'AssertionError: 5' } } } }).controller.integrate('s');
  assert.equal(failed.outcome, 'failed'); assert.match(failed.detail, /código 1\)\. El merge se deshizo\.\nAssertionError: 5/);
});

test('con la cola de incorporaciones activa, integrar la solicita desde la terminal de la sesión', async () => {
  const status = { available: true, enabled: true, auto: true, base: { branch: 'main' }, checks: { command: '', configured: true }, orchestrator: null };
  const queued = host({ status });
  const result = await queued.controller.integrate('s');
  assert.equal(result.outcome, 'queued'); assert.match(result.detail, /entra sola/);
  assert.deepEqual(queued.calls.find(call => call.method === 'merge.submit').payload, { sessionId: 'pty-1', summary: 'Suma' });
  assert.ok(!queued.methods().includes('branch.integrate'));
  assert.match((await host({ status: { ...status, auto: false } }).controller.integrate('s')).detail, /quedará en cola hasta que haya una/);
  await assert.rejects(host({ status, node: { worktree: { path: '/wt/s', branch: 'b' } } }).controller.integrate('s'), /no tiene una terminal del host/);
  await assert.rejects(host({ running: true }).controller.integrate('s'), /está trabajando/);
  await assert.rejects(host({ files: [] }).controller.integrate('s'), /no tiene cambios respecto a la base/);
  await assert.rejects(host({ status: { available: false, enabled: false, reason: 'HEAD separado' } }).controller.integrate('s'), /HEAD separado/);
});

test('pedir cambios y pedir que resuelva van a la conversación; los ajustes de Git no pasan por la revisión', async () => {
  const { controller, calls } = host({ overview: { available: true, branches: [{ name: 'phantom/terminal-s', conflicts: ['sum.mjs'], request: null }] } });
  await controller.requestChanges('s', 'Cambia esto'); await controller.askToResolve('s');
  const sent = calls.filter(call => call.method === 'chat.send').map(call => call.payload);
  assert.deepEqual(sent[0], { workspaceId: 'w', nodeId: 's', text: 'Cambia esto' });
  assert.match(sent[1].text, /phantom\/terminal-s choca con main en sum\.mjs/);
  const handlers = new Map(), seen = [];
  registerSessionReview((channel, run) => handlers.set(channel, run), () => ({ project: () => project, node: () => undefined, session: () => undefined, request: async (method, payload) => { seen.push({ method, payload }); return { available: true, enabled: false, checks: { command: 'node check.mjs', configured: true } }; } }));
  assert.deepEqual([...handlers.keys()].sort(), ['review:commit', 'review:discard', 'review:integrate', 'review:leftover', 'review:read', 'review:request-changes', 'review:resolve'],
    'un solo camino para merge.configure: Ajustes (settings:save); la revisión no lo expone');
  assert.equal(typeof controller.configureGit, 'undefined');
  assert.deepEqual(seen, []);
  assert.throws(() => handlers.get('review:read')('../x'), /Identificador inválido/);
  assert.throws(() => handlers.get('review:discard')('s', { fileId: 'f', path: '/etc/passwd' }));
  assert.throws(() => handlers.get('review:request-changes')('s', ''), /Mensaje inválido/);
});
