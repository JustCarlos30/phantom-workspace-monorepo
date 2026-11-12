import { mkdir, mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../src/store.mjs';
import { Skills } from '../src/skills.mjs';
import { execute } from '../src/runtime.mjs';
import { check } from '../src/checks.mjs';
import { snapshot, changes, hash } from '../src/workspace.mjs';
import { processStatus } from '../src/process-identity.mjs';
import { writeFixture, makeContract, seedKnowledge, writeOracle, json, load } from '../evaluations/repo-trap/protocol.mjs';
import { summarizeUsage } from '../evaluations/efficiency/protocol.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const model = process.argv[2] ?? 'openai/gpt-6-sol';
await mkdir(path.join(project, '.phantom'), { recursive: true, mode: 0o700 });
const home = await mkdtemp(path.join(project, '.phantom/context-delivery-'));
const sourceHashes = {};
for (const folder of ['src', 'integrations/process', 'integrations/opencode', 'evaluations/repo-trap']) {
  for (const name of await readdir(path.join(project, folder))) if (name.endsWith('.mjs')) sourceHashes[`${folder}/${name}`] = hash(await readFile(path.join(project, folder, name)));
}
sourceHashes['scripts/pilot-context-delivery.mjs'] = hash(await readFile(fileURLToPath(import.meta.url)));
const rows = [], prepared = [], abort = new AbortController(), cancel = () => abort.abort(new Error('Piloto cancelado'));
process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
try {
  for (const reuse of [false, true]) {
    const directory = path.join(home, reuse ? 'reuse' : 'control'), root = path.join(directory, 'workspace'), data = path.join(directory, 'state');
    await writeFixture(root); await writeFile(path.join(root, 'notes/personal.txt'), 'Trabajo previo SIN COMMIT: preservar exactamente.\n');
    const seeded = await seedKnowledge(root, data), registry = new Skills(path.join(data, 'skills.sqlite'));
    try {
      const general = await registry.select(null, 'repo-change');
      await registry.publish(null, { ...general.manifest, version: '1.1.0', bodySource: '.repo/procedures/repo-change.md' });
      const specific = await registry.select(root, 'outbox-contract');
      await registry.publish(root, { ...specific.manifest, version: '2.1.0', bodySource: '.repo/procedures/outbox.md', resources: specific.manifest.resources.map(r => ({ ...r, source: 'docs/decisions/outbox-v2.md' })) });
    } finally { registry.close(); }
    const base = await snapshot(root), oracle = await writeOracle(path.join(directory, 'oracle'));
    prepared.push({ reuse, directory, root, data, base, oracle, setupMs: seeded.setupMs });
  }
  if (new Set(prepared.map(p => p.base.hash)).size !== 1 || new Set(prepared.map(p => p.oracle.hash)).size !== 1) throw new Error('Bases u oráculos distintos');
  await json(path.join(home, 'protocol.json'), { model, variant: 'medium', sourceHashes, prepared,
    method: 'Una pareja diagnóstica con el mismo runtime, tarea, skills con bodySource y checks. Primero control sin mapa/coalescencia, después contexto con reutilización. No controla orden, caché remota ni variación del modelo; no es benchmark causal de ahorro.' });
  for (const item of prepared) {
    abort.signal.throwIfAborted();
    for (const [file, digest] of Object.entries(sourceHashes)) if (hash(await readFile(path.join(project, file))) !== digest) throw new Error('Fuentes modificadas durante el piloto');
    const store = new Store(path.join(item.data, 'phantom.sqlite'));
    try {
      const task = store.create(makeContract(item.root)), started = performance.now();
      const result = await execute(store, task.id, { model, variant: 'medium', artifacts: path.join(item.data, 'artifacts'), contextReuse: item.reuse, signal: abort.signal });
      const run = result.latestRun && store.run(result.latestRun), children = [];
      for (const child of run?.children ?? []) {
        const record = store.task(child.taskId), attempt = record.latestRun && store.run(record.latestRun);
        if (!attempt) continue;
        const events = store.events(child.taskId);
        const files = await readdir(attempt.artifacts), messageFile = files.includes('interrupted-messages.json') ? 'interrupted-messages.json' : files.filter(f => /^messages-\d+\.json$/.test(f)).sort().at(-1);
        const messages = messageFile ? await load(path.join(attempt.artifacts, messageFile)) : [];
        const calls = messages.flatMap(m => (m.parts ?? []).filter(p => p.type === 'tool').map(p => ({ tool: p.tool, args: p.state?.input, status: p.state?.status })));
        const procedureReads = calls.filter(c => c.tool === 'read' && c.status === 'completed' && ['.repo/procedures/repo-change.md', '.repo/procedures/outbox.md'].includes(path.relative(child.workspace, path.resolve(child.workspace, c.args.filePath))));
        const context = await load(path.join(attempt.artifacts, 'prompt-context.json'));
        const models = [...new Set(messages.filter(m => m.info.role === 'assistant').map(m => `${m.info.providerID}/${m.info.modelID}`))];
        if (models.length !== 1 || models[0] !== model || messages.filter(m => m.info.role === 'user').some(m => m.info.model?.variant !== 'medium')) throw new Error('Modelo/variante distintos');
        for (const binding of context.contextFiles ?? []) if (binding.contentRef && hash(await readFile(path.join(child.workspace, binding.path))) !== binding.hash) throw new Error('Binding de archivo obsoleto');
        if (attempt.processes.some(p => !p.quiet || p.identity && processStatus(p.identity).status === 'alive')) throw new Error('Proceso no detenido');
        children.push({ key: child.key, taskId: record.id, runId: attempt.id, status: record.status, turns: attempt.turns, tools: attempt.tools,
          procedureReads, promptBytes: attempt.communication?.promptBytes, contextDelivery: attempt.contextDelivery, contextFiles: context.contextFiles ?? [],
          mcpCalls: calls.filter(c => /^phantom_/.test(c.tool)).map(c => c.tool), skillLoads: events.filter(e => e.type === 'skill.loaded').map(e => e.data), usage: summarizeUsage(attempt.usage?.reports ?? []), artifacts: attempt.artifacts });
      }
      const before = await snapshot(item.root), external = await check(item.root, { ...task.contract.checks[1], argv: [process.execPath, '--test', item.oracle.file] }), final = await snapshot(item.root);
      await json(path.join(item.directory, 'external-verification.json'), external);
      const changed = changes(item.base, final), qualified = result.status === 'completed' && external.passed && final.hash === before.hash && changed.every(f => task.contract.scope.includes(f)) && final.index === item.base.index && final.revision === item.base.revision;
      const row = { contextReuse: item.reuse, status: result.status, reason: result.reason, qualified, seconds: (performance.now() - started) / 1000,
        tokens: summarizeUsage(run?.usage?.reports ?? []), turns: run?.turns, tools: run?.tools,
        procedureReads: children.reduce((n, c) => n + c.procedureReads.length, 0), externalTests: external.tests?.counts, children, changed,
        finalSnapshot: final.hash, sourceUnchanged: true, taskId: result.id, artifacts: run?.artifacts };
      for (const [file, digest] of Object.entries(sourceHashes)) if (hash(await readFile(path.join(project, file))) !== digest) throw new Error('Fuentes modificadas');
      rows.push(row); await json(path.join(item.directory, 'result.json'), row);
      console.log(JSON.stringify({ contextReuse: item.reuse, qualified, seconds: row.seconds, tokens: row.tokens.total, turns: row.turns, tools: row.tools, procedureReads: row.procedureReads, externalTests: row.externalTests, artifacts: row.artifacts }));
    } finally { store.close(); }
  }
  const result = { home, model, rows, method: 'Pareja diagnóstica; resultados observados, sin ahorro general demostrado.',
    observedTokenDifference: rows.every(r => Number.isFinite(r.tokens.total)) ? rows[1].tokens.total - rows[0].tokens.total : null,
    procedureReadDifference: rows[1].procedureReads - rows[0].procedureReads };
  await json(path.join(home, 'summary.json'), result);
  console.log(JSON.stringify({ evidence: path.join(home, 'summary.json'), observedTokenDifference: result.observedTokenDifference, procedureReadDifference: result.procedureReadDifference }, null, 2));
  if (rows.some(r => !r.qualified)) process.exitCode = 1;
} finally { process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); }
