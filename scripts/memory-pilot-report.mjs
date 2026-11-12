import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Store } from '../src/store.mjs';
import { Knowledge } from '../src/knowledge.mjs';

if (!process.argv[2]) throw new Error('Uso: memory-pilot-report.mjs RUTA_PILOTO');
const home = path.resolve(process.argv[2]);
const original = JSON.parse(await readFile(path.join(home, 'summary.json'), 'utf8'));
const worktree = JSON.parse(await readFile(path.join(home, 'worktree-summary.json'), 'utf8'));
const store = new Store(path.join(home, 'state/phantom.sqlite'));
const knowledge = new Knowledge(path.join(home, 'state/knowledge.sqlite'));
try {
  const task = store.task(worktree.taskId), run = store.run(task.latestRun);
  const profile = JSON.parse(await readFile(path.join(run.result.artifacts, 'context.json'), 'utf8'));
  const tokens = usage => usage?.reports?.length && usage.reports.every(item => Number.isFinite(item.tokens?.total))
    ? usage.reports.reduce((sum, item) => sum + item.tokens.total, 0) : null;
  const history = await knowledge.history(path.join(home, 'workspace'), 'transport-policy');
  const result = {
    originalSessions: original.results.map(r => ({ taskId: r.taskId, sessionId: r.sessionId, status: r.status, memoryRevision: r.memoryRevision, firstVerificationPassed: r.firstVerificationPassed, contextBytes: r.contextBytes, tokensReported: tokens(r.usage) })),
    worktree: { root: task.contract.workspace, taskId: task.id, status: task.status, runId: run.id, sessionId: run.sessionId,
      firstVerificationPassed: run.evidence[0]?.passed ?? false,
      rules: profile.knowledge.memory.rules.map(r => ({ id: r.id, revision: r.revision, space: r.space })),
      observations: profile.knowledge.memory.observations.map(r => r.key), contextBytes: profile.knowledge.memory.metrics.bytes,
      tokensReported: tokens(run.usage), artifacts: run.result.artifacts,
    },
    revisionsPreserved: history.map(r => r.revision),
    sessionsDistinct: new Set([...original.results.map(r => r.sessionId), run.sessionId]).size === 3,
    earlierBootstrapFailure: { runId: worktree.runId, status: worktree.status, reason: worktree.reason, sessionId: worktree.sessionId },
  };
  await writeFile(path.join(home, 'continuity-report.json'), JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(result, null, 2));
} finally { knowledge.close(); store.close(); }
