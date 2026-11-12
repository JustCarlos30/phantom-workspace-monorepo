import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { execute } from '../src/runtime.mjs';
import { scriptedProvider } from '../examples/scripted-provider.mjs';

const project = fileURLToPath(new URL('..', import.meta.url));
await mkdir(path.join(project, '.phantom'), { recursive: true });
const home = await mkdtemp(path.join(project, '.phantom/speed-'));
const liveModel = process.argv[2];
const rows = [];
// ABBA amortigua el orden de calentamiento. OpenCode real; proveedor local fijo.
const order = liveModel ? ['serial', 'overlap'] : ['serial', 'overlap', 'overlap', 'serial'];
for (const [i, startupMode] of order.entries()) {
  const trial = path.join(home, `trial-${i}`), root = path.join(trial, 'workspace'); await mkdir(root, { recursive: true });
  execFileSync('git', ['init', '--quiet', root]);
  await writeFile(path.join(root, 'sum.mjs'), 'export const sum = (a, b) => a - b;\n');
  await writeFile(path.join(root, 'check.mjs'), `import assert from 'node:assert/strict';\nimport {sum} from './sum.mjs';\n${liveModel ? '' : 'await new Promise(r=>setTimeout(r,3000));\n'}assert.equal(sum(2,3),5);\n`);
  const store = new Store(path.join(trial, 'state/phantom.sqlite')), mock = liveModel ? null : await scriptedProvider(root);
  try {
    const task = store.create({ goal: 'Corregir la suma', lane: 'direct', workspace: root, scope: ['sum.mjs'], checks: [{ name: 'Suma con espera controlada', argv: [process.execPath, 'check.mjs'], protect: ['check.mjs'] }], budget: { timeoutMs: 90000, maxTurns: 4, maxTools: 6, maxRepairs: 0 } });
    const result = await execute(store, task.id, { model: liveModel ?? 'fixture/fixture-model', variant: 'medium', provider: mock?.config, startupMode,
      contextFormat: startupMode === 'serial' ? 'pretty' : 'compact', artifacts: path.join(trial, 'artifacts'),
      env: { OPENCODE_DB: path.join(trial, 'engine.db'), ...(liveModel ? {} : { OPENCODE_DISABLE_MODELS_FETCH: '1' }) } });
    const run = result.latestRun ? store.run(result.latestRun) : null;
    const phases = Object.fromEntries((run?.timings?.phases ?? []).map(p => [p.name, p.durationMs]));
    const reports = run?.usage?.reports ?? [];
    const row = { startupMode, status: result.status, reason: result.reason, totalMs: run?.timings?.totalMs ?? null, phases,
      overlapMs: run?.timings?.overlapMs, prettyPromptBytes: run?.timings?.prettyPromptBytes, compactPromptBytes: run?.timings?.compactPromptBytes,
      promptBytes: run?.timings?.promptBytes, turns: run?.turns, tools: run?.tools,
      mockRequests: mock?.requests.length ?? null, firstVerificationPassed: run?.evidence[0]?.passed ?? false,
      tokensReported: reports.length && reports.every(r => Number.isFinite(r.tokens?.total)) ? reports.reduce((n,r) => n+r.tokens.total,0) : null,
      summary: run?.result?.summary, artifacts: run?.result?.artifacts };
    rows.push(row); console.log(JSON.stringify(row));
  } finally { await mock?.close(); store.close(); }
}
const mean = (mode, field) => { const selected = rows.filter(r => r.startupMode === mode); return selected.length && selected.every(r => Number.isFinite(r[field])) ? selected.reduce((n,r) => n+r[field],0)/selected.length : null; };
const summary = { home, model: liveModel ?? 'fixture/fixture-model', method: liveModel
  ? 'One fresh real-model run per variant, same task/budget/brief policy, ordinary checks. Serial+pretty versus overlapped startup+compact JSON. Diagnostic pair, not a causal/general latency benchmark.'
  : 'Four local OpenCode runs, ABBA; each check waits 3 seconds in both baseline and final verification. Scripted provider, not a model performance or token benchmark.', rows,
  meanSerialMs: mean('serial','totalMs'), meanOverlapMs: mean('overlap','totalMs'), meanOverlapWindowMs: mean('overlap','overlapMs'),
  promptBytes: { pretty: rows[0].prettyPromptBytes, compact: rows[0].compactPromptBytes },
};
summary.observedDifferenceMs = rows.every(r => r.status === 'completed') && summary.meanSerialMs !== null && summary.meanOverlapMs !== null ? summary.meanSerialMs - summary.meanOverlapMs : null;
await writeFile(path.join(home, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', { mode: 0o600 });
console.log(JSON.stringify(summary, null, 2));
if (rows.some(r => r.status !== 'completed' || !liveModel && r.mockRequests !== 2)) process.exitCode = 1;
