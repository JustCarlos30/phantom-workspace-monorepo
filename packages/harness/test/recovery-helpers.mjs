import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const workerFile = fileURLToPath(new URL('./recovery-worker.mjs', import.meta.url));
export function worker(t, options) {
  const child = fork(workerFile, [JSON.stringify(options)], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  let stderr = ''; child.stderr.on('data', c => { stderr += c; }); child.stdout.resume();
  const exited = new Promise(resolve => child.once('exit', resolve));
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited; });
  const ready = new Promise((resolve, reject) => { child.once('message', resolve); child.once('error', reject); child.once('exit', () => reject(new Error(`Worker ended: ${stderr}`))); });
  return { child, exited, ready };
}

export async function waitFor(probe, timeoutMs = 10000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) { const value = await probe(); if (value) return value; await delay(20); }
  throw new Error('La condición del fixture no llegó a tiempo');
}
