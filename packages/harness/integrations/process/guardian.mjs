import { spawn } from 'node:child_process';
import { writeFileSync, renameSync } from 'node:fs';
import { processIdentity, groupMembers } from '../../src/process-identity.mjs';
import { scopeCommand, scopeMembers, signalScope, resolveExecutable } from '../../src/process-scope.mjs';

// El guardián es líder de un grupo exclusivo. Nunca señala un PID ajeno:
// mantiene vivo su propio PGID hasta drenar hijos o terminar el grupo entero.
const identity = processIdentity();
if (identity.group !== process.pid || identity.session !== process.pid) throw new Error('El guardián requiere un grupo y sesión exclusivos');
let config, target, receipt, scoped = false, stopping = false, finished = false, targetExit, poll, escalation;
const persist = () => {
  if (!config) return;
  writeFileSync(`${config.journal}.tmp`, JSON.stringify(receipt, null, 2) + '\n', { mode: 0o600 }); renameSync(`${config.journal}.tmp`, config.journal);
};
// Con scope, además del grupo cuentan los procesos que escaparon con setsid pero siguen en el cgroup.
const busy = () => groupMembers(identity).some(p => p.pid !== process.pid) || (scoped && scopeMembers(config.scope).length > 0);
const tell = message => { if (process.connected) process.send(message, () => {}); };
const finish = () => {
  if (finished) return;
  if (target && !targetExit) return;
  if (busy()) return;
  finished = true; clearInterval(poll); clearTimeout(escalation);
  receipt = { ...receipt, state: 'exited', quiescent: true, endedAt: new Date().toISOString(), targetExit: targetExit ?? null };
  let code = receipt.error || receipt.background ? 1 : stopping ? 0 : targetExit?.code ?? 1;
  try { persist(); } catch (error) { process.stderr.write(`Phantom process journal: ${error.message}\n`); code = 1; }
  tell({ type: 'finished', receipt });
  process.exitCode = code;
  if (process.connected) process.disconnect();
};
function stop(reason) {
  if (stopping || finished) return;
  stopping = true;
  receipt = { ...receipt, state: 'stopping', reason, stoppingAt: new Date().toISOString() };
  try { persist(); } catch (error) { receipt.error = error.message; }
  // El propio guardián sigue siendo el líder al señalar el grupo.
  process.kill(-process.pid, 'SIGTERM');
  if (scoped) signalScope(config.scope.unit, 'SIGTERM');
  poll = setInterval(finish, 20);
  escalation = setTimeout(() => {
    receipt = { ...receipt, state: 'kill_sent', quiescent: false };
    try { persist(); } catch { /* Se conserva también el registro del controlador. */ }
    // El guardián pertenece a su grupo: el scope se mata antes, porque el KILL del grupo lo termina a él también.
    if (scoped) signalScope(config.scope.unit, 'SIGKILL');
    process.kill(-process.pid, 'SIGKILL');
  }, 1500);
  finish();
}
process.on('SIGTERM', () => stop('signal'));
process.on('SIGINT', () => stop('signal'));
process.on('disconnect', () => { if (!finished) stop('owner_disconnected'); });
process.on('message', message => {
  try {
    if (message.type === 'prepare' && !config) {
      config = message;
      receipt = { protocol: 1, id: config.id, nonce: config.nonce, kind: config.kind, guardian: identity, owner: process.env.PHANTOM_OWNER ?? null,
        scope: config.scope ?? { unit: null, reason: config.scopeReason ?? null }, authorized: false, state: 'waiting', quiescent: false };
      persist(); tell({ type: 'ready', id: config.id, nonce: config.nonce, identity });
    } else if (message.type === 'start' && config && message.nonce === config.nonce && !target && !stopping && !finished) {
      receipt.authorized = true; receipt.state = 'authorized'; persist();
      const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
      scoped = Boolean(config.scope?.unit && resolveExecutable(config.command, { env, cwd: config.cwd }));
      if (config.scope?.unit && !scoped) receipt.scope = { ...config.scope, applied: false, reason: 'Ejecutable no resoluble; se lanza sin scope' };
      const launch = scoped ? scopeCommand(config.scope, config.command, config.args) : { command: config.command, args: config.args };
      target = spawn(launch.command, launch.args, { cwd: config.cwd, env, stdio: ['inherit', 'inherit', 'inherit'], detached: false });
      receipt.targetPid = target.pid ?? null; receipt.state = 'running'; persist();
      tell({ type: 'started', pid: target.pid });
      target.once('error', error => { receipt.error = error.message; targetExit = { code: 1, error: error.message }; stop('launch_error'); });
      target.once('close', (code, signal) => {
        targetExit = { code, signal };
        if (!stopping && busy()) { receipt.background = true; stop('background_processes'); }
        else finish();
      });
    } else if (message.type === 'stop') stop('controller_requested');
  } catch (error) { receipt = { ...receipt, error: error.message }; stop('guardian_error'); }
});
if (!process.connected) stop('owner_missing');
