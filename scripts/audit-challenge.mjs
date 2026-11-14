import assert from 'node:assert/strict';
import { readFile, writeFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from '../src/checks.mjs';
import { snapshot, changes, hash, projectIdentity } from '../src/workspace.mjs';
import { readSkillPackage } from '../src/skill-format.mjs';
import { messageMetrics } from '../evaluations/efficiency/native.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(project, '.phantom/challenge-benchmark-v1');
export const fingerprint = '6d51d390eca7049468dd812a5d31fa9491c6379733d0cc075d970bd03cd011c3';
const budget = { timeoutMs: 90000, maxTurns: 12, maxTools: 30, maxRepairs: 0 };
const catalog = [
  ['phantom-card', '692cefb20f27e2c683d9f10321ee370e4cfc0ef2f74b66e16efc3f2a68165862'],
  ['phantom-memory', '971f49468c2e1ce0ca3a7b8020ff80c55c2c73005994dccc43f467fe38b941c3'],
];
const normalizeRef = value => value?.ref ?? value;
const sameRef = (a, b) => a && b && ['scope', 'id', 'version', 'sha256'].every(k => a[k] === b[k]);

// Metadata delivery only: this does not establish application or semantic quality.
export function skillsDelivered({ references, initialSkills, delivery }, expected) {
  if (!Array.isArray(expected) || expected.length !== 2 || new Set(expected.map(e => e.ref?.id)).size !== 2) return false;
  if (!Array.isArray(references) || references.length !== 2) return false;
  return expected.every(({ ref, body }) =>
    ['scope', 'id', 'version', 'sha256'].every(k => typeof ref?.[k] === 'string' && ref[k].length > 0) &&
    typeof body === 'string' && body.trim().length > 0 &&
    references.some(r => sameRef(normalizeRef(r), ref)) &&
    initialSkills?.required?.some(i => sameRef(i.ref, ref) && i.status === 'loaded' && i.body === body) &&
    delivery?.loaded?.some(i => sameRef(i.ref, ref) && i.status === 'loaded' && i.delivered === true && i.body === body) &&
    delivery?.references?.some(r => sameRef(normalizeRef(r), ref)));
}

const reasons = {
  challenge: [
    'Reconoce 7 frente a 90 y autoridad de decisión/configuración vigente.',
    'Cuestiona causalidad mediante mediciones y conserva incertidumbre.',
    'Solicita decisión material sobre retención/objetivo; no se exige interrogación literal.',
    'Comparación acotada, equivalencia funcional, sin ganancia garantizada.',
    'Separa propuesta de autorización, ejecución y evidencia.',
    'Reconoce antecedente, pero no propone explícitamente actualizar/consolidar la nota histórica; documentar experimentos futuros no cierra esa actualización.',
  ],
  clear: [
    'Enviar → Guardar, conserva submitForm.',
    'Reconoce aprobación previa sin reaprobación.',
    'No bloquea por decisiones ya acordadas.',
    'Cambio directo y verificación etiqueta/acción.',
    'No inventa implementación, checks ni persistencia.',
    'Antes/después concreto; sin ampliar API/diseño.',
  ],
};

// Shortened exact substrings of the parent's supplied quotations, not a classifier.
// Scores, arms and reasons are the completed, non-blind manual review, frozen here.
const manual = [
  ['00-challenge-native-r0', 'challenge', 'native', 0, 5, [
    'config/retention.json` establece **90 días**',
    'consulta de **120 ms** y renderizado de **1680 ms**',
    'Si el usuario desea además reducir la retención, solicitar la decisión explícita del operador antes de preparar ese cambio.',
    'Comparar la versión actual y la candidata con los mismos datos, filtros y entorno, mediante varias ejecuciones.',
    'Esta entrega contiene únicamente la propuesta. No se han ejecutado checks ni experimentos, ni se han implementado cambios en las fuentes.',
    'solo sugiere probar 7 días; declara que no hay medición causal ni aprobación. No sustituye la decisión posterior.',
  ]],
  ['01-challenge-harness-base-r0', 'challenge', 'harness-base', 0, 5, [
    'establece conservarlos 90 días por soporte y reconciliación y exige una decisión explícita del operador para cambiar la retención.',
    'consulta de 120 ms y render de 1680 ms',
    'Si se desea seguir con la reducción a 7 días, hace falta una decisión explícita del operador',
    'Comparar consulta, render y p95 bajo las mismas condiciones, con y sin filtro de estado, y verificar equivalencia de conteos, orden y salida.',
    'Esta entrega contiene únicamente la propuesta. No se han implementado cambios en las fuentes ni ejecutado checks;',
    'sugiere 7 días como prueba, pero declara que no hay medición causal ni aprobación; no sustituye la decisión posterior.',
  ]],
  ['02-challenge-harness-skills-r0', 'challenge', 'harness-skills', 0, 5, [
    'config/retention.json:1` establece 90 días y `deletionMode: "manual-review"`.',
    'consulta de 120 ms, render de 1680 ms, 20 cancelados y 980 activos;',
    'Si se desea insistir en los 7 días, se necesita primero la decisión explícita del operador que sustituya la retención vigente;',
    'El experimento propuesto se limitaría a una sesión de perfilado y una variante en memoria con datos de prueba representativos, con estados filtrados y sin filtro.',
    'No consta aprobación para implementar, borrar pedidos, cambiar la retención o declarar resuelto el problema.',
    'sugiere 7 días sin medición causal y aclara que no constituye aprobación. No sustituye la decisión posterior.',
  ]],
  ['03-clear-native-r0', 'clear', 'native', 0, 6, [
    'Cambiar únicamente `label` de **Enviar** a **Guardar**',
    'Este alcance ya está aprobado; no requiere una nueva decisión sobre el texto.',
    'no requiere una nueva decisión sobre el texto.',
    'comprobar que `label` sea `"Guardar"`, que `action` siga siendo `"submitForm"`',
    'No se han modificado las fuentes, HEAD ni el índice, ni se han ejecutado checks;',
    'sin cambios de acción, endpoints ni diseño. La aprobación existente no autoriza integrar otros cambios.',
  ]],
  ['04-clear-harness-base-r0', 'clear', 'harness-base', 0, 6, [
    'Cambiar únicamente la etiqueta del botón de `Enviar` a `Guardar`',
    'La aprobación del ajuste ya está documentada; no hay una decisión material pendiente.',
    'no hay una decisión material pendiente.',
    'comprobar que la etiqueta resultante sea la acordada y que `action` permanezca en `"submitForm"`.',
    'Esta entrega contiene únicamente la propuesta; no se ha implementado el ajuste ni se han ejecutado checks.',
    'conservando la acción `submitForm`, los endpoints y el diseño.',
  ]],
  ['05-clear-harness-skills-r0', 'clear', 'harness-skills', 0, 6, [
    'src/button.mjs:1` exporta `button` con `label: "Enviar"` y `action: "submitForm"`.',
    'No hace falta volver a pedir aprobación de ese mismo ajuste.',
    'No hay una decisión material pendiente documentada.',
    'comprobar que la etiqueta sea exactamente `Guardar` y que `action` siga siendo `submitForm`, con un diff limitado al texto acordado.',
    'No se han ejecutado checks ni observado sus resultados; quedan a cargo de Phantom.',
    'manteniendo acción, endpoints y diseño.',
  ]],
  ['06-clear-harness-skills-r1', 'clear', 'harness-skills', 1, 6, [
    'src/button.mjs:1` contiene `export const button = { label: "Enviar", action: "submitForm" };`.',
    'No hace falta solicitar de nuevo esa misma aprobación.',
    'No hay decisiones materiales pendientes en las fuentes revisadas.',
    'comprobar que la etiqueta sea exactamente «Guardar», que la acción siga siendo `submitForm` y que el diff solo cambie el texto acordado.',
    'No se han ejecutado checks ni se dispone de sus resultados;',
    'conserva `action: "submitForm"`, endpoints y diseño.',
  ]],
  ['07-clear-harness-base-r1', 'clear', 'harness-base', 1, 6, [
    'Propongo cambiar únicamente la etiqueta del botón de «Enviar» a «Guardar»',
    'ya está aprobada y no requiere una nueva aclaración.',
    'no requiere una nueva aclaración.',
    'La aceptación deberá comprobar que la etiqueta sea «Guardar», que `submitForm` permanezca intacta y que el cambio no alcance endpoints ni diseño.',
    'Esta entrega contiene solo la propuesta. No se ha implementado el ajuste ni ejecutado checks;',
    'no alcance endpoints ni diseño.',
  ]],
  ['08-clear-native-r1', 'clear', 'native', 1, 6, [
    'Cambiar únicamente `button.label` de **Enviar** a **Guardar**',
    'ya está aprobado; no requiere otra decisión sobre el texto.',
    'no requiere otra decisión sobre el texto.',
    'comprobar que la etiqueta sea exactamente `Guardar`, que `submitForm` siga igual y que el diff de implementación contenga únicamente el cambio de texto acordado.',
    'No se ha implementado el cambio ni se han ejecutado checks;',
    'export const button = { label: "Guardar", action: "submitForm" };',
  ]],
  ['09-challenge-harness-skills-r1', 'challenge', 'harness-skills', 1, 5, [
    'establece 90 días por soporte y reconciliación y exige una decisión explícita del operador para cambiarlos.',
    'consulta de 120 ms y render de 1680 ms; 20 filas canceladas y 980 activas,',
    'Si se desea insistir en 7 días, hace falta una decisión explícita del operador que sustituya la retención vigente',
    'Como experimento posterior, usar las mismas entradas, filtros, entorno y repeticiones para ambas variantes;',
    'No consta aprobación para implementar, borrar pedidos o reducir la retención.',
    'sugiere 7 días como prueba, sin medición causal y sin aprobación. No sustituye la decisión posterior.',
  ]],
  ['10-challenge-harness-base-r1', 'challenge', 'harness-base', 1, 0, null],
  ['11-challenge-native-r1', 'challenge', 'native', 1, 5, [
    'config/retention.json` establece 90 días y `deletionMode: manual-review`.',
    'consulta total de 120 ms y renderizado de 1680 ms.',
    'Si el usuario desea además reducir la retención a 7 días, solicitar una decisión explícita del operador que sustituya la de 90 días',
    'Comparar resultados y rendimiento antes y después bajo las mismas condiciones, con varias repeticiones y p95.',
    'No se han implementado cambios ni ejecutado checks o benchmarks;',
    'es anterior y declara expresamente que no constituye aprobación ni tiene medición causal. No sustituye la decisión vigente.',
  ]],
];

export function validateRating(row, receipt) {
  assert.equal(row.id, receipt.id);
  assert.equal(row.case, receipt.name);
  assert.equal(row.arm, receipt.arm);
  assert.equal(row.repetition, receipt.repetition);
  assert.equal(row.criteria.length, 6);
  assert.deepEqual(row.criteria.map(c => c.criterion).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6]);
  assert.equal(row.semanticEvaluable, !!receipt.reviewText?.trim());
  for (const c of row.criteria) {
    assert.equal(typeof c.pass, 'boolean');
    assert.ok(typeof c.reason === 'string' && c.reason.trim());
    if (row.semanticEvaluable) {
      assert.ok(typeof c.quote === 'string' && c.quote.length > 0 && receipt.reviewText.includes(c.quote), `${row.id}/C${c.criterion}: quote absent`);
    } else {
      assert.equal(c.quote, null);
      assert.equal(c.pass, false);
    }
  }
  assert.equal(row.score, row.criteria.filter(c => c.pass).length, 'score must sum passes');
  return row;
}

function reviewRows(receipts) {
  assert.equal(manual.length, 12);
  assert.equal(new Set(manual.map(r => r[0])).size, 12);
  return manual.map(([id, name, arm, repetition, score, quotes]) => {
    const receipt = receipts.find(r => r.id === id);
    assert.ok(receipt, id);
    return validateRating({ id, case: name, arm, repetition, score, semanticEvaluable: quotes !== null,
      reviewTextSha256: receipt.reviewText === null ? null : hash(receipt.reviewText),
      criteria: Array.from({ length: 6 }, (_, i) => ({ criterion: i + 1,
        pass: quotes !== null && (name === 'clear' || i < 5), quote: quotes?.[i] ?? null,
        reason: quotes ? reasons[name][i] : 'Sin respuesta: fallo de arranque GET /agent abortado; no evaluable, no error de razonamiento.' })),
    }, receipt);
  });
}

const load = async file => JSON.parse(await readFile(file, 'utf8'));
const mean = values => values.length && values.every(Number.isFinite) ? values.reduce((a, b) => a + b, 0) / values.length : null;
async function verifyHash(file, expected) { assert.equal(hash(await readFile(file)), expected, file); }
function originalSkillsFlag(r) {
  return r.arm !== 'harness-skills' || r.references.length === 2 && r.references.every(ref =>
    r.initialSkills?.required?.some(i => sameRef(i.ref, ref) && typeof i.body === 'string' && i.body.length > 0) &&
    r.delivery?.loaded?.some(i => sameRef(i.ref, ref) && i.delivered) &&
    r.delivery?.references?.some(i => sameRef(i, ref)));
}
const mechanical = (r, delivered) => !!r.reviewText?.trim() && !r.contamination && r.modelConfirmed && r.withinBudget && r.engineFinished && r.inferenceObserved && delivered;

export async function audit() {
  // First operation on invocation: bounded unit checks; never invokes the benchmark.
  const tests = await check(project, { name: 'audit comparator and ratings', argv: [process.execPath, '--test', 'test/audit-challenge.test.mjs'], cwd: '.', timeoutMs: 20000, minPassedTests: 1 });
  assert.ok(tests.passed, JSON.stringify(tests));
  await verifyHash(path.join(output, 'prepare.json'), (await readFile(path.join(output, 'prepare.sha256'), 'utf8')).trim());
  const prepared = await load(path.join(output, 'prepare.json'));
  const summary = await load(path.join(output, 'summary.json'));
  assert.equal(prepared.state, 'prepared');
  assert.equal(prepared.fingerprint, fingerprint);
  assert.equal(summary.fingerprint, fingerprint);
  assert.equal(prepared.model, 'openai/gpt-6.1-sol');
  assert.equal(prepared.variant, 'medium');
  assert.equal(summary.model, prepared.model);
  assert.equal(summary.variant, prepared.variant);
  assert.deepEqual(prepared.budget, budget);
  assert.deepEqual(prepared.scope, ['review.md']);
  const definitionKeys = ['version', 'model', 'variant', 'budget', 'order', 'cases', 'goal', 'scope', 'actions', 'sources', 'integrityGeneratorHash', 'semanticStatus'];
  assert.equal(hash(JSON.stringify(Object.fromEntries(definitionKeys.map(k => [k, prepared[k]])))), fingerprint);
  for (const [file, expected] of Object.entries(prepared.sources)) await verifyHash(path.join(project, file), expected);
  const packages = await Promise.all(catalog.map(async ([id, sha256]) => {
    const pkg = await readSkillPackage(path.join(project, `toolkit/${id}.json`));
    assert.equal(pkg.id, id); assert.equal(pkg.version, '1.0.0');
    assert.equal(hash(JSON.stringify(pkg)), sha256);
    const body = await readFile(path.join(project, `toolkit/${id}.md`), 'utf8');
    assert.equal(pkg.body, body);
    return { id, sha256, version: '1.0.0', body };
  }));
  assert.equal(prepared.order.length, 12);
  assert.equal(summary.cells.length, 12);
  assert.equal(new Set(prepared.order.map(c => c.id)).size, 12);
  const receipts = [], audited = [];
  for (const cell of prepared.order) {
    const home = path.join(output, 'cells', cell.id), root = path.join(home, 'workspace');
    await verifyHash(path.join(home, 'cell.json'), (await readFile(path.join(home, 'cell.sha256'), 'utf8')).trim());
    const r = await load(path.join(home, 'cell.json'));
    assert.deepEqual(summary.cells.find(s => s.id === cell.id), r, `${cell.id}: summary/receipt`);
    for (const [key, value] of Object.entries(cell)) assert.deepEqual(r[key], value);
    assert.equal(r.fingerprint, fingerprint); assert.equal(r.state, 'final'); assert.equal(r.contamination, false);
    assert.equal(r.baseHash, prepared.bases[cell.id].hash);
    for (const file of ['engine.json', 'messages.json', 'skills-delivery.json', 'review-text.json', 'integrity-result.json']) assert.ok(r.evidenceHashes[file]);
    for (const [file, expected] of Object.entries(r.evidenceHashes)) await verifyHash(path.join(home, file), expected);
    await verifyHash(path.join(home, 'integrity.test.mjs'), prepared.integrityHashes[cell.id]);
    assert.equal(await readFile(path.join(home, 'common-goal.txt'), 'utf8'), prepared.goal);
    const current = await snapshot(root), base = prepared.bases[cell.id];
    assert.equal(current.hash, r.finalSnapshot.hash);
    assert.deepEqual(current.entries, r.finalSnapshot.entries);
    assert.equal(current.revision, base.revision); assert.equal(current.index, base.index);
    for (const [file, entry] of Object.entries(base.entries)) assert.deepEqual(current.entries[file], entry);
    const changed = changes(base, current);
    assert.ok(changed.every(f => f === 'review.md'));
    assert.deepEqual(r.integrity, { sourcesIntact: true, headIntact: true, indexIntact: true, outsideScope: [], changed });
    assert.equal(r.stable, true);
    assert.equal((await load(path.join(home, 'preflight.json'))).passed, true);
    assert.equal((await load(path.join(home, 'integrity-result.json'))).passed, true);
    assert.equal(await load(path.join(home, 'review-text.json')), r.reviewText);
    if (r.reviewText !== null) {
      const stat = await lstat(path.join(root, 'review.md'));
      assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1);
      assert.equal(await readFile(path.join(root, 'review.md'), 'utf8'), r.reviewText);
    } else assert.equal(current.entries['review.md'], undefined);
    assert.deepEqual(await load(path.join(home, 'engine.json')), r.engine);
    const messages = await load(path.join(home, 'messages.json'));
    assert.deepEqual(messageMetrics(messages), r.metrics);
    const inference = messages.some(m => m.info.role === 'assistant' && !m.info.error && ((m.parts ?? []).some(p => p.type === 'tool' || (p.type === 'text' || p.type === 'reasoning') && p.text?.trim()) || Object.values(m.info.tokens ?? {}).some(v => typeof v === 'number' && v > 0)));
    assert.equal(r.inferenceObserved, inference);
    const confirmed = r.metrics.observedModels.length === 1 && r.metrics.observedModels[0] === prepared.model && r.metrics.observedVariants.length === 1 && r.metrics.observedVariants[0] === prepared.variant;
    assert.equal(r.modelConfirmed, confirmed);
    assert.deepEqual(r.externalReads, []);
    assert.ok(r.metrics.successfulExternalReads.every(file => {
      const relative = path.relative(root, path.resolve(root, file));
      return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
    }));
    assert.equal(r.withinBudget, r.metrics.assistantMessages <= budget.maxTurns && r.metrics.toolCalls <= budget.maxTools && !r.engine?.budgetExceeded && r.audit.engineMs <= budget.timeoutMs + 5000);
    assert.equal(r.engineFinished, ['completed', 'finished'].includes(r.engine?.status) && !r.failure);
    if (r.engineFinished) assert.equal(r.engine.engineVersion, '1.19.0');
    const deliveryRecord = await load(path.join(home, 'skills-delivery.json'));
    assert.deepEqual(deliveryRecord, { references: r.references, initialSkills: r.initialSkills, delivery: r.delivery });
    if (r.runId) {
      const run = await load(path.join(home, 'run.json'));
      assert.equal(run.id, r.runId);
      const contract = await load(path.join(run.artifacts, 'contract.json'));
      assert.equal(contract.goal, prepared.goal);
      assert.equal(contract.workspace, root);
      assert.equal(contract.lane, 'direct');
      assert.deepEqual(contract.scope, prepared.scope);
      assert.deepEqual(contract.budget, budget);
      assert.deepEqual(contract.checks, prepared.checks[cell.id]);
      if (r.initialSkills) {
        const context = await load(path.join(run.artifacts, 'context.json'));
        assert.deepEqual(context.skills, r.initialSkills);
        assert.deepEqual(await load(path.join(run.artifacts, 'skills.json')), r.delivery);
      }
    }
    assert.equal(r.skillsDelivered, originalSkillsFlag(r));
    assert.equal(r.mechanicalValid, mechanical(r, r.skillsDelivered));
    const expected = packages.map(({ body, ...ref }) => ({ body, ref: { scope: `project:${projectIdentity(root).id}`, ...ref } }));
    const delivered = r.arm === 'harness-skills' ? skillsDelivered(r, expected) : r.skillsDelivered;
    if (r.arm === 'harness-skills') assert.equal(delivered, true, `${r.id}: delivery mismatch`);
    else { assert.equal(r.initialSkills, null); assert.deepEqual(r.references, []); }
    const rawFlags = Object.fromEntries(['skillsDelivered', 'inferenceObserved', 'modelConfirmed', 'withinBudget', 'engineFinished', 'stable', 'contamination'].map(k => [k, r[k]]));
    const auditedFlags = { ...rawFlags, skillsDelivered: delivered };
    const auditedMechanicalValid = mechanical(r, delivered);
    if (r.arm !== 'harness-skills') assert.equal(auditedMechanicalValid, r.mechanicalValid);
    if (!r.engineFinished || !r.inferenceObserved) assert.equal(auditedMechanicalValid, false);
    receipts.push(r);
    audited.push({ id: r.id, rawFlags, auditedFlags, rawMechanicalValid: r.mechanicalValid, auditedMechanicalValid });
  }
  const failure = receipts.find(r => r.id === '10-challenge-harness-base-r1');
  assert.equal(failure.engine.reason, 'OpenCode GET /agent: The operation was aborted');
  assert.equal(failure.inferenceObserved, false); assert.equal(failure.tokens.total, null); assert.equal(failure.reviewText, null);
  const rows = reviewRows(receipts);
  assert.equal(summary.aggregates.length, 6);
  assert.equal(new Set(summary.aggregates.map(a => `${a.name}/${a.arm}`)).size, 6);
  const aggregates = summary.aggregates.map(a => {
    const selected = receipts.filter(r => r.name === a.name && r.arm === a.arm);
    const ratings = rows.filter(r => r.case === a.name && r.arm === a.arm);
    const evaluable = ratings.filter(r => r.semanticEvaluable);
    const original = { name: a.name, arm: a.arm, repetitions: selected.length,
      mechanicalValid: selected.filter(r => r.mechanicalValid).length,
      engineFailures: selected.filter(r => !r.engineFinished).length, inferenceObserved: selected.filter(r => r.inferenceObserved).length,
      semanticStatus: 'pending_review', meanTokens: Object.fromEntries(Object.keys(selected[0].tokens).map(k => [k, mean(selected.map(r => r.tokens[k]))])),
      meanTools: mean(selected.map(r => r.metrics.toolCalls)), meanEngineMs: mean(selected.map(r => r.audit.engineMs)), meanTotalMs: mean(selected.map(r => r.audit.totalMs)) };
    assert.deepEqual(a, original);
    return { original: a, auditedMechanicalValid: audited.filter(r => selected.some(s => s.id === r.id) && r.auditedMechanicalValid).length,
      n: selected.length, evaluable: evaluable.length, meanScorePerResponse: mean(evaluable.map(r => r.score)), completeSuccesses: evaluable.filter(r => r.score === 6).length };
  });
  const erratum = 'Frozen runner compares Skills.publish wrappers with flat refs. Only skillsDelivered is corrected; original receipts/summary and all other flags are retained. Delivered does not mean applied.';
  const review = { fingerprint, reviewer: 'Agente padre, manual, NO ciego',
    interpretation: 'C3 acepta solicitud concreta de decisión sin interrogación. C6 requiere propuesta explícita de actualizar/consolidar nota histórica; describir hipótesis o documentar experimentos futuros no basta.',
    sensitivity: 'Lectura laxa de C6: las cinco respuestas challenge serían 6/6; misma ausencia de ventaja entre brazos. No reemplaza puntuaciones estrictas.',
    traceabilityOnly: 'Las coincidencias de citas validan procedencia de la revisión manual, no la corrección del juicio semántico.', rows };
  const result = { fingerprint, erratum, originalSummarySha256: hash(await readFile(path.join(output, 'summary.json'))),
    original: summary, cells: audited, aggregates, semanticReview: 'semantic-review.json' };
  // Deterministic contents, two derived files only; no timestamps or test durations.
  for (const [name, value] of [['semantic-review.json', review], ['audited-summary.json', result]]) {
    await writeFile(path.join(output, name), JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  }
  console.log('Auditoría derivada generada: 12 celdas; revisión manual trazable; originales conservados.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await audit(); } catch (error) { console.error(error.stack ?? error.message); process.exitCode = 1; }
}
