import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadModule } from './load.mjs';
const { RepoBridge, parseDiff, resolveProjectFile } = await loadModule('../src/main/repo.ts');
const { layoutGraph, branchesOf, commitsOf, parseRef, graphWidth } = await loadModule('../../../packages/ui/src/patterns/history/model.ts');

const project = { id: 'tienda', name: 'tienda-web', path: '/p/tienda', branch: 'main' };
const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40), D = 'd'.repeat(40);
const commit = (oid, parents, subject, refs = []) => ({ oid, parents, author: 'Ana', email: 'ana@example.test', at: '2026-12-07T10:00:00Z', subject, refs });

function fakeHost(table) {
  const calls = [];
  return { calls, request: async (method, payload) => { calls.push({ method, payload }); const reply = table[method]; if (!reply) throw new Error(`Método desconocido: ${method}`); return reply(payload); } };
}

test('grafo: pide el del proyecto abierto y limpia los textos', async () => {
  const host = fakeHost({ 'repo.graph': () => ({ available: true, head: 'main', commits: [commit(B, [A], 'Dos‮\u0007', ['HEAD -> main', 'phantom/terminal-s1']), commit(A, [], 'Uno')], more: true, observedAt: 'x' }) });
  const graph = await new RepoBridge(host, () => project).graph();
  assert.deepEqual(host.calls[0], { method: 'repo.graph', payload: { workspaceId: 'tienda', limit: 400 } });
  assert.equal(graph.head, 'main'); assert.equal(graph.more, true);
  assert.equal(graph.commits[0].subject, 'Dos');
  assert.deepEqual(graph.commits[0].refs, ['HEAD -> main', 'phantom/terminal-s1']);
});

test('grafo: sin repositorio se dice el motivo; sin proyecto o con un límite fuera de rango no se pide nada', async () => {
  const host = fakeHost({ 'repo.graph': () => ({ available: false, commits: [], reason: 'La carpeta del proyecto no es un repositorio Git.' }) });
  const graph = await new RepoBridge(host, () => project).graph(800);
  assert.deepEqual(graph, { available: false, reason: 'La carpeta del proyecto no es un repositorio Git.', head: null, more: false, commits: [] });
  await assert.rejects(new RepoBridge(host, () => project).graph(5000));
  await assert.rejects(new RepoBridge(host, () => null).graph(), /No hay proyecto abierto/);
  assert.equal(host.calls.length, 1);
});

test('commit: traduce el estado de cada archivo y conserva binarios sin cuenta', async () => {
  const host = fakeHost({ 'repo.commit': () => ({ oid: B, parents: [A], author: 'Ana', email: 'a@x', at: 't', committer: 'Ana', committedAt: 't', message: 'Asunto\n\nCuerpo\r\ncon dos líneas', files: [
    { status: 'A', path: 'nuevo.ts', added: 3, removed: 0 }, { status: 'M', path: 'a.ts', added: 1, removed: 1 }, { status: 'D', path: 'viejo.ts', added: 0, removed: 9 },
    { status: 'R', path: 'b.md', originalPath: 'a.md', added: 0, removed: 0 }, { status: 'A', path: 'logo.png', added: null, removed: null }, { status: 'T', path: 'enlace' },
  ] }) });
  const repo = new RepoBridge(host, () => project), detail = await repo.commit(B);
  assert.deepEqual(host.calls[0].payload, { workspaceId: 'tienda', oid: B });
  assert.equal(detail.message, 'Asunto\n\nCuerpo\ncon dos líneas');
  assert.deepEqual(detail.files.map(file => file.status), ['added', 'modified', 'deleted', 'renamed', 'added', 'modified']);
  assert.deepEqual(detail.files[3], { path: 'b.md', from: 'a.md', status: 'renamed', added: 0, removed: 0 });
  assert.deepEqual(detail.files[4], { path: 'logo.png', status: 'added', added: null, removed: null });
  for (const bad of ['HEAD', 'main; rm -rf', '--all', 'ABCDEF1', 'abc', 42]) await assert.rejects(repo.commit(bad), /commit inválido|expected string/i);
  assert.equal(host.calls.length, 1);
});

const DIFF = `diff --git a/src/total.ts b/src/total.ts
index 1111111..2222222 100644
--- a/src/total.ts
+++ b/src/total.ts
@@ -12,3 +12,4 @@ export function total(lineas) {
 export function total(lineas) {
-  return 1;
+  return 2;
+  // más
 }
\\ No newline at end of file
@@ -40 +41 @@
---x;
+++y;
`;

test('diff: convierte el texto de Git en trozos con sus números de línea', async () => {
  const { hunks, binary } = parseDiff(DIFF);
  assert.equal(binary, undefined);
  assert.equal(hunks.length, 2);
  assert.equal(hunks[0].scope, 'export function total(lineas) {');
  assert.deepEqual(hunks[0].lines, [
    { kind: 'context', old: 12, new: 12, text: 'export function total(lineas) {' },
    { kind: 'del', old: 13, text: '  return 1;' },
    { kind: 'add', new: 13, text: '  return 2;' },
    { kind: 'add', new: 14, text: '  // más' },
    { kind: 'context', old: 14, new: 15, text: '}' },
  ]);
  /* Dentro de un trozo, una línea borrada que empieza por «--» no es una cabecera. */
  assert.deepEqual(hunks[1].lines, [{ kind: 'del', old: 40, text: '--x;' }, { kind: 'add', new: 41, text: '++y;' }]);
  assert.deepEqual(parseDiff('diff --git a/l.png b/l.png\nnew file mode 100644\nBinary files /dev/null and b/l.png differ\n'), { hunks: [], binary: true });
  assert.deepEqual(parseDiff('diff --git a/a.md b/b.md\nsimilarity index 100%\nrename from a.md\nrename to b.md\n'), { hunks: [] });
});

test('diff: pide el archivo del commit, avisa si el host lo recortó y rechaza rutas que salen del proyecto', async () => {
  const host = fakeHost({ 'repo.diff': () => ({ text: DIFF, truncated: true }) });
  const repo = new RepoBridge(host, () => project), diff = await repo.diff(B, 'b.md', 'a.md');
  assert.deepEqual(host.calls[0].payload, { workspaceId: 'tienda', oid: B, path: 'b.md', originalPath: 'a.md' });
  assert.equal(diff.truncated, true); assert.equal(diff.hunks.length, 2);
  await repo.diff(B, 'a.ts');
  assert.deepEqual(host.calls[1].payload, { workspaceId: 'tienda', oid: B, path: 'a.ts' });
  for (const bad of ['../fuera', '/etc/passwd', '.git/config', 'a/../../b', '']) await assert.rejects(repo.diff(B, bad));
  await assert.rejects(repo.diff(B, 'a.ts', '../x'));
  assert.equal(host.calls.length, 2);
});

test('abrir en el editor: solo archivos que existen dentro del proyecto, ni por enlaces', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-repo-')), root = path.join(home, 'proyecto');
  t.after(() => rm(home, { recursive: true, force: true }));
  await mkdir(path.join(root, 'src'), { recursive: true });
  await writeFile(path.join(root, 'src', 'a.ts'), 'x'); await writeFile(path.join(home, 'secreto'), 'x');
  await symlink(path.join(home, 'secreto'), path.join(root, 'enlace'));
  assert.equal(await resolveProjectFile(root, 'src/a.ts'), path.join(root, 'src', 'a.ts'));
  await assert.rejects(resolveProjectFile(root, 'enlace'), /fuera del proyecto/);
  await assert.rejects(resolveProjectFile(root, 'src'), /No es un archivo/);
  await assert.rejects(resolveProjectFile(root, 'borrado.ts'), /ya no existe/);
  await assert.rejects(resolveProjectFile(root, '../secreto'));
});

test('modelo: carriles del grafo, ramas de sesión y filtro por rama', () => {
  /* D mezcla C (línea del proyecto) y B (sesión); encima, una sesión que sigue trabajando desde C. */
  const E = 'e'.repeat(40);
  const commits = [commit(E, [C], 'sesión 2', ['phantom/terminal-s2']), commit(D, [C, B], 'mezcla', ['HEAD -> main', 'origin/main']), commit(B, [A], 'sesión 1', ['phantom/terminal-s1']), commit(C, [A], 'tres'), commit(A, [], 'uno', ['tag: v1'])];
  const rows = layoutGraph(commits);
  assert.deepEqual(rows.map(row => row.lane), [1, 0, 2, 0, 0], 'la línea del proyecto no sale del carril 0');
  assert.deepEqual(rows.map(row => row.main), [false, true, false, true, true]);
  assert.deepEqual(rows[1].to, [0, 2], 'la mezcla sigue recta a su primer padre y abre un carril para el segundo');
  assert.deepEqual(rows[1].through, [1], 'la sesión que sigue trabajando pasa de largo');
  assert.deepEqual(rows[3].from, [0, 1], 'C recibe a la línea del proyecto y a la sesión que salió de él');
  assert.deepEqual(rows[4], { commit: commits[4], lane: 0, from: [0, 2], to: [], through: [], main: true, mainLane: 0 });
  assert.deepEqual(rows.map(row => row.mainLane), [null, 0, 0, 0, 0]);
  assert.equal(graphWidth(rows), 3);
  const sesion = layoutGraph([commits[0], commits[3], commits[4]], new Set([D, C, A]));
  assert.deepEqual(sesion.map(row => [row.lane, row.main]), [[1, false], [0, true], [0, true]], 'filtrada una sesión, la línea del proyecto sigue siendo la del proyecto');
  assert.deepEqual(layoutGraph([commits[0]], new Set([D])).map(row => [row.lane, row.main]), [[0, false]], 'sin nada del proyecto no se le guarda carril');

  assert.deepEqual(parseRef('phantom/terminal-s1', { s1: 'Pagos' }), { name: 'phantom/terminal-s1', kind: 'session', label: 'Pagos', current: false, sessionId: 's1' });
  assert.equal(parseRef('phantom/terminal-zz').label, 'Sesión cerrada');
  assert.deepEqual(parseRef('tag: v1'), { name: 'v1', kind: 'tag', label: 'v1', current: false });
  const graph = { available: true, head: 'main', commits, more: false };
  const branches = branchesOf(graph, { s1: 'Pagos', s2: 'Carrito' });
  assert.deepEqual(branches.map(branch => branch.label), ['main', 'Carrito', 'Pagos', 'origin/main']);
  assert.deepEqual(commitsOf(graph, branches[0]).map(item => item.subject), ['mezcla', 'sesión 1', 'tres', 'uno']);
  assert.deepEqual(commitsOf(graph, branches[1]).map(item => item.subject), ['sesión 2', 'tres', 'uno']);
});
