import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { analyzeTranscript, shouldGate, readTranscript } from '../src/consolidation.mjs';

const line = o => JSON.stringify(o);
const use = (id, name, input) => line({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
const result = (id, text, is_error = false) => line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error }] } });
const say = text => line({ type: 'assistant', message: { content: [{ type: 'text', text }] } });

test('analyzeTranscript: edición de código, prueba que pasa de fallar a pasar y sin escritura de memoria → compuerta', () => {
  const t = [use('1', 'Edit', { file_path: '/r/src/a.mjs' }), use('2', 'Bash', { command: 'node --test test/a.test.mjs' }), result('2', 'ℹ fail 1'),
    use('3', 'Edit', { file_path: '/r/src/a.mjs' }), use('4', 'Bash', { command: 'node --test test/a.test.mjs' }), result('4', 'ℹ pass 3\nℹ fail 0'), say('Listo.')].join('\n');
  const s = analyzeTranscript(t);
  assert.deepEqual(s.codeEdits, ['/r/src/a.mjs']); assert.equal(s.fixedFailingTest, true); assert.equal(s.memoryWrites, 0);
  assert.equal(shouldGate(s), true);
});

test('analyzeTranscript: no bloquea si escribió memoria, si justificó, si solo tocó docs o si es un subagente', () => {
  const edit = use('1', 'Write', { file_path: '/r/src/b.mjs' });
  assert.equal(shouldGate(analyzeTranscript([edit, use('2', 'mcp__phantom__memory_add', {})].join('\n'))), false);
  assert.equal(shouldGate(analyzeTranscript([edit, say('Hecho.\nmemoria: noop (refactor sin hallazgos)')].join('\n'))), false);
  assert.equal(shouldGate(analyzeTranscript(use('1', 'Edit', { file_path: '/r/docs/x.md' }))), false);
  assert.equal(shouldGate(analyzeTranscript(JSON.stringify({ isSidechain: true, type: 'assistant', message: { content: [{ type: 'tool_use', id: '1', name: 'Edit', input: { file_path: '/r/a.mjs' } }] } }))), false);
  assert.equal(shouldGate(analyzeTranscript(say('Solo conversamos.'))), false);
});

test('readTranscript solo lee .jsonl reales dentro de las raíces permitidas', async () => {
  const base = await mkdtemp(path.join(tmpdir(), 'pw-tr-')), root = path.join(base, 'projects'), outside = path.join(base, 'fuera.jsonl');
  await mkdir(path.join(root, 'p'), { recursive: true });
  await writeFile(path.join(root, 'p/s.jsonl'), say('hola')); await writeFile(outside, say('secreto'));
  await symlink(outside, path.join(root, 'p/enlace.jsonl'));
  assert.match(await readTranscript(path.join(root, 'p/s.jsonl'), { roots: [root] }), /hola/);
  assert.equal(await readTranscript(outside, { roots: [root] }), null);
  assert.equal(await readTranscript(path.join(root, 'p/enlace.jsonl'), { roots: [root] }), null, 'un enlace que sale de la raíz no se sigue');
  assert.equal(await readTranscript('relativo.jsonl', { roots: [root] }), null);
});

test('prueba que pasa de fallar a pasar dispara aunque la edición fuera por Bash', () => {
  const t = [use('1', 'Bash', { command: 'node --test' }), result('1', 'ℹ fail 1'), use('2', 'Bash', { command: "echo 'x' > sum.mjs && node --test" }), result('2', 'ℹ pass 1\nℹ fail 0')].join('\n');
  const s = analyzeTranscript(t);
  assert.equal(s.codeEdits.length, 0); assert.equal(s.shell, true); assert.equal(shouldGate(s), true);
});
