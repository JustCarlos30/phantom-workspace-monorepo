import test from 'node:test';
import assert from 'node:assert/strict';
import { promptFor } from '../src/runtime.mjs';
import { defaultVariant, economyPolicy, encodeContext, renderOutcome } from '../src/communication.mjs';

test('promptFor orienta sobre root efectivo, lectura dirigida y escritura exacta', () => {
  const prompt = promptFor({ lane: 'direct', scope: ['a.mjs'] }, {});
  assert.match(prompt, /root efectivo es el workspace del contrato/);
  assert.match(prompt, /no reutilices rutas absolutas del padre\/original/);
  assert.match(prompt, /Sin rebasing automático ni bypass/);
});

test('la política de economía pide el mínimo sin relajar las garantías existentes', () => {
  const policy = economyPolicy();
  assert.match(policy, /^ECONOMÍA:/);
  assert.doesNotMatch(policy, /[\r\n]/);
  assert.match(policy, /Antes de escribir código.*comprueba si hace falta.*repositorio.*librería estándar/);
  assert.match(policy, /cambio mínimo.*contrato y sus checks/);
  assert.match(policy, /sin abstracciones, opciones, comentarios ni refactors no pedidos/);
  assert.match(policy, /No relajes validaciones, manejo de errores ni seguridad existentes/);
});

test('solo direct recibe low por defecto y la variante definida siempre gana', () => {
  for (const lane of ['direct', 'inspect', 'coordinated', undefined]) {
    assert.equal(defaultVariant(lane), lane === 'direct' ? 'low' : undefined);
    assert.equal(defaultVariant(lane, undefined), lane === 'direct' ? 'low' : undefined);
    for (const variant of ['medium', 'high', '', null]) {
      assert.equal(defaultVariant(lane, variant), variant);
    }
  }
});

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
