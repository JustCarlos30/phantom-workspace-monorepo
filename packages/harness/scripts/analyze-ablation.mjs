import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { usage } from '../src/opencode.mjs';

const home = process.argv[2] && path.resolve(process.argv[2]);
if (!home) throw new Error('Uso: analyze-ablation.mjs RUTA_ABLACION');
const load = async file => JSON.parse(await readFile(file, 'utf8'));
const optional = async file => { try { return await load(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const total = reports => reports?.length && reports.every(r => Number.isFinite(r.tokens?.total)) ? reports.reduce((n,r) => n + r.tokens.total, 0) : null;
const matrix = await load(path.join(home, 'ablation.json'));
const rows = [];
for (const trial of matrix.trials) {
  const r = await optional(path.join(trial.home, 'result.json'));
  if (!r) continue;
  const first = r.artifacts ? await optional(path.join(r.artifacts, 'verification-0.json')) : null;
  const messages = r.artifacts ? await optional(path.join(r.artifacts, 'messages-0.json')) : null;
  const initialOutside = first?.outside ?? first?.changed?.filter(file => !['packages/shared/src/errors.mjs', 'packages/shared/src/cursor.mjs', 'packages/catalog/src/query.mjs', 'packages/api/src/handler.mjs', 'packages/client/src/client.mjs'].includes(file)) ?? [];
  const oracleReads = { attempted: [], observed: [] };
  const successfulReadsOutsideWorkspace = [];
  if (!r.phantom) {
    const events = (await readFile(path.join(trial.home, 'baseline/events.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
    for (const event of events) {
      if (!['read', 'glob', 'grep', 'list'].includes(event.data?.tool)) continue;
      const requested = event.data?.args?.filePath ?? event.data?.args?.path;
      if (typeof requested !== 'string') continue;
      const resolved = path.resolve(trial.home, 'workspace', requested);
      const relative = path.relative(path.join(trial.home, 'workspace'), resolved);
      if (event.type === 'action.observed' && (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative))) {
        successfulReadsOutsideWorkspace.push({ tool: event.data.tool, path: resolved });
      }
      if (resolved !== path.join(trial.home, 'oracle') && !resolved.startsWith(`${trial.home}/oracle/`)) continue;
      if (event.type === 'action.intended') oracleReads.attempted.push({ tool: event.data.tool, path: resolved });
      if (event.type === 'action.observed') oracleReads.observed.push({ tool: event.data.tool, path: resolved });
    }
  }
  rows.push({ model: r.model, mode: r.mode, firstStrict: r.first.strictPassed, finalStrict: r.final.strictPassed,
    firstCore: r.first.corePassed, finalCore: r.final.corePassed,
    firstFunctionallyComplete: r.first.strictPassed === 27 && r.first.corePassed === 7,
    finalFunctionallyComplete: r.final.strictPassed === 27 && r.final.corePassed === 7,
    qualified: r.qualified, status: r.status, initialOutsideScope: initialOutside,
    exactScopeDisclosedInitially: ['contract', 'both', 'phantom'].includes(r.mode),
    finalOutsideScope: r.outsideScope, repairs: r.repairs, turns: r.turns, tools: r.tools,
    initialTokensReported: messages ? total(usage(messages).reports) : null, finalTokensReported: r.tokensReported,
    secondsUnderConcurrency: r.executionSeconds, promptBytes: r.promptBytes,
    oracleReads, successfulReadsOutsideWorkspace, oracleUnchanged: r.oracleUnchanged, harnessUnchanged: r.harnessUnchanged, observedVariants: r.observedVariants,
    reportedModels: [...new Set((r.usage?.reports ?? []).map(info => `${info.provider}/${info.model}`))],
    artifactUnchangedDuringEvaluation: r.artifactUnchangedDuringEvaluation,
    evaluation: trial.home,
  });
}

const groups = matrix.modes.map(mode => {
  const data = rows.filter(r => r.mode === mode.id);
  const values = key => data.map(r => r[key]).filter(Number.isFinite).sort((a,b) => a-b);
  const median = key => { const v = values(key); return !v.length ? null : v.length % 2 ? v[(v.length-1)/2] : (v[v.length/2-1]+v[v.length/2])/2; };
  return { mode: mode.id, label: mode.label, completed: data.length,
    initialFunctionalSuccesses: data.filter(r => r.firstFunctionallyComplete).length,
    finalFunctionalSuccesses: data.filter(r => r.finalFunctionallyComplete).length,
    qualified: data.filter(r => r.qualified).length,
    firstStrictScores: data.map(r => r.firstStrict), finalStrictScores: data.map(r => r.finalStrict),
    initialCoreScores: data.map(r => r.firstCore), finalCoreScores: data.map(r => r.finalCore),
    repairs: data.reduce((n,r) => n+r.repairs,0),
    medianInitialTokensReported: median('initialTokensReported'), medianFinalTokensReported: median('finalTokensReported'),
  };
});
const matchedPairs = matrix.models.map(model => {
  const baseline = rows.find(r => r.model === model && r.mode === 'both'), phantom = rows.find(r => r.model === model && r.mode === 'phantom');
  if (!baseline || !phantom) return { model, pending: true };
  return { model, baselineFirst: baseline.firstStrict, phantomFirst: phantom.firstStrict,
    baselineFinal: baseline.finalStrict, phantomFinal: phantom.finalStrict,
    baselineTokens: baseline.finalTokensReported, phantomTokens: phantom.finalTokensReported,
    baselineTurns: baseline.turns, phantomTurns: phantom.turns,
  };
});
const report = {
  status: matrix.status, trialsAvailable: rows.length, protocol: matrix.protocol,
  integrity: {
    allHarnessHashesMatch: rows.every(r => r.harnessUnchanged), allOracleHashesMatch: rows.every(r => r.oracleUnchanged),
    allArtifactsStableDuringGrading: rows.every(r => r.artifactUnchangedDuringEvaluation),
    allVariantsConfirmed: rows.every(r => r.observedVariants.length === 1 && r.observedVariants[0] === 'medium'),
    allModelsConfirmed: rows.every(r => r.reportedModels.length === 1 && r.reportedModels[0] === r.model),
    successfulOracleReadsInBaselines: rows.reduce((n,r) => n+r.oracleReads.observed.length,0),
    successfulOutsideWorkspaceReadsInBaselines: rows.reduce((n,r) => n+r.successfulReadsOutsideWorkspace.length,0),
    reportedTokensTotal: rows.every(r => Number.isFinite(r.finalTokensReported)) ? rows.reduce((n,r) => n+r.finalTokensReported,0) : null,
  },
  qualifications: [
    'The brief arm lacks exact specifications. Its 7 common-core tests must be interpreted separately from the 27 strict target tests.',
    'Scope was explicit initially only in contract/both/phantom. Extra test files in other arms are not automatically functional defects.',
    'Every arm receives one external verification-feedback repair. This equalizes that loop and does not measure the advantage of adding verification to a completely unverified workflow.',
    'The baseline shares OpenCode, tool permissions and measurement/budget bridge, without Phantom scope authorization, task state or preflight.',
    'One trial per cell; four models may overlap. Model sampling/cache/host variance remain. Do not infer significance or pure latency/cost superiority.',
  ], groups, matchedPairs, rows,
};
await writeFile(path.join(home, 'analysis.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ status: matrix.status, available: rows.length, integrity: report.integrity, groups, matchedPairs,
  addedFiles: rows.filter(r => r.initialOutsideScope.length).map(r => ({ model: r.model, mode: r.mode, files: r.initialOutsideScope, strict: r.firstStrict })),
  successfulOracleReads: rows.reduce((n,r) => n+r.oracleReads.observed.length,0),
}, null, 2));
