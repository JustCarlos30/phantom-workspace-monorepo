import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { context, SCOPE_PRELOAD } from '../src/workspace.mjs';

async function tmp(files) {
  const root = await mkdtemp(path.join(tmpdir(), 'scope-preload-'));
  for (const [name, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), content);
  }
  return root;
}
const scopeFiles = c => c.sources.filter(s => s.kind === 'scope_file');

test('constante de límites', () => {
  assert.deepEqual(SCOPE_PRELOAD, { fileBytes: 16000, totalBytes: 40000 });
});

test('incluye archivos pequeños en el orden del scope con hash y texto', async () => {
  const root = await tmp({ 'a.txt': 'aaa', 'b.txt': 'bbb' });
  try {
    const c = await context(root, { scope: ['b.txt', 'a.txt'] });
    assert.deepEqual(scopeFiles(c).map(s => s.path), ['b.txt', 'a.txt']);
    assert.equal(scopeFiles(c)[0].text, 'bbb');
    assert.match(scopeFiles(c)[0].hash, /^[0-9a-f]{64}$/);
    assert.equal(c.scopeSkipped, undefined);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('omite inexistentes sin listarlos', async () => {
  const root = await tmp({ 'a.txt': 'a' });
  try {
    const c = await context(root, { scope: ['nope.txt', 'a.txt'] });
    assert.deepEqual(scopeFiles(c).map(s => s.path), ['a.txt']);
    assert.equal(c.scopeSkipped, undefined);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('too_large', async () => {
  const root = await tmp({ 'big.txt': 'x'.repeat(16001) });
  try {
    const c = await context(root, { scope: ['big.txt'] });
    assert.equal(scopeFiles(c).length, 0);
    assert.deepEqual(c.scopeSkipped, [{ path: 'big.txt', bytes: 16001, reason: 'too_large' }]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('binary', async () => {
  const root = await tmp({ 'bin.dat': Buffer.from([1, 0, 2]) });
  try {
    const c = await context(root, { scope: ['bin.dat'] });
    assert.equal(scopeFiles(c).length, 0);
    assert.deepEqual(c.scopeSkipped, [{ path: 'bin.dat', bytes: 3, reason: 'binary' }]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('budget: deja de incluir al superar el total', async () => {
  const files = {};
  for (const n of ['a', 'b', 'c', 'd']) files[`${n}.txt`] = n.repeat(15000);
  const root = await tmp(files);
  try {
    const c = await context(root, { scope: ['a.txt', 'b.txt', 'c.txt', 'd.txt'] });
    assert.deepEqual(scopeFiles(c).map(s => s.path), ['a.txt', 'b.txt']);
    assert.deepEqual(c.scopeSkipped, [
      { path: 'c.txt', bytes: 15000, reason: 'budget' },
      { path: 'd.txt', bytes: 15000, reason: 'budget' }
    ]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('no duplica AGENTS.md ni package.json del scope', async () => {
  const root = await tmp({ 'AGENTS.md': 'reglas', 'package.json': '{}', 'src/AGENTS.md': 'src', 'src/x.mjs': 'x' });
  try {
    const c = await context(root, { scope: ['AGENTS.md', 'package.json', 'src/AGENTS.md', 'src/x.mjs'] });
    for (const p of ['AGENTS.md', 'package.json', 'src/AGENTS.md']) assert.equal(c.sources.filter(s => s.path === p).length, 1);
    assert.equal(c.sources.find(s => s.path === 'AGENTS.md').kind, 'explicit_instructions');
    assert.deepEqual(scopeFiles(c).map(s => s.path), ['src/x.mjs']);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('el límite de 48 KB no cambia por archivos de scope', async () => {
  const scope = [];
  const files = { 'AGENTS.md': 'a'.repeat(1000) };
  for (let i = 0; i < 6; i++) { files[`f${i}.txt`] = 'x'.repeat(15000); scope.push(`f${i}.txt`); }
  const root = await tmp(files);
  try {
    const c = await context(root, { scope });
    assert.equal(scopeFiles(c).length, 2);
    await writeFile(path.join(root, 'AGENTS.md'), 'a'.repeat(49000));
    await assert.rejects(() => context(root, { scope }), /48 KB/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
