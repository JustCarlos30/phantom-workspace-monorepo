import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeContext, renderOutcome } from '../src/communication.mjs';

test('el contexto compacto conserva íntegros contratos, código, comandos y fuentes', () => {
  const original = {
    goal: 'Corrige autenticación sin ocultar errores', scope: ['src/cliente.mjs'],
    checks: [{ argv: ['node', '--test', 'test/contrato.test.mjs'], protect: ['test/contrato.test.mjs'] }],
    rules: [{ body: 'No devolver [] ante errores.\n  Excepción: solo la declarada.', revision: 3, hash: 'a'.repeat(64) }],
    source: { text: 'export function x() {\n  return "a/b";\n}\n' },
  };
  const pretty = encodeContext(original, 'pretty'), compact = encodeContext(original, 'compact');
  assert.deepEqual(JSON.parse(compact), JSON.parse(pretty));
  assert.equal(JSON.parse(compact).source.text, original.source.text);
  assert.ok(Buffer.byteLength(compact) < Buffer.byteLength(pretty));
});

test('el cierre breve preserva incertidumbre y no presenta evidencia vieja como éxito actual', () => {
  const task = { id: 'task_example', status: 'completed', contract: { goal: 'Objetivo' } };
  const run = { id: 'run_example', result: { summary: 'Cambio aplicado.\nPendiente: confirmar el servicio externo.', artifacts: '/tmp/evidence' }, evidence: [{ checks: [{ passed: true }] }] };
  const brief = renderOutcome(task, run);
  assert.match(brief, /Pendiente: confirmar el servicio externo/);
  assert.match(brief, /Comprobaciones: 1\/1/); assert.doesNotMatch(brief, /task_example|run_example/);
  const blocked = renderOutcome({ ...task, status: 'blocked', reason: 'La norma cambió' }, run);
  assert.match(blocked, /^Bloqueado: La norma cambió/);
  assert.doesNotMatch(blocked, /Cambio aplicado|Comprobaciones: 1\/1/);
  assert.match(renderOutcome(task, run, { detail: true }), /task_example/);
});
