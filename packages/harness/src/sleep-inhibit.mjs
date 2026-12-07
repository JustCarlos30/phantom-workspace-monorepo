import { stopProcess, spawnOwned } from './managed-process.mjs';
import { MAX_INHIBIT_MS } from './quota-queue.mjs';
import { zonedTimestamp } from './run-blockers.mjs';

// The queue owner calls release when it has no inhibiting waits. Status reports the child lifecycle.
const spawnInhibitor = (command, args, options) => spawnOwned('workspace', command, args, options);
export function createSleepInhibitor({ spawn = spawnInhibitor, now = Date.now } = {}) {
  let episodeStart, requested, running, failure, expired;

  function status() {
    const state = failure ? 'unavailable' : running?.stopping ? 'stopping' : running ? (running.started ? 'holding' : 'starting') : expired ? 'expired' : 'idle';
    return { state, ...(requested && { deadline: new Date(requested.deadline).toISOString(), reason: requested.reason }), ...(failure && { error: failure }) };
  }

  function start() {
    if (!requested || running) return;
    const at = now();
    const seconds = Math.floor(Math.min(requested.deadline - at, MAX_INHIBIT_MS) / 1000);
    if (!(seconds > 0)) { expired = true; return; }
    try {
      const child = spawn('systemd-inhibit', ['--what=sleep:idle', '--mode=block', 'sleep', String(seconds)], { detached: true, stdio: 'ignore' });
      const job = running = { child, until: at + seconds * 1000, deadline: requested.deadline };
      const timer = setTimeout(() => {
        if (running !== job || job.stopping) return;
        job.expiring = expired = true;
        stop();
      }, Math.min(requested.deadline - at, MAX_INHIBIT_MS)).unref();
      child.once('spawn', () => { job.started = true; });
      child.on('error', error => {
        if (running !== job) return;
        if (!job.started) { clearTimeout(timer); running = undefined; }
        failure = error.code ?? error.message;
      });
      child.once('exit', (code, signal) => {
        clearTimeout(timer);
        if (running !== job) return;
        running = undefined;
        if (job.stopping) {
          failure = undefined;
          if (!job.expiring || requested?.deadline !== job.deadline) start();
        }
        else if (code === 0 && !signal && now() >= job.until) expired = true;
        else failure = `systemd-inhibit exited (${signal ?? code})`;
      });
    } catch (error) { running = undefined; failure = error.code ?? error.message; }
  }

  function stop() {
    if (!running || running.stopping) return;
    running.stopping = true;
    try {
      if (spawn === spawnInhibitor) stopProcess(running.child, 'SIGKILL');
      else running.child.kill('SIGKILL');
    } catch (error) { running.stopping = false; failure = error.code ?? error.message; }
  }

  return {
    hold(deadline, reason) {
      const target = typeof deadline === 'number' ? deadline : zonedTimestamp(deadline);
      const at = now();
      if (!Number.isFinite(new Date(target).getTime()) || !Number.isFinite(new Date(at + MAX_INHIBIT_MS).getTime())) throw new TypeError('Invalid sleep inhibitor deadline or clock');
      if (target <= at && episodeStart === undefined) return status();
      episodeStart ??= at;
      requested = { deadline: Math.min(target, episodeStart + MAX_INHIBIT_MS), reason };
      failure = undefined;
      expired = false;
      if (running && (running.deadline !== requested.deadline || requested.deadline <= at)) stop();
      start();
      return status();
    },
    release() {
      requested = episodeStart = failure = expired = undefined;
      stop();
      return status();
    },
    status,
  };
}
