import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const home = process.argv[2] && path.resolve(process.argv[2]);
if (!home) throw new Error('Uso: analyze-skills.mjs RUTA_DEL_PILOTO');
const load = async file => JSON.parse(await readFile(file, 'utf8'));
const matrix = await load(path.join(home, 'experiment.json'));
if (matrix.status !== 'finished') throw new Error(`El piloto está ${matrix.status}`);
const { snapshot } = await import(pathToFileURL(path.join(matrix.sourceRoot, 'src/workspace.mjs')));
const { promptFor } = await import(pathToFileURL(path.join(matrix.sourceRoot, 'evaluations/skill-retrieval/protocol.mjs')));
const sourceIntegrity = [];
for (const [file, expected] of Object.entries(matrix.sourceHashes)) {
  const actual = createHash('sha256').update(await readFile(path.join(matrix.sourceRoot, file))).digest('hex');
  sourceIntegrity.push({ file, unchanged: actual === expected });
}
const results = [], observations = [];
for (const trial of matrix.trials) {
  const result = await load(path.join(trial.home, 'result.json'));
  const execution = await load(path.join(trial.home, 'execution.json'));
  const events = (await readFile(path.join(trial.home, 'tool-events.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
  const firstEdit = events.find(e => e.type === 'action.intended' && ['edit', 'write', 'apply_patch'].includes(e.data.tool));
  const loads = execution.skillEvents.filter(e => e.type === 'skill.loaded');
  const readAttemptsOutside = execution.rejected.filter(e => /fuera del ámbito/.test(e.data.reason));
  const current = await snapshot(trial.root);
  observations.push({ case: result.case, mode: result.mode,
    sourcesUnchanged: sourceIntegrity.every(s => s.unchanged),
    artifactUnchanged: current.hash === result.integrity.snapshot,
    promptMatchesProtocol: await readFile(path.join(trial.home, 'prompt.txt'), 'utf8') === promptFor(trial.item, trial.mode),
    baseHash: trial.base.hash, changed: result.integrity.changed,
    delivery: result.qualified ? 'accepted' : result.integrity.changed.length === 0 && !result.error ? 'no_artifact_delivered' : 'rejected_or_error',
    loadedBeforeEdit: loads.length ? Boolean(firstEdit) && loads.every(e => Date.parse(e.at) <= Date.parse(firstEdit.at)) : null,
    rejectedOutsideReadAttempts: readAttemptsOutside.length,
    responses: result.response,
  });
  results.push(result);
}
const aggregates = Object.fromEntries(['bare', 'inline', 'mcp'].map(mode => {
  const group = results.filter(r => r.mode === mode), commits = group.filter(r => r.conventions.total > 0);
  return [mode, { runs: group.length, accepted: group.filter(r => r.qualified).length,
    acceptedCommitProposals: commits.filter(r => r.qualified).length, commitProposals: commits.length,
    tokensReported: group.reduce((n, r) => n + r.tokens.total, 0),
    seconds: Number(group.reduce((n, r) => n + r.seconds, 0).toFixed(3)),
    modelTurns: group.reduce((n, r) => n + r.turns, 0), tools: group.reduce((n, r) => n + r.tools, 0),
    initialPromptBytes: group.reduce((n, r) => n + r.promptBytes, 0),
  }];
}));
const informedPairs = results.filter(r => r.mode === 'inline').map(inline => {
  const mcp = results.find(r => r.case === inline.case && r.mode === 'mcp');
  return { case: inline.case, bothAccepted: inline.qualified && mcp.qualified,
    inlineTokens: inline.tokens.total, mcpTokens: mcp.tokens.total,
    tokenDifferencePercent: Number(((mcp.tokens.total / inline.tokens.total - 1) * 100).toFixed(2)),
    inlineSeconds: inline.seconds, mcpSeconds: mcp.seconds,
    promptBytesInline: inline.promptBytes, promptBytesMcp: mcp.promptBytes,
    mcpResolves: mcp.selection.resolves, mcpLoads: mcp.selection.loads, exactSelection: mcp.selection.exact };
});
const uniqueCases = [...new Set(results.map(r => r.case))];
const integrity = { sourceIntegrity, basesEqualWithinCase: uniqueCases.every(id => new Set(observations.filter(o => o.case === id).map(o => o.baseHash)).size === 1),
  allArtifactsUnchanged: observations.every(o => o.artifactUnchanged), allPromptsMatch: observations.every(o => o.promptMatchesProtocol),
  modelAndVariantMatched: results.every(r => r.observedModels.length === 1 && r.observedModels[0] === matrix.model && r.observedVariants.length === 1 && r.observedVariants[0] === matrix.variant),
};
const analysis = { model: matrix.model, variant: matrix.variant, runs: results.length, aggregates, informedPairs, observations, integrity,
  note: 'Una repetición por celda, corpus pequeño, caché remota y entorno compartido sin controlar. Inline recibe contexto pertinente preseleccionado. Tokens agregados incluyen caché y reexposiciones; no son factura. Bare carece de información, por lo que un bloqueo es una abstención válida, no un error de razonamiento.' };
await writeFile(path.join(home, 'analysis.json'), JSON.stringify(analysis, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify({ model: matrix.model, aggregates, informedPairs, integrity, observations: observations.map(({ responses, baseHash, ...o }) => o) }, null, 2));
