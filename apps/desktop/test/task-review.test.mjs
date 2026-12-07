import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadModule, document } from './load.mjs';
const { parseTaskPatch, taskReview } = await loadModule('../src/main/task-review.ts');
const patch = 'diff --git before/sum.mjs after/sum.mjs\n--- before/sum.mjs\n+++ after/sum.mjs\n@@ -1 +1 @@ suma\n-export const sum = (a,b) => a-b;\n+export const sum = (a,b) => a+b;\n';

test('revisión conserva las líneas y distingue cabeceras del texto del código', () => {
  const files = parseTaskPatch(patch);
  assert.equal(files[0].path, 'sum.mjs');
  assert.deepEqual(files[0].hunks[0].lines.map(line => [line.kind, line.old, line.new]), [['del', 1, undefined], ['add', undefined, 1]]);
  const headerLikeCode = patch.replace('-export const sum = (a,b) => a-b;', '--- código anterior').replace('+export const sum = (a,b) => a+b;', '+++ código nuevo');
  assert.equal(parseTaskPatch(headerLikeCode).length, 1);
  assert.deepEqual(parseTaskPatch(headerLikeCode)[0].hunks[0].lines.map(line => line.text), ['-- código anterior', '++ código nuevo']);
});

test('acepta rutas Git UTF-8 con escapes octales y rechaza traversal o binarios', () => {
  const unicode = patch.replace('--- before/sum.mjs', '--- "before/espa\\303\\261ol.mjs"').replace('+++ after/sum.mjs', '+++ "after/espa\\303\\261ol.mjs"');
  assert.equal(parseTaskPatch(unicode)[0].path, 'español.mjs');
  assert.throws(() => parseTaskPatch(patch.replace('+++ after/sum.mjs', '+++ after/../secret')), /Ruta inválida/);
  assert.throws(() => parseTaskPatch('GIT binary patch\n'), /binarios/);
});

test('solo lee el parche del run dentro de artifacts; limita tamaño y rechaza symlinks', async t => {
  const home = await mkdtemp(path.join(tmpdir(), 'phantom-review-'));
  const old = process.env.PHANTOM_HOME; process.env.PHANTOM_HOME = home;
  t.after(async () => { if (old === undefined) delete process.env.PHANTOM_HOME; else process.env.PHANTOM_HOME = old; await rm(home, { recursive: true, force: true }); });
  const directory = path.join(home, 'artifacts', 'run_a123', 'revision-0'); await mkdir(directory, { recursive: true });
  const file = path.join(directory, 'task.patch'); await writeFile(file, patch);
  const doc = document('a', { run: { id: 'run_a123', evidence: [{ checks: [], patch: file }] } });
  const project = { id: 'p', name: 'p', branch: 'main', path: home };
  assert.equal((await taskReview(doc, project)).files[0].path, 'sum.mjs');
  const outside = path.join(home, 'other.patch'); await writeFile(outside, patch);
  await assert.rejects(taskReview({ ...doc, run: { ...doc.run, evidence: [{ checks: [], patch: outside }] } }, project), /fuera/);
  const link = path.join(directory, 'link.patch'); await symlink(outside, link);
  await assert.rejects(taskReview({ ...doc, run: { ...doc.run, evidence: [{ checks: [], patch: link }] } }, project));
  await writeFile(file, 'a'.repeat(512 * 1024 + 1));
  await assert.rejects(taskReview(doc, project), /512 KiB/);
});
