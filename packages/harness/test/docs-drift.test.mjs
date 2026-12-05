import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { docSources, docsStatus } from '../src/docs-drift.mjs';

const commit = (root, message) => { execFileSync('git', ['add', '-A'], { cwd: root }); execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', message], { cwd: root }); };

test('docSources lee lista en línea o en bloque y rechaza rutas fuera del repo', () => {
  assert.deepEqual(docSources('---\ntitle: x\nsources: [src/a.mjs, "src/b"]\n---\n# x'), ['src/a.mjs', 'src/b']);
  assert.deepEqual(docSources('---\nsources:\n  - src/a.mjs\n  - src/dir/\nowner: c\n---\n'), ['src/a.mjs', 'src/dir/']);
  assert.equal(docSources('# sin frontmatter'), null);
  assert.throws(() => docSources('---\nsources: [../fuera]\n---\n'), /inválido/);
});

test('docsStatus: al día, viejo por commit, viejo sin commit, en edición y sources borrados', async t => {
  const f = await fixture(t), root = f.root;
  await mkdir(path.join(root, 'docs'), { recursive: true }); await mkdir(path.join(root, 'lib'), { recursive: true });
  await writeFile(path.join(root, 'lib/motor.mjs'), 'export const motor = 1;\n');
  await writeFile(path.join(root, 'docs/motor.md'), '---\nsources: [lib/motor.mjs, sum.mjs]\n---\n# Motor\n');
  await writeFile(path.join(root, 'docs/libre.md'), '# Sin sources: no se vigila\n');
  commit(root, 'base');
  let status = await docsStatus(root);
  assert.equal(status.total, 1); assert.equal(status.docs[0].status, 'current');
  await writeFile(path.join(root, 'lib/motor.mjs'), 'export const motor = 2;\n'); commit(root, 'motor v2');
  status = await docsStatus(root);
  assert.equal(status.docs[0].status, 'stale'); assert.equal(status.docs[0].commits[0].subject, 'motor v2'); assert.equal(status.stale, 1);
  await writeFile(path.join(root, 'docs/motor.md'), '---\nsources: [lib/motor.mjs, sum.mjs]\n---\n# Motor v2\n');
  assert.equal((await docsStatus(root)).docs[0].editing, true, 'editar el doc lo marca en actualización');
  commit(root, 'docs: motor v2');
  assert.equal((await docsStatus(root)).docs[0].status, 'current');
  await writeFile(path.join(root, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n');
  status = await docsStatus(root);
  assert.equal(status.docs[0].status, 'stale'); assert.deepEqual(status.docs[0].uncommitted, ['sum.mjs']);
  commit(root, 'sum arreglado'); await writeFile(path.join(root, 'docs/motor.md'), '---\nsources: [lib/motor.mjs, sum.mjs]\n---\n# Motor v3\n'); commit(root, 'docs al día');
  await rm(path.join(root, 'lib/motor.mjs')); commit(root, 'borrar motor');
  status = await docsStatus(root);
  assert.equal(status.docs[0].status, 'missing_sources'); assert.deepEqual(status.docs[0].missing, ['lib/motor.mjs']);
});
