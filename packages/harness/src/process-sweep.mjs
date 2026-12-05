import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { processIdentity, processStatus } from './process-identity.mjs';
import { instanceDirectory } from './managed-process.mjs';
import { scopeSupport, listScopes, stopScope, parseOwner, instanceId } from './process-scope.mjs';

// Barrido de huérfanos (ADR 0010 §2): solo toca procesos y scopes con la marca de esta instancia cuyo
// controlador ya no existe, o cuyo intento terminó y registró el proceso como cerrado. El criterio de
// controlador es el mismo de recover (processStatus del owner); nunca se señala un PID cuya identidad cambió.
const live = ['running', 'verifying', 'recovering'];

function ancestors() {
  const seen = new Set();
  for (let pid = process.pid; pid > 1 && !seen.has(pid);) {
    seen.add(pid);
    try { const stat = readFileSync(`/proc/${pid}/stat`, 'utf8'); pid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]); } catch { break; }
  }
  return seen;
}

export function markedProcesses(dataDir) {
  if (process.platform !== 'linux') return [];
  const own = ancestors(), found = [], prefix = 'PHANTOM_OWNER=';
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name) || own.has(Number(name))) continue;
    try {
      const marker = readFileSync(`/proc/${name}/environ`, 'utf8').split('\0').find(v => v.startsWith(prefix));
      const owner = marker && parseOwner(marker.slice(prefix.length));
      if (!owner || owner.dataDir !== dataDir) continue;
      const identity = processIdentity(Number(name));
      if (['Z', 'X'].includes(identity.state)) continue;
      found.push({ pid: identity.pid, identity, ...owner, command: readFileSync(`/proc/${name}/cmdline`, 'utf8').split('\0').filter(Boolean).join(' ').slice(0, 200) });
    } catch (error) { if (!['ENOENT', 'ESRCH', 'EACCES', 'EPERM'].includes(error.code)) throw error; }
  }
  return found;
}

export function orphanVerdict(store, runId, processId) {
  let run;
  try { run = store.run(runId); } catch { return { orphan: true, reason: 'Intento inexistente en el store' }; }
  const owner = processStatus(run.owner);
  if (['gone', 'reused'].includes(owner.status)) return { orphan: true, reason: `Controlador terminado (intento ${run.status})` };
  if (owner.status !== 'alive') return { orphan: false, reason: `Controlador no identificable: ${owner.reason ?? owner.status}` };
  const record = (run.processes ?? []).find(p => p.id === processId);
  if (!live.includes(run.status) && (!record || record.state === 'exited')) return { orphan: true, reason: `Intento ${run.status} con procesos residuales` };
  return { orphan: false, reason: 'Controlador activo' };
}

const signal = (pid, name) => { try { process.kill(pid, name); return true; } catch (error) { if (error.code === 'ESRCH') return false; throw error; } };
const alive = entry => processStatus(entry.identity).status === 'alive';

export async function sweepOrphans(store, { dataDir, dryRun = false, runIds, graceMs = 1500, support, scopes: scopeOps = {} } = {}) {
  dataDir = path.resolve(dataDir ?? instanceDirectory(store));
  const only = runIds && new Set(runIds), verdicts = new Map();
  const judge = (runId, processId) => {
    const key = `${runId}\0${processId}`;
    if (!verdicts.has(key)) verdicts.set(key, only && !only.has(runId) ? { orphan: false, reason: 'Fuera del alcance pedido' } : orphanVerdict(store, runId, processId));
    return verdicts.get(key);
  };
  support ??= scopeSupport();
  const result = { dataDir, instance: instanceId(dataDir), dryRun, scopes: support.available ? 'systemd' : support.reason, orphans: [], kept: [], terminated: [], survivors: [], errors: [] };
  let units = [];
  if (support.available) try { units = (scopeOps.list ?? listScopes)(dataDir); } catch (error) { result.errors.push(error.message); }
  for (const unit of units) {
    const verdict = unit.runId && unit.processId ? judge(unit.runId, unit.processId) : { orphan: false, reason: 'Scope sin intento declarado' };
    (verdict.orphan ? result.orphans : result.kept).push({ type: 'unit', unit: unit.unit, runId: unit.runId, processId: unit.processId, reason: verdict.reason });
  }
  const processes = markedProcesses(dataDir);
  for (const entry of processes) {
    const verdict = judge(entry.runId, entry.processId), row = { type: 'process', pid: entry.pid, runId: entry.runId, processId: entry.processId, command: entry.command, reason: verdict.reason };
    (verdict.orphan ? result.orphans : result.kept).push(row);
  }
  if (dryRun || !result.orphans.length) return result;
  // Primero los scopes (alcanzan lo que escapó con setsid), después TERM→KILL por PID con identidad verificada.
  for (const row of result.orphans.filter(r => r.type === 'unit')) ((scopeOps.stop ?? stopScope)(row.unit) ? result.terminated : result.survivors).push(row);
  const targets = processes.filter(e => judge(e.runId, e.processId).orphan);
  const leader = e => e.identity.group === e.pid && e.identity.session === e.pid;
  for (const entry of targets) if (alive(entry)) { if (leader(entry)) signal(-entry.pid, 'SIGTERM'); signal(entry.pid, 'SIGTERM'); }
  for (const until = Date.now() + graceMs; targets.some(alive) && Date.now() < until;) await delay(50);
  for (const entry of targets) if (alive(entry)) { if (leader(entry)) signal(-entry.pid, 'SIGKILL'); signal(entry.pid, 'SIGKILL'); }
  await delay(50);
  for (const entry of targets) {
    const row = result.orphans.find(r => r.type === 'process' && r.pid === entry.pid);
    (alive(entry) ? result.survivors : result.terminated).push(row);
  }
  return result;
}
