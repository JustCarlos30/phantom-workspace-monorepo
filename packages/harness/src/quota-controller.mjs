import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { contract, lintContract } from './contract.mjs';
import { enginePolicy } from './policy.mjs';
import { assertNoLinkChanges, boundedPath, changes, hash, projectIdentity, snapshot } from './workspace.mjs';
import { createQuotaQueue, decideRoute, MAX_INHIBIT_MS } from './quota-queue.mjs';
import { zonedTimestamp } from './run-blockers.mjs';
import { createSleepInhibitor } from './sleep-inhibit.mjs';
import { processTracker, trackedCommand } from './managed-process.mjs';
import { executionRoute } from './engine-rules.mjs';

// executionRoute vive en engine-rules.mjs (puro): model-routing lo importa sin cerrar el ciclo con contract.mjs.
export { executionRoute };

const clients = ['opencode', 'claude-code'];
const iso = at => new Date(at).toISOString();
const backoff = attempt => Math.min(300_000, 5_000 * 2 ** Math.min(attempt, 6));
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const key = ({ client, model }) => `${client}:${model}`;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);


function limits(value) {
  if (!record(value) || !record(value.providers) || !Array.isArray(value.enabledEngines) ||
      value.enabledEngines.some(client => !clients.includes(client)) || !record(value.equivalents ?? {})) throw new Error('quota_limits_invalid');
  for (const info of Object.values(value.providers)) {
    if (!record(info) || typeof info.available !== 'boolean' || typeof info.status !== 'string' || !Array.isArray(info.windows) ||
        info.windows.some(w => !record(w) || !Number.isFinite(w.percent) || w.percent < 0 ||
          (w.resetsAt != null && !Number.isFinite(zonedTimestamp(w.resetsAt))))) throw new Error('quota_limits_invalid: providers');
  }
  for (const [from, targets] of Object.entries(value.equivalents ?? {})) {
    const source = executionRoute(from.slice(from.indexOf(':') + 1));
    if (!source || key(source) !== from || !Array.isArray(targets) || targets.some(target => {
      const route = executionRoute(target?.model);
      return !route || route.client !== target.client;
    })) throw new Error('quota_limits_invalid: equivalents');
  }
  return value;
}

const healthy = info => info?.available === true && ['ok', 'healthy', 'available'].includes(info.status) &&
  info.windows.length > 0 && info.windows.every(window => window.percent < 100);
const allowed = (route, config, policy) => route && config.enabledEngines.includes(route.client) && policy.includes(route.model.split('/')[0]);

function stateFile(store) {
  if (store.file === ':memory:') throw new Error('La recuperación de cuota requiere estado durable');
  return path.resolve(path.dirname(store.file), 'quota-queue.json');
}

export function assertQuotaDataOutside(store, root) {
  const relative = path.relative(root, realpathSync(path.dirname(store.file)));
  if (relative === '' || relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) {
    throw new Error('El estado de cuota debe guardarse fuera del workspace ejecutado');
  }
}

export function quotaStatus(store) {
  return store.file === ':memory:' ? [] : createQuotaQueue({ file: stateFile(store) }).list();
}

export function remaining(run) {
  const budget = { ...run.contract.budget };
  budget.timeoutMs -= Math.max(1, Math.ceil(run.timings?.totalMs ?? 0), Date.parse(run.endedAt) - Date.parse(run.startedAt));
  budget.maxTurns -= Math.max(1, run.turns);
  budget.maxTools -= run.tools;
  // En un peldaño escalado el margen es el del peldaño (roundsPerStep), no el maxRepairs inicial: se descuentan
  // sus rondas ya hechas y el sucesor empieza en ese peldaño (ladder recortada, ver successorContract).
  if (run.result.quota.rung > 0) budget.maxRepairs = run.contract.escalation.roundsPerStep - 1;
  budget.maxRepairs -= run.result.quota.repairs;
  if (budget.maxTokens !== undefined) budget.maxTokens -= run.tokensSpent ?? Infinity;
  if (Object.entries(budget).some(([field, value]) => !Number.isSafeInteger(value) || value < (field === 'maxRepairs' ? 0 : 1))) {
    throw new Error('quota_budget_exhausted_or_unmeasurable');
  }
  return budget;
}

// El intento de inferencia ya terminó. Su checkpoint tiene recibos propios y
// eventos, sin reabrir ni modificar el run histórico. El guardián conserva la
// marca de dueño, el scope y la limpieza también si muere el controlador.
function checkpointTracker(store, source) {
  const audit = (type, data) => store.event(source.taskId, source.id, `quota.process_${type}`, data);
  return processTracker({ file: store.file,
    reserveProcess(runId, kind, directory) {
      const id = `process_${randomUUID()}`;
      const record = { protocol: 1, id, nonce: randomUUID(), kind, journal: path.join(directory, `${id}.json`) };
      audit('reserved', record);
      return record;
    },
    processPrepared(_runId, id, identity) { audit('prepared', { id, identity }); },
    processAuthorized(_runId, id) { audit('authorized', { id }); },
    processExited(_runId, id, outcome) { audit('exited', { id, ...outcome }); },
  }, source.id, path.join(path.dirname(store.file), 'quota-processes', source.id));
}

async function wip(root, before, files, tracker, signal) {
  if (['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY'].some(key => process.env[key] !== undefined)) {
    throw new Error('quota_wip_git_environment');
  }
  const git = (...args) => execFileSync('git', ['--literal-pathspecs', ...args], {
    cwd: root, encoding: 'utf8', timeout: 30_000, maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const marker of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer']) {
    // --git-path también resuelve los marcadores privados de un worktree.
    if (existsSync(path.resolve(root, git('rev-parse', '--git-path', marker).trim()))) throw new Error('quota_wip_git_operation_pending');
  }
  if (git('status', '--porcelain=v1', '-z') !== before.status || git('rev-parse', 'HEAD').trim() !== before.revision ||
      git('ls-files', '--stage', '-z') !== before.index || git('diff', '--cached', '--name-only', '-z')) throw new Error('quota_wip_stale');
  const newFiles = files.filter(file => !git('ls-files', '-z', '--', file));
  if (newFiles.length) git('add', '--intent-to-add', '--', ...newFiles);
  await trackedCommand(tracker, { command: 'git', args: ['--literal-pathspecs', 'commit', '--only', '-m', 'Phantom WIP: quota reroute', '--', ...files],
    cwd: root, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, signal, timeoutMs: 30_000 });
  const revision = git('rev-parse', 'HEAD').trim();
  if (git('rev-list', '--parents', '-n', '1', revision).trim() !== `${revision} ${before.revision}` ||
      !same(git('diff-tree', '--no-commit-id', '--name-only', '--no-renames', '-r', '-z', revision).split('\0').filter(Boolean).sort(), files)) {
    throw new Error('quota_wip_unexpected_commit');
  }
  return revision;
}

// Contrato sucesor por cuota. Sin escalation, el de siempre. Con escalation continúa en el peldaño alcanzado:
// la escalera se recorta desde ese peldaño hacia arriba y maxSteps descuenta las subidas ya hechas. Si el
// destino es otro modelo (reroute), la escalera deja de ser coherente con model y se retira.
// Las variantes son de cada motor (los esfuerzos de Claude Code no existen en un modelo de OpenRouter): al cambiar de
// motor la variante se retira y el modelo nuevo usa la suya.
const claudeSide = model => typeof model === 'string' && model.startsWith('claude-code/');
const sameEngine = (a, b) => claudeSide(a) === claudeSide(b);

export function successorContract(source, to, budget) {
  const { escalation, variant: _variant, ...rest } = source.contract;
  if (!escalation) {
    const kept = source.requestedVariant ?? source.contract.variant;
    return { ...rest, model: to.model, budget, ...(kept && sameEngine(source.contract.model, to.model) ? { variant: kept } : {}) };
  }
  const { rung = 0, escalations = 0 } = source.result.quota, step = escalation.ladder[rung];
  if (!step) throw new Error('quota_rung_invalid');
  const variant = step.variant && sameEngine(step.model, to.model) ? { variant: step.variant } : {};
  if (to.model !== step.model) return { ...rest, model: to.model, budget, ...variant };
  const ladder = escalation.ladder.slice(rung);
  return { ...rest, model: to.model, budget, ...variant,
    escalation: { ...escalation, ladder, maxSteps: Math.max(0, Math.min(escalation.maxSteps - escalations, ladder.length - 1)) } };
}

export function createQuotaController(store, { readLimits, now = Date.now, sleep = delay, inhibitor = createSleepInhibitor({ now }), signal, assertPolicy } = {}) {
  if (typeof readLimits !== 'function') throw new Error('Se requiere quota.readLimits');
  const file = stateFile(store), queue = createQuotaQueue({ file, now });
  const events = id => store.events(id);
  const closed = (id, runId) => events(id).findLast(e => e.type === 'quota.closed' && (!runId || e.run_id === runId));
  const activeLease = root => store.db.prepare('SELECT run_id FROM leases WHERE workspace=?').get(root);

  function journal(entry, state, { to = null, nextTaskId, notBefore = null } = {}) {
    const payload = { state, taskId: entry.sourceTaskId, from: entry.from, to, notBefore, ...(nextTaskId && { nextTaskId }), attempt: entry.attempt };
    if (!events(entry.sourceTaskId).some(e => e.type === 'quota.queue' && e.run_id === entry.runId && same(e.data, payload))) {
      store.event(entry.sourceTaskId, entry.runId, 'quota.queue', payload);
    }
  }

  function stop(entry, task, reason) {
    const previous = closed(entry.taskId, entry.originRunId);
    if (!previous) store.event(entry.taskId, entry.originRunId, 'quota.closed', { taskId: task.id, status: task.status, reason });
    if ((previous?.data.status ?? task.status) === 'completed') queue.complete(entry.taskId);
    else queue.enqueue({ ...entry, phase: 'halted', reason, finalTaskId: task.id });
    return task;
  }

  function blocked(entry, task, run) {
    return queue.enqueue({ ...entry, sourceTaskId: task.id, runId: run.id, from: run.result.quota.route,
      phase: 'blocked', notBefore: iso(now()), probeAt: null, waiting: false, attempt: entry.attempt + 1 });
  }

  function discover(taskId) {
    const entry = queue.list().find(entry => entry.taskId === taskId);
    if (entry) return entry;
    const task = store.task(taskId), run = task.latestRun && store.run(task.latestRun);
    if (task.status !== 'blocked' || run?.result?.quota?.rootTaskId !== taskId || closed(taskId, run.id)) return null;
    return blocked({ taskId, originRunId: run.id, queuedAt: now(), reroutes: 0, visited: [], attempt: -1 }, task, run);
  }

  function checkSource(entry, source, origin, runId) {
    const root = store.task(entry.taskId), current = store.task(source.taskId);
    if (root.status !== 'blocked' || root.latestRun !== origin.id || root.contractRevision !== origin.contractRevision ||
        current.status !== 'blocked' || current.latestRun !== source.id || current.contractRevision !== source.contractRevision ||
        source.status !== 'failed' || source.result?.quota?.rootTaskId !== root.id || current.admission) throw new Error('quota_authority_changed');
    const project = projectIdentity(source.workspace);
    assertQuotaDataOutside(store, project.root);
    const lease = activeLease(project.root);
    if (project.id !== root.project.id || (lease?.run_id ?? null) !== (runId ?? null)) throw new Error('quota_workspace_lease_or_identity');
    return project.root;
  }

  async function assertRoute(root, from, route, rerouted, judgeRoute) {
    const config = limits(await readLimits());
    const policy = await enginePolicy(root);
    if (!allowed(route, config, policy) || judgeRoute && !allowed(judgeRoute, config, policy)) throw new Error('quota_engine_not_enabled');
    if (rerouted && !config.equivalents?.[key(from)]?.some(candidate => key(candidate) === key(route))) throw new Error('quota_equivalence_revoked');
    if (!healthy(config.providers[route.client])) throw new Error('quota_target_no_longer_available');
  }

  async function advance(entry, runAttempt) {
    const origin = store.run(entry.originRunId), source = store.run(entry.runId);
    let task = store.task(source.taskId);
    const reservation = events(entry.taskId).findLast(e => e.type === 'quota.dispatch' && e.data.sourceRunId === source.id)?.data;
    let dispatching = false;
    try {
      signal?.throwIfAborted();
      if (entry.waiting) journal(entry, 'waiting', { notBefore: entry.notBefore });
      if (reservation) {
        task = store.task(reservation.taskId);
        if (reservation.reroutes !== entry.reroutes) entry = queue.enqueue({ ...entry, ...reservation.progress });
        if (reservation.rerouted) journal(entry, 'rerouted', { to: reservation.to, nextTaskId: task.id });
        if (task.latestRun) {
          journal(entry, 'resumed', { to: reservation.to, nextTaskId: task.id });
          const run = store.run(task.latestRun);
          if (task.status === 'blocked' && run.result?.quota?.rootTaskId === entry.taskId) return blocked(entry, task, run);
          return stop(entry, task, `quota_attempt_${task.status}`);
        }
        if (task.status !== 'ready' || task.contractRevision !== 1 || task.admission) return stop(entry, task, 'quota_successor_changed');
      } else if (entry.phase === 'checkpoint') return stop(entry, task, 'quota_wip_interrupted');

      const root = checkSource(entry, source, origin);
      await assertPolicy?.(root, source.contract.scope, origin.policyStamp);
      const current = await snapshot(root);
      const expectedHash = reservation?.hash ?? source.result.quota.snapshot;
      if (current.hash !== expectedHash) throw new Error('quota_workspace_changed');
      const budget = remaining(source);
      const judgeModel = origin.contract.judge && (origin.contract.judge.model ?? origin.result.quota.route.model);
      const judgeRoute = judgeModel ? executionRoute(judgeModel) : null;
      if (judgeModel && !judgeRoute) throw new Error('quota_judge_route_invalid');
      const judgeVariant = origin.contract.judge?.variant ?? (!origin.contract.judge?.model ? origin.requestedVariant : undefined);

      let config;
      try { config = limits(await readLimits()); }
      catch { config = null; }
      const policy = await enginePolicy(root);
      if (config && judgeRoute && !allowed(judgeRoute, config, policy)) throw new Error('quota_engine_not_enabled');
      const providers = config?.providers ?? {};
      const equivalents = config?.equivalents ?? {};
      const candidates = (Object.hasOwn(equivalents, key(entry.from)) ? equivalents[key(entry.from)] : [])
        .filter(route => allowed(route, config, policy) && healthy(providers[route.client]));
      const decision = decideRoute({ task: { ...entry.from, visited: entry.visited }, blocker: source.result.quota.blocker,
        providers, equivalents: { [key(entry.from)]: candidates }, reroutes: entry.reroutes,
        enabledEngines: config?.enabledEngines ?? [], now: now() });
      const rerouted = reservation?.rerouted ?? (decision.action === 'reroute');
      const to = reservation?.to ?? (rerouted ? decision.to : entry.from);
      if (config && !allowed(to, config, policy)) throw new Error('quota_engine_not_enabled');
      if (config && reservation?.rerouted && !equivalents[key(entry.from)]?.some(route => key(route) === key(to))) throw new Error('quota_equivalence_revoked');
      const probe = zonedTimestamp(entry.probeAt);
      const due = decision.action === 'wait' ? zonedTimestamp(decision.notBefore) : -Infinity;
      const ready = config && healthy(providers[to.client]) && (rerouted || ((entry.waiting || reservation) &&
        due <= now() && (!Number.isFinite(probe) || probe <= now())));
      if (!ready) {
        const existing = zonedTimestamp(entry.notBefore);
        const at = now();
        const newProbe = !entry.waiting || existing <= at || !Number.isFinite(probe);
        const retries = (entry.retries ?? 0) + Number(newProbe);
        const probeAt = newProbe ? at + backoff(retries - 1) : probe;
        const notBefore = iso(Math.max(probeAt, due));
        if (!entry.waiting || entry.notBefore !== notBefore) {
          entry = queue.enqueue({ ...entry, waiting: true, notBefore, retries, probeAt: iso(probeAt) });
          journal(entry, 'waiting', { notBefore });
        }
        return null;
      }

      const [baseline, originals] = await Promise.all(['baseline-checks.json', 'originals.json'].map(async name => {
        const bytes = await readFile(path.join(origin.result.artifacts, name));
        if (hash(bytes) !== origin.result.quota.evidence[name]) throw new Error('quota_origin_evidence_changed');
        return JSON.parse(bytes);
      }));
      let target = reservation;
      if (!target) {
        const spec = contract(successorContract(source, to, budget));
        const { errors } = await lintContract(spec);
        if (errors.length) throw new Error(`quota_contract_invalid: ${errors.join('; ')}`);
        let hash = current.hash, checkpoint = null;
        const progress = { reroutes: entry.reroutes + Number(rerouted), visited: rerouted ? [...entry.visited, entry.from] : entry.visited };
        if (rerouted) {
          const files = changes(origin.base, current);
          if (origin.base.status || !current.revision || files.some(file => !spec.scope.includes(file))) throw new Error('quota_wip_requires_clean_base_and_scope');
          assertNoLinkChanges(origin.base, current, files);
          for (const file of files) await boundedPath(root, file, { write: true });
          if (files.length) {
            await assertRoute(root, entry.from, to, rerouted, judgeRoute);
            await assertPolicy?.(root, source.contract.scope, origin.policyStamp);
            if ((await snapshot(root)).hash !== current.hash) throw new Error('quota_workspace_changed');
            queue.enqueue({ ...entry, phase: 'checkpoint' });
            signal?.throwIfAborted();
            store.transaction(() => checkSource(entry, source, origin));
            checkpoint = await wip(root, current, files, checkpointTracker(store, source), signal);
            store.transaction(() => checkSource(entry, source, origin));
            const saved = await snapshot(root);
            if (saved.revision !== checkpoint || saved.status || changes(current, saved).length) throw new Error('quota_wip_changed_workspace');
            hash = saved.hash;
          }
        }
        signal?.throwIfAborted();
        target = store.transaction(() => {
          checkSource(entry, source, origin);
          const successor = store.insertTask(spec, { quotaLineage: { rootTaskId: entry.taskId, originRunId: origin.id, sourceRunId: source.id } });
          const data = { taskId: successor.id, sourceRunId: source.id, to, rerouted, hash, checkpoint, reroutes: progress.reroutes, progress };
          store.event(entry.taskId, origin.id, 'quota.dispatch', data);
          return data;
        });
        entry = queue.enqueue({ ...entry, ...progress, phase: 'dispatch', waiting: false });
        task = store.task(target.taskId);
        if (rerouted) journal(entry, 'rerouted', { to, nextTaskId: task.id });
      }

      const authorize = async runId => {
        signal?.throwIfAborted();
        checkSource(entry, source, origin, runId);
        await assertRoute(root, entry.from, to, target.rerouted, judgeRoute);
        checkSource(entry, source, origin, runId);
      };
      await authorize();
      signal?.throwIfAborted();
      dispatching = true;
      const result = await runAttempt(task.id, { rootTaskId: entry.taskId, origin, expectedHash: target.hash, baseline, originals,
        judgeModel, judgeVariant, authorize, route: to, initialRoute: origin.result.quota.route,
        onRun: () => journal(entry, 'resumed', { to, nextTaskId: task.id }) });
      dispatching = false;
      const resumed = result.latestRun && store.run(result.latestRun);
      if (result.status === 'blocked' && resumed?.result?.quota?.rootTaskId === entry.taskId) return blocked(entry, result, resumed);
      return stop(entry, result, `quota_attempt_${result.status}`);
    } catch (error) {
      if (signal?.aborted) return null;
      if (dispatching) throw error;
      return stop(entry, store.task(task.id), error.message);
    }
  }

  async function drive(taskId, runAttempt, initial) {
    const results = new Map();
    let start = initial, holding = false;
    try {
      while (!signal?.aborted) {
        const lock = new DatabaseSync(`${file}.dispatch.sqlite`);
        let busy = false, pending = [];
        try {
          try { lock.exec('BEGIN IMMEDIATE'); }
          catch (error) { if ((error.errcode & 255) !== 5) throw error; busy = true; }
          if (!busy) {
            const ids = taskId ? [taskId] : store.list().filter(task => !task.quotaLineage).map(task => task.id);
            for (const id of ids) {
              let entry = discover(id);
              if (!entry && start && !closed(id)) {
                limits(await readLimits());
                signal?.throwIfAborted();
                const result = await start();
                results.set(id, result);
                entry = discover(id);
              }
              if (entry && entry.phase !== 'halted' && !signal?.aborted) {
                const result = await advance(entry, runAttempt);
                if (result?.id) results.set(id, result);
              }
              if (!results.has(id)) {
                const terminal = closed(id);
                if (terminal) results.set(id, store.task(terminal.data.taskId));
              }
            }
            start = null;
            pending = queue.list().filter(e => e.phase !== 'halted' && (!taskId || e.taskId === taskId));
          }
        } finally { lock.close(); }
        if (!busy && !pending.length) break;
        const at = now();
        const until = Math.max(0, ...pending.filter(e => e.waiting && zonedTimestamp(e.notBefore) > at &&
          zonedTimestamp(e.notBefore) <= e.queuedAt + MAX_INHIBIT_MS).map(e => zonedTimestamp(e.notBefore)));
        if (until > at) { inhibitor.hold(until, 'quota.queue'); holding = true; }
        else if (holding) { inhibitor.release(); holding = false; }
        const next = Math.min(...pending.map(e => Math.max(0, zonedTimestamp(e.notBefore) - at)));
        try { await sleep(busy ? 1000 : Math.min(30_000, Math.max(25, next)), undefined, { signal }); }
        catch (error) { if (!signal?.aborted) throw error; }
      }
    } finally { inhibitor.release(); }
    return taskId ? results.get(taskId) ?? store.task(taskId) : [...results.values()];
  }

  return { run: (taskId, runAttempt, initial) => drive(taskId, runAttempt, initial), drain: runAttempt => drive(null, runAttempt) };
}
