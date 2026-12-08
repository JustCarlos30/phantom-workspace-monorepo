import { mkdir, writeFile, readFile, realpath, lstat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { workspaceRoot, snapshot, hash } from './workspace.mjs';
import { writeTaskPatch } from './evidence.mjs';
import { judgePolicy, laneFor } from './policy.mjs';
import { processTracker } from './managed-process.mjs';
import { check, checkTiming, measuredCheck } from './checks.mjs';
import { sharedCheckout } from './git-guard.mjs';

const save = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
const inside = (root, file) => { const rel = path.relative(root, file); return rel === '' || rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel); };
const git = (cwd, args, encoding = 'utf8') => execFileSync('git', ['--no-optional-locks', '--literal-pathspecs', ...args], { cwd, encoding, maxBuffer: 50 * 1024 * 1024 });
const list = text => text.split('\0').filter(Boolean);

// Archivos de HEAD con modo y blob, sin seguir enlaces.
function headEntries(root, files) {
  const entries = {};
  if (!files.length) return entries;
  for (const line of list(git(root, ['ls-tree', '-z', 'HEAD', '--', ...files]))) {
    const [meta, file] = [line.slice(0, line.indexOf('\t')), line.slice(line.indexOf('\t') + 1)];
    const [mode, type, blob] = meta.split(' ');
    if (type === 'blob') entries[file] = { mode, blob };
  }
  return entries;
}

export function liveChanges(root) {
  try { git(root, ['rev-parse', '--verify', '--quiet', 'HEAD']); }
  catch { throw new Error('El registro live requiere un commit HEAD'); }
  return [...new Set([...list(git(root, ['diff', '--name-only', '--no-renames', '-z', 'HEAD'])), ...list(git(root, ['ls-files', '--others', '--exclude-standard', '-z']))])].sort();
}

export async function registerLive(store, { goal, workspace, artifacts, signal, classification, judge } = {}) {
  const root = await workspaceRoot(workspace), policy = await judgePolicy(root);
  const changed = liveChanges(root);
  if (!changed.length) throw new Error('No hay cambios respecto a HEAD que registrar');
  if (changed.length > 1 && sharedCheckout(root)) throw new Error(`El registro live en main admite un solo archivo; trabaja en tu propio worktree (git worktree add) y fusiona a main: ${changed.join(', ')}`);
  const head = headEntries(root, changed);
  const judged = ['medium', 'high'].includes(classification?.risk);
  if (judged && (!judge?.model || !judge.requirements?.length || !judge.checks?.length)) throw new Error('El registro live de riesgo medio o alto requiere al menos un check, un requisito y un modelo');
  const lowRequested = classification?.risk === 'low', lowRisk = lowRequested && policy.live?.lowRisk === true;
  const routed = laneFor(policy, changed, { risk: lowRequested ? 'low' : undefined }), refused = [];
  for (const file of changed) {
    let link = head[file]?.mode === '120000';
    try { link ||= (await lstat(path.join(root, file))).isSymbolicLink(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (judged ? routed.files.judge.includes(file) && classification.risk !== 'high' : !routed.files.live.includes(file)) refused.push(`${file} (${routed.files.judge.includes(file) ? 'judgeRequired' : 'fuera de live.paths'}${judged ? '; exige --risk high' : ''})`);
    else if (link) refused.push(`${file} (enlace simbólico)`);
    else if (file.split('/').some(part => ['AGENTS.md', 'phantom.policy.json', 'phantom.models.json'].includes(part))) refused.push(`${file} (archivo protegido)`);
  }
  if (refused.length) {
    const next = judged ? 'AGENTS.md, phantom.policy.json, phantom.models.json y enlaces simbólicos nunca se registran con live; judgeRequired exige --risk high.' : lowRisk ? 'Los archivos judgeRequired, protegidos y enlaces simbólicos nunca se registran con live: usa una tarea direct con judge.'
      : lowRequested ? 'La política no tiene live.lowRisk: true; actívalo en phantom.policy.json o usa una tarea direct.'
        : 'Añade las rutas a live.paths, usa --risk low con live.lowRisk en la política, o usa una tarea direct.';
    throw new Error(`El registro live no admite: ${refused.join(', ')}. ${next}`);
  }
  if (!artifacts || inside(root, path.resolve(artifacts))) throw new Error('La evidencia debe estar fuera del workspace');
  await mkdir(artifacts, { recursive: true, mode: 0o700 });
  const artifactRoot = await realpath(artifacts);
  if (inside(root, artifactRoot)) throw new Error('La evidencia debe estar fuera del workspace');

  const task = store.create({ goal, lane: 'live', workspace: root, scope: changed, checks: [...(judge?.checks ?? []), ...(policy.live?.checks ?? [])], ...(classification ? { classification } : {}),
    ...(judged ? { model: judge.model, judge: { requirements: judge.requirements } } : {}) }), spec = task.contract;
  const originals = {}, base = { revision: git(root, ['rev-parse', 'HEAD']).trim(), entries: {} };
  for (const file of spec.scope) {
    const entry = head[file];
    if (!entry) { originals[file] = null; continue; }
    const bytes = git(root, ['cat-file', 'blob', entry.blob], 'buffer');
    originals[file] = bytes.toString('base64');
    base.entries[file] = { hash: hash(bytes), mode: parseInt(entry.mode.slice(-3), 8) };
  }
  const run = store.begin(task.id, base, root), directory = path.join(artifactRoot, run.id);
  store.patchRun(run.id, { artifacts: directory });
  const tracker = processTracker(store, run.id, directory), timeout = AbortSignal.timeout(spec.budget.timeoutMs), stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await save(path.join(directory, 'contract.json'), spec); await save(path.join(directory, 'base.json'), base); await save(path.join(directory, 'originals.json'), originals);
    const initial = await snapshot(root);
    if (JSON.stringify(liveChanges(root)) !== JSON.stringify(changed)) throw new Error('El workspace cambió durante la admisión live');
    store.phase(run.id, 'verifying');
    const checks = [], timing = checkTiming(store, root); for (const item of spec.checks) checks.push(await measuredCheck(item, s => check(root, s, stop, tracker), timing));
    stop.throwIfAborted();
    const final = await snapshot(root), stable = final.hash === initial.hash;
    const patch = await writeTaskPatch(path.join(directory, 'revision-0'), root, spec, originals, base, final);
    const proof = { stage: 'live', workspace: root, passed: stable && checks.every(c => c.passed), stable, snapshot: final.hash, revision: base.revision, changed, checks, patch, modelsCalled: judged ? 1 : 0 };
    const file = path.join(directory, 'verification-0.json'); await save(file, proof); store.evidence(run.id, { ...proof, file });
    if (!stable) throw new Error('El workspace cambió durante los checks live');
    const failed = checks.filter(c => !c.passed).map(c => c.name);
    if (failed.length) throw new Error(`Checks live fallidos: ${failed.join(', ')}`);
    let summary = 'Cambio live registrado; cero llamadas al modelo.';
    if (judged) {
      const { judgeItems, parseVerdict, runJudge, verificationSummary } = await import('./judge.mjs');
      const items = judgeItems(spec, changed), verification = verificationSummary({ root, snapshot: final.hash, checks });
      const text = await readFile(patch, 'utf8'), truncated = text.length > 60000, model = spec.model;
      store.event(task.id, run.id, 'judge.started', { model, items: items.map(item => item.id), snapshot: final.hash });
      let result;
      try {
        result = await (judge.run ?? runJudge)({ root, spec, items, changed, patch: text.slice(0, 60000), truncated, verification,
          model, variant: judge.variant, provider: judge.provider, binary: judge.binary, env: judge.env, signal: stop, tracker, store, runId: run.id });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(message.startsWith('judge_') ? message : `judge_failed: ${message}`);
      }
      const verdict = parseVerdict(JSON.stringify({ verdicts: result?.verdicts, summary: result?.summary }), items);
      if ((await snapshot(root)).hash !== final.hash) throw new Error('judge_modified_workspace: El workspace cambió después de verificar');
      const jfile = path.join(directory, 'judge.json');
      await save(jfile, { passed: verdict.passed, snapshot: final.hash, model, items, verdicts: verdict.verdicts, summary: verdict.summary, usage: result.usage ?? null, sessionId: result.sessionId ?? null });
      store.patchRun(run.id, { judge: { passed: verdict.passed, snapshot: final.hash, model, sessionId: result.sessionId ?? null, verdicts: verdict.verdicts, summary: verdict.summary, usage: result.usage ?? null, file: jfile } });
      const unmet = verdict.verdicts.filter(v => v.status !== 'met').map(v => v.id);
      store.event(task.id, run.id, 'judge.verdict', { passed: verdict.passed, snapshot: final.hash, unmet });
      if (!verdict.passed) throw new Error(`judge_rejected: requisitos sin acreditar: ${unmet.join(', ')}`);
      summary = verdict.summary || 'Cambio live registrado; checks y judge pasaron.';
    }
    if ((await snapshot(root)).hash !== final.hash) throw new Error('Evidencia obsoleta tras verificar');
    return store.finish(run.id, 'completed', judged ? 'Cambio live registrado con checks y judge' : 'Cambio live registrado sin llamar al modelo', { snapshot: final.hash, changed, artifacts: directory, summary });
  } catch (error) { return store.finish(run.id, signal?.aborted ? 'cancelled' : 'blocked', error.message, { artifacts: directory }); }
}
