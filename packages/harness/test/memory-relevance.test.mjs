import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { Knowledge } from '../src/knowledge.mjs';

const fact = (key, body, evidence = ['sum.mjs']) => ({ key, kind: 'fact', title: key, body, scope: 'sum.mjs', evidence });
async function setup(t) {
  let k;
  t.after(() => k?.close());
  const f = await fixture(t), file = path.join(f.home, 'relevance.sqlite');
  k = new Knowledge(file, { lexicalObservations: true });
  const rule = await k.add(f.root, { key: 'preserve', kind: 'rule', title: 'Preservar trabajo', body: 'Conservar el trabajo previo.', scope: 'sum.mjs' });
  return { ...f, file, k, rule };
}

// El paquete de recall lleva la norma completa en contenido (cuerpo, ámbito, revisión) sin metadatos de evidencia.
const asPacked = r => ({ id: r.id, key: r.key, kind: r.kind, space: r.space, scope: r.scope, title: r.title, body: r.body, revision: r.revision,
  ...(r.expiresAt ? { expiresAt: r.expiresAt } : {}), evidence: r.evidence.map(e => e.path) });
test('query precisa excluye ruido con idéntica fuente y ámbito; sin hit conserva norma completa', async t => {
  const { root, k, rule } = await setup(t);
  const decision = await k.add(root, { key: 'agreement', kind: 'decision', title: 'Acuerdo explícito', body: 'Mantener la interfaz pública.', scope: 'sum.mjs' });
  const relevant = await k.add(root, fact('target', 'Atlas usa el recurso assets.'));
  for (let i = 0; i < 20; i++) await k.add(root, fact(`noise-${i}`, `Compresión de imágenes nivel ${i}.`));
  await writeFile(path.join(root, 'noise.txt'), 'Color de botones azul.\n');
  await k.add(root, fact('separate-source', 'Color de botones azul.', ['noise.txt']));
  const precise = await k.recall(root, { query: 'Atlas', scopes: ['sum.mjs'] });
  assert.deepEqual(precise.observations.map(r => r.id), [relevant.id]);
  assert.equal(precise.metrics.sourcesChecked, 1);
  const absent = await k.recall(root, { query: 'quasarAbsent', scopes: ['sum.mjs'] });
  assert.deepEqual(absent.observations, []);
  assert.equal(absent.metrics.sourcesChecked, 0);
  assert.deepEqual(absent.rules.map(({ validity, ...r }) => r), [rule, decision].map(asPacked));
});

test('vacío y puntuación exploran ámbito; una coincidencia no amplía ámbito', async t => {
  const { root, k } = await setup(t);
  const relevant = await k.add(root, fact('target', 'Atlas recurso assets.'));
  const noise = await k.add(root, fact('noise', 'Compresión de imágenes.'));
  const evidenceOnly = await k.add(root, { ...fact('evidence-only', 'Colores de botones.'), scope: '.' });
  await k.add(root, { ...fact('outside', 'Atlas fuera de ámbito.'), scope: 'personal.txt' });
  for (const query of ['', '... !!!']) {
    const packet = await k.recall(root, { query, scopes: ['sum.mjs'] });
    assert.deepEqual(packet.observations.map(r => r.id), [relevant.id, noise.id, evidenceOnly.id]);
  }
  assert.deepEqual((await k.recall(root, { query: 'Atlas', scopes: ['sum.mjs'] })).observations.map(r => r.id), [relevant.id]);
});

test('evidencia editada exige CAS explícito; reapertura conserva revisión, retiro e historia', async t => {
  let k;
  t.after(() => k?.close());
  const { root, home } = await fixture(t), file = path.join(home, 'lifecycle.sqlite');
  k = new Knowledge(file, { lexicalObservations: true });
  const one = await k.add(root, fact('target', 'Atlas revisión inicial.'));
  await writeFile(path.join(root, 'sum.mjs'), 'export const sum = (a, b) => a + b;\n');
  const stale = await k.recall(root, { query: 'Atlas', scopes: ['sum.mjs'] });
  assert.deepEqual(stale.observations, []);
  assert.ok(stale.omitted.some(r => r.id === one.id && r.status === 'stale'));
  await assert.rejects(k.edit(root, one.id, 0, fact('target', 'Atlas corregido.')), /memory_conflict/);
  const two = await k.edit(root, one.id, 1, fact('target', 'Atlas corregido.'), 'evidencia actualizada por operador');
  assert.equal(two.revision, 2);
  k.close();
  k = new Knowledge(file, { lexicalObservations: true });
  const reopened = new Knowledge(file, { lexicalObservations: true });
  try {
    assert.equal((await reopened.get(root, one.id)).revision, 2);
    assert.deepEqual((await reopened.recall(root, { query: 'Atlas', scopes: ['sum.mjs'] })).observations.map(r => r.id), [one.id]);
    await assert.rejects(reopened.edit(root, one.id, 1, fact('target', 'Atlas perdido.')), /memory_conflict/);
    await reopened.retire(root, one.id, 2, 'retiro explícito');
    assert.deepEqual((await k.recall(root, { query: 'Atlas', scopes: ['sum.mjs'] })).observations, []);
    const history = await reopened.history(root, one.id);
    assert.deepEqual(history.map(r => r.revision), [1, 2, 3]);
    assert.equal(history[0].record.body, one.body);
    assert.equal(history[1].record.body, two.body);
    assert.equal(history[2].record.state, 'retired');
    assert.equal(history[1].record.scope, 'sum.mjs');
  } finally { reopened.close(); }
});

test('default legacy conserva el recuerdo por ámbito ante sinónimo; opt-in lo omite sin perder normas', async t => {
  const { root, home } = await fixture(t), file = path.join(home, 'default-recall.sqlite');
  let k = new Knowledge(file);
  t.after(() => k.close());
  const rule = await k.add(root, { key: 'preserve', kind: 'rule', title: 'Preservar trabajo', body: 'Conservar el trabajo previo.', scope: 'sum.mjs' });
  const relevant = await k.add(root, fact('atlas', 'Atlas usa la cabecera X-Project.'));
  const options = { query: 'identidad remitente', scopes: ['sum.mjs'] };
  const legacy = await k.recall(root, options);
  assert.deepEqual(legacy.observations.map(r => r.id), [relevant.id]);
  assert.deepEqual(legacy.rules.map(({ validity, ...r }) => r), [rule].map(asPacked));
  k.close();
  k = new Knowledge(file, { lexicalObservations: true });
  const candidate = await k.recall(root, options);
  assert.deepEqual(candidate.observations, []);
  assert.deepEqual(candidate.rules, legacy.rules);
  assert.equal(candidate.metrics.sourcesChecked, 0);
  k.close();
  k = new Knowledge(file);
  assert.deepEqual(await k.recall(root, options), legacy);
});
