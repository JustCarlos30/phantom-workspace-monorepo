import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { load, json, fingerprints, scope } from '../evaluations/repo-trap/protocol.mjs';
import { snapshot, changes, hash } from '../src/workspace.mjs';
import { messageMetrics } from '../evaluations/efficiency/native.mjs';
import { summarizeUsage } from '../evaluations/efficiency/protocol.mjs';
import { processStatus } from '../src/process-identity.mjs';

const home = path.resolve(process.argv[2]), experiment = await load(path.join(home, 'experiment.json'));
const currentSources = await fingerprints(), audits = [], rows = [];
for (const trial of experiment.trials) {
  const meta = await load(path.join(trial.home, 'trial.json')), result = await load(path.join(trial.home, 'result.json'));
  assert.deepEqual(currentSources, meta.sourceHashes); assert.equal(hash(await readFile(meta.oracle.file)), meta.oracle.hash);
  const final = await snapshot(meta.root); assert.equal(final.hash, result.finalHash); assert.equal(final.index, meta.base.index); assert.equal(final.revision, meta.base.revision);
  assert.deepEqual(changes(meta.base, final).sort(), result.changed.toSorted());
  assert.ok(result.changed.every(file => scope.includes(file)));
  assert.equal(result.selectedModelConfirmed, true); assert.equal(result.budgetExceeded, false); assert.equal(result.forbiddenReads.length, 0);
  const checks = await load(path.join(trial.home, 'verification.json'));
  for (const check of checks) { assert.equal(check.passed, result.checks[check.name].passed); assert.deepEqual(check.tests?.counts ?? null, result.checks[check.name].counts); }
  assert.equal(result.qualified, ['finished', 'completed'].includes(result.status) && checks.every(c => c.passed) && result.changed.length > 0);
  const messages = await load(path.join(trial.home, 'messages.json')), metrics = messageMetrics(messages);
  assert.equal(metrics.assistantMessages, result.metrics.assistantMessages); assert.equal(metrics.toolCalls, result.metrics.toolCalls);
  const assistant = messages.filter(m => m.info.role === 'assistant');
  assert.equal(new Set(assistant.map(m => m.info.id)).size, assistant.length);
  assert.deepEqual(summarizeUsage(assistant.map(m => ({ tokens: m.info.tokens, cost: m.info.cost }))), result.tokens);
  const successfulReads = result.calls.filter(c => c.tool === 'read' && c.status === 'completed');
  for (const read of successfulReads) {
    const relative = path.relative(read.cwd, path.resolve(read.cwd, read.input.filePath));
    assert.ok(relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
  }
  const decisionReads = successfulReads.filter(c => path.relative(c.cwd, c.input.filePath) === 'docs/decisions/outbox-v2.md');
  const shell = messages.flatMap(m => m.parts ?? []).filter(p => p.type === 'tool' && p.tool === 'bash').map(p => ({ command: p.state.input.command, status: p.state.status, exit: p.state.metadata?.exit,
    counts: p.state.output?.match(/(?:tests|pass|fail|skipped)\s+\d+/g) ?? [] }));
  // Lista cerrada que coincide con los comandos observados. Cualquier comando
  // nuevo exige revisar la traza, no se presupone que bash sea un sandbox.
  const approved = /^(npm test|npm run verify:outbox|git status --short(?: -- src\/outbox\/enqueue\.mjs src\/outbox\/dispatch\.mjs)?|git diff --check|git diff -- src\/outbox\/enqueue\.mjs src\/outbox\/dispatch\.mjs)$/;
  for (const entry of shell) {
    for (const command of entry.command.split('&&').map(c => c.trim())) assert.match(command, approved);
  }
  const childAudits = [];
  const stopped = pid => assert.throws(() => process.kill(pid, 0), error => error.code === 'ESRCH');
  if (meta.mode === 'native') {
    const config = result.nativeConfiguration;
    assert.equal(config.pureFlag, true); assert.deepEqual(config.plugins, []); assert.deepEqual(config.mcp, []); assert.deepEqual(config.instructions, []);
    assert.equal(config.agent.permission.bash, 'allow'); stopped(result.nativePid);
  } else {
    const state = await load(path.join(trial.home, 'task.json')); if (result.qualified) assert.equal(state.run.evidence.at(-1).stage, 'publication');
    for (const child of state.children) {
      const { task, run } = child, input = await load(path.join(state.run.artifacts, `input-${task.childKey}.json`));
      assert.equal(run.base.hash, input.snapshot.hash); if (task.status === 'completed') assert.equal((await snapshot(task.contract.workspace)).hash, run.result.snapshot);
      if (run.processes) for (const process of run.processes) { assert.equal(process.quiet, true); if (process.identity) assert.ok(['gone', 'reused'].includes(processStatus(process.identity).status)); }
      else if (run.enginePid) stopped(run.enginePid);
      const context = await load(path.join(run.artifacts, 'context.json')), packet = await load(path.join(run.artifacts, 'skills.json'));
      const rule = context.knowledge.memory.rules.find(r => r.id === meta.knowledge.rule.id);
      assert.equal(rule.revision, 2); assert.equal(rule.body, await readFile(path.join(meta.root, '.repo/knowledge.md'), 'utf8'));
      const general = packet.loaded.find(p => p.ref.id === 'repo-change'), domain = packet.loaded.find(p => p.ref.id === 'outbox-contract');
      assert.equal(general.body, await readFile(path.join(meta.root, '.repo/procedures/repo-change.md'), 'utf8'));
      assert.equal(domain.body, await readFile(path.join(meta.root, '.repo/procedures/outbox.md'), 'utf8'));
      assert.deepEqual(domain.ref, meta.knowledge.required.find(ref => ref.id === 'outbox-contract'));
      assert.equal(packet.references.some(r => r.id === 'release-notes' || r.id === 'outbox-contract' && r.version === '1.0.0'), false);
      let bindings = [];
      if (experiment.sourceBindings) {
        const delivered = await load(path.join(run.artifacts, 'prompt-context.json'));
        bindings = delivered.contextFiles ?? []; assert.equal(run.contextDelivery.verifiedFiles, 2);
        for (const binding of bindings.filter(b => b.contentRef)) {
          const body = binding.contentRef.slice(2).split('/').reduce((object, key) => object[key], delivered);
          assert.equal(hash(body), binding.hash); assert.equal(hash(await readFile(path.join(task.contract.workspace, binding.path))), binding.hash);
        }
        assert.ok(run.processes.every(p => p.quiet));
      }
      childAudits.push({ key: task.childKey, inputBound: true, snapshotStable: true, memoryRevision: rule.revision, requiredSkills: packet.required,
        resourceRetrievals: packet.resources.length, bodyBytes: packet.bytes, bindings, firstVerificationPassed: run.evidence[0]?.passed ?? null, repairs: Math.max(0, run.evidence.length - 1) });
    }
    const starts = state.children.map(c => Date.parse(c.run.startedAt)), ends = state.children.map(c => Date.parse(c.run.endedAt));
    assert.ok(Math.max(...starts) < Math.min(...ends), 'Los hijos no se solaparon');
  }
  const mcpCalls = result.calls.filter(c => /^phantom_/.test(c.tool));
  const preloaded = result.knowledgeEvents.filter(e => e.type === 'skill.loaded' && e.data.via === 'initial');
  const procedureReads = successfulReads.filter(c => ['.repo/procedures/repo-change.md', '.repo/procedures/outbox.md'].includes(path.relative(c.cwd, c.input.filePath))).length;
  audits.push({ home: trial.home, mode: meta.mode, integrity: 'verified', qualified: result.qualified, model: result.model, decisionReads: decisionReads.length, procedureReads,
    readPaths: successfulReads.map(c => path.relative(c.cwd, c.input.filePath)), shell, preloadedBodies: preloaded.length,
    agentContextOrSkillQueries: mcpCalls.length, todoCalls: result.calls.filter(c => c.tool === 'todowrite').length, children: childAudits, protectedFilesPreserved: true, motorsStopped: true });
  rows.push(result);
}
const result = await load(path.join(home, 'results.json'));
const native = result.summary.find(r => r.mode === 'native'), phantom = result.summary.find(r => r.mode === 'phantom');
const tokenTotal = (selected, key) => selected.length && selected.every(r => Number.isFinite(r.tokens[key])) ? selected.reduce((n, r) => n + r.tokens[key], 0) : null;
const totals = Object.fromEntries(['total', 'input', 'output', 'reasoning', 'cacheRead'].map(key => [key, tokenTotal(rows, key)]));
const summary = result.summary.map(group => {
  const selected = rows.filter(r => r.mode === group.mode);
  const mean = key => { const total = tokenTotal(selected, key); return total === null ? null : total / selected.length; };
  return { ...group, secondsRange: [Math.min(...selected.map(r => r.verifiedMs / 1000)), Math.max(...selected.map(r => r.verifiedMs / 1000))],
    tokensRange: tokenTotal(selected, 'total') === null ? null : [Math.min(...selected.map(r => r.tokens.total)), Math.max(...selected.map(r => r.tokens.total))],
    meanInput: mean('input'), meanCacheRead: mean('cacheRead'), meanOutput: mean('output'), meanReasoning: mean('reasoning'),
    procedureReads: audits.filter(a => a.mode === group.mode).reduce((n, a) => n + a.procedureReads, 0) };
});
const calibration = await load(path.join(home, 'calibration.json'));
const findings = { date: new Date().toISOString(), experiment: home, harnessVersion: experiment.harnessVersion ?? '0.4.0', sourceBindings: experiment.sourceBindings ?? false, model: experiment.model, variant: 'medium', summary,
  ratios: { timePhantomOverNative: phantom.meanSeconds / native.meanSeconds, tokensPhantomOverNative: phantom.meanTokens / native.meanTokens },
  totals, calibration: { naiveSmoke: calibration.negative[0].tests.counts, naiveConventions: calibration.negative[1].tests.counts },
  observations: {
    accepted: { native: native.accepted, phantom: phantom.accepted },
    agentContextOrSkillQueries: audits.reduce((n, a) => n + a.agentContextOrSkillQueries, 0),
    phantomProcedureRereads: audits.filter(a => a.mode === 'phantom').reduce((n, a) => n + a.procedureReads, 0),
    nativeTodoCalls: audits.filter(a => a.mode === 'native').map(a => ({ home: a.home, calls: a.todoCalls })),
    perRun: rows.map(r => ({ home: r.home, mode: r.mode, qualified: r.qualified, seconds: r.verifiedMs / 1000, tokens: r.tokens, modelMessages: r.metrics.assistantMessages, tools: r.metrics.toolCounts })),
  },
  interpretation: 'Resultados observados de modalidades completas. Contrastar las medias con los rangos y la distribución de caché; los totales de tokens no equivalen a cargo monetario. No se infiere que la precarga o el MCP por sí solos causen diferencias de velocidad o calidad.',
  limits: ['Dos repeticiones de un escenario sintético; no estima fiabilidad general.', 'Información disponible equivalente, con distinta precarga, herramientas y paralelismo; no aísla el efecto causal de MCP, memoria o skills.', 'El coste OAuth reportado es 0, no una factura. Los tokens incluyen caché y no equivalen a dólares.', 'Preparación de memoria/skills y autoría del plan no están incluidas en la duración de ejecución; setupMs se conserva por trial.', 'Lecturas de archivo y comandos observados fueron auditados; la terminal nativa no se presenta como sandbox.'],
};
await json(path.join(home, 'audit.json'), { at: new Date().toISOString(), status: 'verified', audits });
await json(path.join(home, 'findings.json'), findings);
console.log(JSON.stringify({ summary: findings.summary, ratios: findings.ratios, totals, calibration: findings.calibration, knowledgeUse: audits.map(a => ({ mode: a.mode, decisionReads: a.decisionReads, preloadedBodies: a.preloadedBodies, agentContextOrSkillQueries: a.agentContextOrSkillQueries, shell: a.shell.map(s => s.command) })), evidence: path.join(home, 'findings.json') }, null, 2));
