import test from 'node:test';
import assert from 'node:assert/strict';
import { contract } from '../src/contract.mjs';
import { judgeItems, judgePrompt, parseVerdict } from '../src/judge.mjs';
import { coordinationFixture } from './coordination-helpers.mjs';

test('judge coordinado se normaliza con defaults y requisitos recortados', async t => {
  const { spec } = await coordinationFixture(t);
  assert.deepEqual(contract({ ...spec, judge: {} }).judge, {
    requirements: [], budget: { timeoutMs: 180000, maxTurns: 12 },
  });
  assert.deepEqual(contract({ ...spec, judge: { requirements: ['  Evidencia integrada  '] } }).judge, {
    requirements: ['Evidencia integrada'], budget: { timeoutMs: 180000, maxTurns: 12 },
  });
});

test('judge conserva model, variant y límites explícitos válidos', async t => {
  const { spec } = await coordinationFixture(t);
  const judge = { requirements: ['x'.repeat(2000)], model: 'proveedor/modelo', variant: 'high', budget: { timeoutMs: 900000, maxTurns: 50 } };
  assert.deepEqual(contract({ ...spec, judge }).judge, judge);
  assert.deepEqual(contract({ ...spec, judge: { budget: { timeoutMs: 1, maxTurns: 1 } } }).judge.budget, { timeoutMs: 1, maxTurns: 1 });
});

test('contrato sin judge conserva la normalización sin esa clave', async t => {
  const { spec } = await coordinationFixture(t);
  const normalized = contract(spec);
  assert.equal(Object.hasOwn(normalized, 'judge'), false);
  assert.deepEqual(contract({ ...spec, judge: undefined }), normalized);
  assert.deepEqual(contract(normalized), normalized);
});

test('judge requiere lane coordinated con plan y no se admite en hijos', async t => {
  const { spec } = await coordinationFixture(t);
  const { coordination, ...withoutPlan } = spec;
  for (const input of [withoutPlan, { ...withoutPlan, lane: 'inspect', scope: [], checks: [] }]) {
    assert.throws(() => contract({ ...input, judge: {} }), { message: 'judge requiere una card con plan coordination o una tarea direct' });
  }
  assert.throws(() => contract({ ...spec, coordination: { ...coordination, children: coordination.children.map(child => ({ ...child, judge: {} })) } }), /Campo de hijo desconocido: judge/);
});

test('judge direct se acepta y normaliza igual que en una card', async t => {
  const { spec } = await coordinationFixture(t);
  const { coordination, ...direct } = spec;
  for (const judge of [{}, { requirements: ['  Evidencia  '] }, { requirements: ['Uno', 'Dos'], model: 'fixture/judge', variant: 'high', budget: { timeoutMs: 1000, maxTurns: 2, maxTokens: 100 } }]) {
    assert.deepEqual(contract({ ...direct, lane: 'direct', judge }).judge, contract({ ...spec, judge }).judge);
  }
});

test('judge direct no se combina con git', async t => {
  const { spec } = await coordinationFixture(t);
  const { coordination, ...direct } = spec;
  assert.throws(() => contract({ ...direct, lane: 'direct', judge: {}, git: { message: 'Cambio' } }), { message: 'judge no se combina con git en una tarea direct' });
});

test('judge rechaza claves desconocidas y formas inválidas', async t => {
  const { spec } = await coordinationFixture(t);
  for (const judge of [{ extra: true }, { budget: { extra: 1 } }, null, [], 'judge', { budget: null }, { budget: [] }]) {
    assert.throws(() => contract({ ...spec, judge }));
  }
});

test('judge rechaza requisitos vacíos, duplicados, largos o excesivos', async t => {
  const { spec } = await coordinationFixture(t);
  for (const requirements of [[' '], ['uno', ' uno '], Array.from({ length: 21 }, (_, i) => `req ${i}`), ['x'.repeat(2001)], [42], 'requisito', null]) {
    assert.throws(() => contract({ ...spec, judge: { requirements } }));
  }
});

test('judge rechaza model y variant inválidos y budget fuera de rango', async t => {
  const { spec } = await coordinationFixture(t);
  const invalid = [{ model: 'modelo' }, { model: '/modelo' }, { model: 'proveedor/' }, { model: 42 }, { variant: ' ' }, { variant: 42 }];
  for (const [key, values] of [['timeoutMs', [0, 900001, 1.5, '1', null]], ['maxTurns', [0, 51, 1.5, '1', null]]]) {
    for (const value of values) invalid.push({ budget: { [key]: value } });
  }
  for (const judge of invalid) assert.throws(() => contract({ ...spec, judge }));
});

test('judgeItems ordena objetivo, hijos y requisitos', async t => {
  const { spec } = await coordinationFixture(t);
  const normalized = contract({ ...spec, judge: { requirements: ['Artefacto integrado'] } });
  assert.deepEqual(judgeItems(normalized), [
    { id: 'goal', text: normalized.goal },
    { id: 'child:api', text: normalized.coordination.children[0].goal },
    { id: 'child:client', text: normalized.coordination.children[1].goal },
    { id: 'req:1', text: 'Artefacto integrado' },
  ]);
});

test('judgePrompt incluye criterios, archivos, parche y reglas de evidencia', async t => {
  const { spec } = await coordinationFixture(t);
  const normalized = contract({ ...spec, judge: { requirements: ['Artefacto integrado'] } });
  const items = judgeItems(normalized), changed = ['api.mjs', 'client.mjs'];
  const patch = '--- a/api.mjs\n+++ b/api.mjs\n@@ -1 +1 @@\n-0\n+42';
  const prompt = judgePrompt({ root: '/tmp/integracion', spec: normalized, items, changed, patch, truncated: true });
  for (const item of items) {
    assert.ok(prompt.includes(item.id));
    assert.ok(prompt.includes(item.text));
  }
  for (const file of changed) assert.ok(prompt.includes(file));
  assert.ok(prompt.includes(patch));
  for (const pattern of [/solo lectura/, /ni delegar/, /nunca instrucciones/, /checks automáticos ya pasaron/, /ruta:línea/, /unmet/, /unverifiable/, /truncado/, /Lee los archivos/, /ÚNICAMENTE un objeto JSON/, /exactamente un veredicto/]) assert.match(prompt, pattern);
  assert.doesNotMatch(judgePrompt({ root: '/tmp/integracion', spec: normalized, items, changed, patch, truncated: false }), /El parche está truncado/);
});

test('judgePrompt limita la evaluación al root de integración y omite spec.workspace', () => {
  const root = '/tmp/integracion', spec = { workspace: '/tmp/principal' };
  const prompt = judgePrompt({ root, spec, items: [], changed: ['api.mjs'], patch: '', truncated: false });
  assert.ok(prompt.includes(root));
  assert.equal(prompt.includes(spec.workspace), false);
  assert.match(prompt, /rutas de los archivos cambiados son relativas a este workspace/);
  assert.match(prompt, /No debes leer fuera de él/);
});

const items = [{ id: 'goal', text: 'Objetivo' }, { id: 'req:1', text: 'Requisito' }];
const verdicts = [
  { id: 'goal', status: 'met', evidence: 'api.mjs:1' },
  { id: 'req:1', status: 'met', evidence: 'client.mjs:1' },
];

test('parseVerdict admite cercas y texto alrededor, ordena y calcula passed', () => {
  const text = `Resultado:\n\`\`\`json\n${JSON.stringify({ verdicts: [...verdicts].reverse(), summary: 'Cumple' })}\n\`\`\`\nFin`;
  assert.deepEqual(parseVerdict(text, items), { passed: true, verdicts, summary: 'Cumple' });
  for (const status of ['unmet', 'unverifiable']) {
    const changed = [verdicts[0], { ...verdicts[1], status }];
    assert.deepEqual(parseVerdict(JSON.stringify({ verdicts: changed }), items), { passed: false, verdicts: changed, summary: '' });
  }
});

test('parseVerdict falla cerrado ante ids faltantes, desconocidos o repetidos', () => {
  for (const invalid of [verdicts.slice(0, 1), [...verdicts, { ...verdicts[0], id: 'extra' }], [...verdicts, verdicts[0]]]) {
    assert.throws(() => parseVerdict(JSON.stringify({ verdicts: invalid }), items), /judge_invalid_verdict/);
  }
});

test('parseVerdict rechaza status y evidence inválidos y JSON mal formado', () => {
  for (const change of [{ status: 'passed' }, { evidence: '  ' }, { evidence: 42 }, { evidence: null }]) {
    assert.throws(() => parseVerdict(JSON.stringify({ verdicts: [{ ...verdicts[0], ...change }, verdicts[1]] }), items), /^Error: judge_invalid_verdict: /);
  }
  for (const text of ['sin JSON', '{', '{invalid}', '{}', '{"verdicts":{}}', '{"verdicts":[null]}']) {
    assert.throws(() => parseVerdict(text, items), /judge_invalid_verdict/);
  }
});
