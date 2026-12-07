import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { processStatus, groupMembers } from './process-identity.mjs';
import { scopeSupport, scopeLimits, scopeFor, scopeCommand, scopeMembers, signalScope, resolveExecutable, ownerMarker } from './process-scope.mjs';
import { nodeBinary } from './node-binary.mjs';

const guardianFile = fileURLToPath(new URL('../integrations/process/guardian.mjs', import.meta.url));

export function stopProcess(child, signal = 'SIGTERM') {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  // SIGKILL al grupo no alcanza lo que escapó con setsid; el scope sí. Con TERM el guardián señala el scope por su cuenta.
  if (child.phantomScope && (signal === 'SIGKILL' || !child.phantomManaged)) signalScope(child.phantomScope, signal);
  if (child.phantomManaged && child.connected && signal === 'SIGTERM') {
    child.send({ type: 'stop' }, error => { if (error && child.exitCode === null && child.signalCode === null) try { process.kill(-child.pid, signal); } catch (e) { if (e.code !== 'ESRCH') throw e; } });
  } else try { process.kill(-child.pid, signal); } catch (error) { if (error.code !== 'ESRCH') throw error; }
}

// Directorio de datos de la instancia dueña; un store en memoria nunca coincide con otra instancia.
export const instanceDirectory = store => store.file && store.file !== ':memory:' ? path.dirname(path.resolve(store.file)) : `memory-${process.pid}`;

// cgroups: { probe, limits: { [kind]: { memoryMax, cpuWeight } } } permite inyectar el sondeo y los topes.
export function processTracker(store, runId, directory, { cgroups = {} } = {}) {
  return { async prepare({ kind, command, args = [], cwd, env = process.env, input, signal }) {
    signal?.throwIfAborted();
    const support = scopeSupport({ env, probe: cgroups.probe }), limits = support.available ? scopeLimits(kind, { env, limits: cgroups.limits?.[kind] }) : null;
    const journals = path.join(directory, 'processes'); await mkdir(journals, { recursive: true, mode: 0o700 });
    const record = store.reserveProcess(runId, kind, journals), dataDir = instanceDirectory(store);
    const scope = support.available ? scopeFor({ kind, processId: record.id, runId, dataDir, limits, support }) : null;
    const owned = { ...env, PHANTOM_OWNER: ownerMarker(dataDir, runId, record.id), ...(scope ? { PHANTOM_SCOPE: scope.unit } : {}) };
    const child = spawn(nodeBinary(), [guardianFile], { cwd, env: owned, detached: true, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe', 'ipc'] });
    child.phantomManaged = true; child.phantomScope = scope?.unit;
    let receipt, trackingError, authorized = false;
    const failure = new AbortController();
    child.once('exit', async () => {
      const state = await inspectManaged({ ...record, identity: record.identity });
      if (!state.quiet) { failure.abort(new Error('El guardián terminó con procesos sin resolver')); child.stdout.destroy(); child.stderr.destroy(); child.stdin?.destroy(); }
    });
    const closed = new Promise(resolve => child.once('close', async (code, exitSignal) => {
      try { receipt = JSON.parse(await readFile(record.journal, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') trackingError = error; }
      const state = await inspectManaged(record);
      const error = trackingError?.message ?? receipt?.error ?? (receipt?.background ? 'El comando dejó procesos en segundo plano' : null)
        ?? (!state.quiet ? state.reason ?? 'Grupo activo tras terminar el guardián' : null)
        ?? (kind !== 'engine' && receipt?.reason ? `Comando detenido: ${receipt.reason}` : null)
        ?? (authorized && (!receipt?.authorized || !receipt?.targetExit && !(kind === 'engine' && receipt.state === 'kill_sent' && receipt.reason === 'controller_requested' && state.quiet)) ? 'Falta confirmación del comando ejecutado' : null);
      try { store.processExited(runId, record.id, { code, signal: exitSignal, receipt, error, quiet: state.quiet }); } catch (error) { trackingError = error; }
      resolve({ code, signal: exitSignal, receipt, quiet: state.quiet, error: trackingError?.message ?? error });
    }));
    const abort = () => stopProcess(child);
    signal?.addEventListener('abort', abort, { once: true });
    closed.then(() => signal?.removeEventListener('abort', abort));
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => end(new Error('El guardián no inició')), 5000);
        const end = error => { clearTimeout(timer); child.removeListener('message', ready); child.removeListener('error', fail); child.removeListener('close', exited); error ? reject(error) : resolve(); };
        const ready = message => {
          if (message.type !== 'ready' || message.id !== record.id || message.nonce !== record.nonce) return;
          try { store.processPrepared(runId, record.id, message.identity); record.identity = message.identity; end(); } catch (error) { trackingError = error; end(error); }
        };
        const fail = error => end(error), exited = () => end(new Error('El guardián terminó antes de habilitar el comando'));
        child.on('message', ready); child.once('error', fail); child.once('close', exited);
        child.send({ type: 'prepare', ...record, command, args, cwd, scope, scopeReason: support.reason ?? null }, error => { if (error) end(error); });
      });
      signal?.throwIfAborted();
    } catch (error) { stopProcess(child); await closed; throw error; }
    return { child, closed, record, failureSignal: failure.signal,
      start() {
        signal?.throwIfAborted();
        if (authorized) throw new Error('Comando ya habilitado');
        if (child.exitCode !== null || child.signalCode !== null || !child.connected) throw new Error('El guardián terminó antes de habilitar el comando');
        store.processAuthorized(runId, record.id); authorized = true; record.authorized = true;
        if (input !== undefined) { child.stdin.on('error', () => {}); child.stdin.end(input); }
        child.send({ type: 'start', nonce: record.nonce }, error => { if (error) { trackingError = error; stopProcess(child); } });
      },
    };
  } };
}

export async function inspectManaged(record) {
  let receipt = null;
  try { receipt = JSON.parse(await readFile(record.journal, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') return { quiet: false, reason: `No se pudo leer el recibo: ${error.message}` }; }
  if (receipt && (receipt.id !== record.id || receipt.nonce !== record.nonce || receipt.protocol !== 1)) return { quiet: false, reason: 'Recibo de proceso ajeno o inválido' };
  const identity = record.identity ?? receipt?.guardian;
  if (!identity) return { quiet: !record.authorized && record.protocol === 1, reason: 'Lanzamiento no habilitado', receipt };
  const status = processStatus(identity);
  if (['unknown', 'foreign'].includes(status.status)) return { quiet: false, reason: status.reason, receipt };
  if (status.status === 'alive') return { quiet: false, reason: 'El guardián todavía está activo', receipt };
  if (status.status === 'reused' || status.reason?.includes('Arranque anterior')) return { quiet: true, receipt, identityStatus: status.status };
  try {
    const members = groupMembers(identity), scoped = scopeMembers(receipt?.scope);
    if (scoped.length) return { quiet: false, reason: `El scope ${receipt.scope.unit} conserva procesos`, members, scoped, receipt, identityStatus: status.status };
    return { quiet: members.length === 0, members, receipt, identityStatus: status.status };
  } catch (error) { return { quiet: false, reason: `No se pudo inspeccionar el grupo: ${error.message}`, receipt }; }
}

export async function trackedCommand(tracker, { command, args, cwd, env, input, signal, timeoutMs = 30000 }) {
  const managed = await tracker.prepare({ kind: 'workspace', command, args, cwd, env, input, signal }), child = managed.child;
  let stdout = '', stderr = '', exceeded = false;
  child.stdout.on('data', chunk => { stdout += chunk; if (Buffer.byteLength(stdout) > 20 * 1024 * 1024) { exceeded = true; stopProcess(child); } });
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-20000); });
  const timeout = setTimeout(() => { exceeded = true; stopProcess(child); }, timeoutMs);
  try { managed.start(); const result = await managed.closed; if (result.code !== 0 || result.signal || result.error || exceeded || signal?.aborted) throw new Error(result.error || stderr || 'Comando interrumpido'); return stdout; }
  finally { clearTimeout(timeout); stopProcess(child); await managed.closed; }
}

// Lanzamiento sin guardián (sin store ni intento): mismo scope y tope cuando hay systemd, spawn normal si no.
export function spawnOwned(kind, command, args, options = {}) {
  const env = options.env ?? process.env, support = scopeSupport({ env });
  if (!support.available || !resolveExecutable(command, { env, cwd: options.cwd })) return spawn(command, args, options);
  const scope = scopeFor({ kind, processId: randomUUID(), limits: scopeLimits(kind, { env }), support }), launch = scopeCommand(scope, command, args);
  const child = spawn(launch.command, launch.args, { ...options, env: { ...env, PHANTOM_SCOPE: scope.unit } });
  child.phantomScope = scope.unit;
  return child;
}
