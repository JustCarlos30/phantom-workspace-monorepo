import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/benchmark-live.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 100000 });

test('benchmark live: --json con una repetición', () => {
  const result = run('--repetitions', '1', '--json');
  assert.equal(result.status, 0, result.stderr);
  const out = JSON.parse(result.stdout);
  assert.equal(out.repetitions, 1);
  assert.equal(out.sameContent, true);
  for (const arm of ['live', 'direct']) {
    assert.equal(out.arms[arm].completed, 1);
    for (const key of ['medianMs', 'minMs', 'maxMs']) assert.ok(out.arms[arm][key] > 0, `${arm}.${key}`);
    assert.equal(out.arms[arm].samplesMs.length, 1);
  }
  assert.equal(out.arms.live.modelCalls, 0);
});

test('benchmark live: salida de texto y flags inválidos', () => {
  const text = run('--repetitions', '1');
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /live: mediana .* llamadas a modelo 0/);
  assert.match(text.stdout, /direct: mediana/);
  assert.notEqual(run('--repetitions', '0').status, 0);
});
