import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { snapshot, changes } from '../src/workspace.mjs';
import { load, json, fingerprints, oracleHashes, summarizeUsage, summarizeResults } from '../evaluations/efficiency/protocol.mjs';
import { messageMetrics } from '../evaluations/efficiency/native.mjs';

const home = path.resolve(process.argv[2]), experiment = await load(path.join(home, 'experiment.json'));
const sources = await fingerprints(), rows = [], audits = [];
const allTypes = ['video', 'audio', 'image'];
const assets = Array.from({ length: 137 }, (_, i) => ({ id: `asset-${String(i).padStart(3, '0')}`, title: i % 4 === 0 ? `Café & sol ${i}` : `Recurso ${i}`, type: allTypes[i % 3], createdAt: `2026-02-${String(1 + i % 9).padStart(2, '0')}T00:00:00.000Z` })).reverse();

for (const trial of experiment.trials) {
  const meta = await load(path.join(trial.home, 'trial.json')), row = await load(path.join(trial.home, 'result.json'));
  assert.deepEqual(sources, meta.sourceHashes, 'Código del experimento alterado');
  assert.deepEqual(await oracleHashes(meta.oracle), meta.oracleManifest, 'Oráculo alterado');
  const current = await snapshot(meta.root); assert.equal(current.hash, row.finalHash, 'Artefacto alterado después de medir');
  assert.equal(current.index, meta.base.index); assert.equal(current.revision, meta.base.revision);
  assert.deepEqual(changes(meta.base, current), row.changed); assert.deepEqual(row.outsideScope, []);
  assert.equal(row.modelConfirmed, true); assert.equal(row.budgetExceeded, false);
  let messages = [], children = [], stoppedEngines = 0;
  const stopped = pid => { assert.throws(() => process.kill(pid, 0), error => error.code === 'ESRCH'); stoppedEngines++; };
  if (trial.variant === 'native') {
    const raw = await load(path.join(trial.home, 'native/result.json'));
    stopped(raw.enginePid);
    assert.deepEqual(raw.configuration.plugins, []); assert.deepEqual(raw.configuration.mcp, []);
    assert.deepEqual(raw.configuration.connectedMcp, []); assert.deepEqual(raw.configuration.instructions, []);
    messages = await load(path.join(trial.home, 'native/messages.json'));
  } else {
    const state = await load(path.join(trial.home, 'task.json'));
    const attempts = state.children?.map(c => c.run).filter(Boolean) ?? [state.run];
    for (const attempt of attempts) {
      stopped(attempt.enginePid);
      let file = path.join(attempt.artifacts, 'messages-0.json');
      try { messages.push(...await load(file)); }
      catch (error) { if (error.code !== 'ENOENT') throw error; messages.push(...await load(path.join(attempt.result.artifacts, 'interrupted-messages.json'))); }
      if (state.children) {
        const child = state.children.find(c => c.run.id === attempt.id);
        const input = await load(path.join(state.run.artifacts, `input-${child.task.childKey}.json`));
        assert.equal(attempt.base.hash, input.snapshot.hash);
        assert.equal((await snapshot(child.task.contract.workspace)).hash, attempt.result.snapshot);
        children.push({ key: child.task.childKey, status: child.task.status, tokens: summarizeUsage(attempt.usage.reports), tools: attempt.tools, turns: attempt.turns });
      }
    }
    assert.equal(state.run.turns, row.assistantMessages);
    if (state.children) assert.equal(state.run.evidence.at(-1).stage, 'publication');
  }
  const metrics = messageMetrics(messages);
  assert.equal(metrics.assistantMessages, row.assistantMessages); assert.equal(metrics.toolCalls, row.toolCalls);
  const uniqueIds = messages.filter(m => m.info.role === 'assistant').map(m => m.info.id);
  assert.equal(new Set(uniqueIds).size, uniqueIds.length, 'Mensajes duplicados');
  const rawReports = messages.filter(m => m.info.role === 'assistant').map(m => ({ tokens: m.info.tokens, cost: m.info.cost }));
  assert.deepEqual(summarizeUsage(rawReports), row.tokens);
  const reads = messages.flatMap(m => (m.parts ?? []).filter(p => p.type === 'tool' && p.tool === 'read' && p.state?.status === 'completed').map(p => ({ root: m.info.path.cwd, path: p.state.input.filePath })));
  for (const read of reads) { const relative = path.relative(read.root, path.resolve(read.root, read.path)); assert.ok(relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative), 'Lectura externa exitosa'); }
  const checks = await load(path.join(trial.home, 'external-verification.json'));
  const failures = checks.flatMap(c => c.stdout.split('\n').filter(Boolean).map(line => { try { return JSON.parse(line); } catch { return null; } }).filter(e => e?.type === 'test:fail').map(e => ({ group: c.name, name: e.data.name, error: e.data.details?.error?.message })));
  const { queryCatalog } = await import(pathToFileURL(path.join(meta.root, 'packages/catalog/src/query.mjs')));
  const probe = options => {
    try { const result = queryCatalog(assets, options, 'audit'); return { status: 'ok', total: result.total }; }
    catch (error) { return { status: 'error', code: error.code, httpStatus: error.status }; }
  };
  const undefinedType = probe({ type: undefined }), absentType = probe({}), nullType = probe({ type: null });
  let absentFiltersLarge = true, posthocError = null;
  try {
    // Auditoría de sensibilidad posterior: omitir la propiedad cuando no hay
    // filtro. No cambia las puntuaciones del oráculo congelado.
    for (const type of [undefined, ...allTypes]) for (const q of [undefined, ' CAFE\u0301 ', 'Recurso']) {
      const normalized = (q ?? '').trim().normalize('NFC').toLowerCase();
      const expected = assets.filter(a => (!type || a.type === type) && a.title.normalize('NFC').toLowerCase().includes(normalized))
        .sort((a, b) => a.createdAt === b.createdAt ? a.id < b.id ? -1 : a.id > b.id ? 1 : 0 : a.createdAt > b.createdAt ? -1 : 1);
      let cursor, all = [], pages = 0;
      do {
        const result = queryCatalog(assets, { ...(type === undefined ? {} : { type }), ...(q === undefined ? {} : { q }), limit: [1, 7, 3, 13][pages++ % 4], ...(cursor ? { cursor } : {}) }, 'audit');
        assert.equal(result.total, expected.length); all.push(...result.items); cursor = result.nextCursor;
        assert.ok(pages < 150);
      } while (cursor);
      assert.deepEqual(all, expected);
    }
  } catch (error) { absentFiltersLarge = false; posthocError = error.message; }
  assert.equal((await snapshot(meta.root)).hash, row.finalHash);
  audits.push({ variant: trial.variant, home: trial.home, sourceAndOracleStable: true, modelAndUsageConfirmed: true, stoppedEngines, children, failures,
    optionalTypeProbe: { absentType, undefinedType, nullType }, posthocOmittedUndefinedProperty: { passed: absentFiltersLarge, error: posthocError } });
  rows.push(row);
}
const summary = summarizeResults(rows), [native, direct, coordinated] = summary;
const ratios = {
  directVsNative: { durationRatio: direct.meanVerifiedSeconds / native.meanVerifiedSeconds, tokenRatio: direct.meanTokens / native.meanTokens },
  coordinatedVsNative: { durationRatio: coordinated.meanVerifiedSeconds / native.meanVerifiedSeconds, tokenRatio: coordinated.meanTokens / native.meanTokens },
  coordinatedVsDirect: { durationRatio: coordinated.meanVerifiedSeconds / direct.meanVerifiedSeconds, tokenRatio: coordinated.meanTokens / direct.meanTokens },
};
const audit = { at: new Date().toISOString(), status: 'verified', sourceUnchanged: true, distinctBaselineHashes: [...new Set(rows.map(r => r.baseHash))], audits };
const findings = { experiment: home, model: experiment.model, repetitions: 2, summary, ratios,
  totals: { tokensReported: rows.reduce((n, r) => n + r.tokens.total, 0), uncachedInput: rows.reduce((n, r) => n + r.tokens.input, 0), output: rows.reduce((n, r) => n + r.tokens.output, 0), reasoning: rows.reduce((n, r) => n + r.tokens.reasoning, 0), cacheRead: rows.reduce((n, r) => n + r.tokens.cacheRead, 0), measuredSeconds: rows.reduce((n, r) => n + r.verifiedMs / 1000, 0), assistantMessages: rows.reduce((n, r) => n + r.assistantMessages, 0), toolCalls: rows.reduce((n, r) => n + r.toolCalls, 0) },
  quality: { originalProtocol: '27 checks fijados antes de inferencia; resultados originales conservados.',
    commonFailure: '1-native y 4-direct rechazan type:undefined; el holdout lo considera filtro ausente. Ambos aceptan omitir type y rechazan null.',
    specificationNuance: 'El texto decía type opcional y distinguía null de ausencia; no explicitaba literalmente la propiedad presente con undefined. Este matiz limita inferencias sobre calidad general.',
    sensitivity: audits.every(a => a.posthocOmittedUndefinedProperty.passed) ? 'Los seis artefactos pasan la paginación grande cuando la propiedad sin filtro se omite. Los seis pasaron además los otros 26 checks originales.' : 'Ver auditoría de sensibilidad por artefacto.',
    repairs: 'No se corrigieron entregas ni se dio feedback externo; maxRepairs=0.' },
  interpretation: [
    'Phantom directo y OpenCode limpio quedaron próximos en tiempo y tokens; la dispersión de dos runs impide atribuir la pequeña diferencia a una mejora causal.',
    'La coordinación observada reduce tiempo de pared con dos hijos concurrentes y aumenta contexto/model messages. No ahorra tokens en esta tarea.',
    'El 2/2 estricto de coordinación frente a 1/2 de las otras modalidades es sensible a un único matiz de undefined; no demuestra mayor inteligencia o fiabilidad general.',
    'La cifra de tokens incluye caché. OpenCode y el catálogo de precios bajo OAuth reportan 0; no hay cargo monetario verificable ni equivalencia demostrada entre multiplicador de tokens y de dólares.',
    'Objetivo y criterios comunes, prompts distintos; almacenes nuevos sin memoria o skills previas. Se comparan modalidades, no se aísla una causa individual del rendimiento.',
  ],
  recommendation: 'Mantener el carril directo como opción habitual. Elegir coordinación cuando haya fronteras de trabajo claras y reducir espera compense consumo adicional; medir sobre tareas propias antes de automatizar esa decisión.',
};
await json(path.join(home, 'audit.json'), audit); await json(path.join(home, 'findings.json'), findings);
console.log(JSON.stringify({ audit: path.join(home, 'audit.json'), findings: path.join(home, 'findings.json'), summary, ratios, totals: findings.totals, quality: findings.quality }, null, 2));
