import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { processStatus, groupMembers } from './process-identity.mjs';

const guardianFile = fileURLToPath(new URL('../integrations/process/guardian.mjs', import.meta.url));

export function stopProcess(child, signal = 'SIGTERM') {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (child.phantomManaged && child.connected && signal === 'SIGTERM') {
    child.send({ type: 'stop' }, error => { if (error && child.exitCode === null && child.signalCode === null) try { process.kill(-child.pid, signal); } catch (e) { if (e.code !== 'ESRCH') throw e; } });
  } else try { process.kill(-child.pid, signal); } catch (error) { if (error.code !== 'ESRCH') throw error; }
}

export function processTracker(store, runId, directory) {
  return { async prepare({ kind, command, args = [], cwd, env = process.env, input, signal }) {
    signal?.throwIfAborted();
    const journals = path.join(directory, 'processes'); await mkdir(journals, { recursive: true, mode: 0o700 });
    const record = store.reserveProcess(runId, kind, journals);
    const child = spawn(process.execPath, [guardianFile], { cwd, env, detached: true, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe', 'ipc'] });
    child.phantomManaged = true;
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
        child.send({ type: 'prepare', ...record, command, args, cwd }, error => { if (error) end(error); });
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
    const members = groupMembers(identity);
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
