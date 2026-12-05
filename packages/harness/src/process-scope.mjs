import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

// Scopes de systemd (ADR 0010 §2): cada árbol lanzado vive en un cgroup propio con MemoryMax y CPUWeight.
// Se envuelve el comando objetivo dentro del guardián; systemd-run --scope registra su PID y hace exec,
// así que el objetivo conserva PID, grupo, sesión, stdio e IPC del guardián. Sin systemd todo sigue igual.
export const scopeDefaults = { check: { memoryMax: '4G', cpuWeight: 50 }, engine: { memoryMax: '3G', cpuWeight: 100 }, workspace: { memoryMax: '1G', cpuWeight: 100 } };
const fallbackLimits = { memoryMax: '2G', cpuWeight: 100 }, slice = 'phantom.slice';
const size = /^(\d+(\.\d+)?[KMGT]?|\d+(\.\d+)?%|infinity)$/i;
let probed;

export function probeScopes({ run = spawnSync } = {}) {
  const result = run('systemd-run', ['--user', '--scope', '--quiet', '--collect', `--slice=${slice}`, '--', 'cat', '/proc/self/cgroup'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] });
  if (result.error || result.status !== 0) return { available: false, reason: result.error?.message ?? (String(result.stderr ?? '').trim() || `systemd-run terminó con ${result.status}`) };
  // cgroup v2: la ruta del slice permite leer los miembros del scope sin llamar a systemctl.
  const line = String(result.stdout).split('\n').find(l => l.startsWith('0::')), parent = line && path.posix.dirname(line.slice(3).trim());
  return { available: true, slice: parent?.endsWith(`/${slice}`) ? path.join('/sys/fs/cgroup', parent) : null };
}

export function scopeSupport({ env = process.env, platform = process.platform, probe } = {}) {
  if (platform !== 'linux') return { available: false, reason: `Sin systemd en ${platform}` };
  if (env.PHANTOM_CGROUPS === '0') return { available: false, reason: 'Desactivado con PHANTOM_CGROUPS=0' };
  // Un Phantom anidado (p. ej. dentro de un check) se queda en el scope que ya lo contiene: tope y parada cubren el árbol entero.
  if (env.PHANTOM_SCOPE) return { available: false, reason: `Dentro del scope ${env.PHANTOM_SCOPE}`, nested: env.PHANTOM_SCOPE };
  if (!env.XDG_RUNTIME_DIR && !env.DBUS_SESSION_BUS_ADDRESS) return { available: false, reason: 'Sin sesión de usuario de systemd' };
  return probe ? probe() : probed ??= probeScopes();
}

export function scopeLimits(kind, { env = process.env, limits = {} } = {}) {
  const key = kind.toUpperCase().replace(/[^A-Z0-9]/g, '_'), base = scopeDefaults[kind] ?? fallbackLimits;
  const memoryMax = String(limits.memoryMax ?? env[`PHANTOM_MEMORY_MAX_${key}`] ?? env.PHANTOM_MEMORY_MAX ?? base.memoryMax);
  const cpuWeight = Number(limits.cpuWeight ?? env[`PHANTOM_CPU_WEIGHT_${key}`] ?? env.PHANTOM_CPU_WEIGHT ?? base.cpuWeight);
  if (!size.test(memoryMax)) throw new Error(`MemoryMax inválido para ${kind}: ${memoryMax}`);
  if (!Number.isInteger(cpuWeight) || cpuWeight < 1 || cpuWeight > 10000) throw new Error(`CPUWeight inválido para ${kind}: ${cpuWeight}`);
  return { memoryMax, cpuWeight };
}

export const instanceId = dataDir => createHash('sha256').update(path.resolve(dataDir)).digest('hex').slice(0, 12);
export const unitPrefix = dataDir => `phantom-${instanceId(dataDir)}-`;
const clean = value => String(value).replace(/[^A-Za-z0-9:_.-]/g, '_');

// La marca de dueño viaja en el entorno de todo el árbol; la ruta de datos va primero y puede contener ':'.
export const ownerMarker = (dataDir, runId, processId) => `${path.resolve(dataDir)}:${runId}:${processId}`;
export function parseOwner(value) {
  const parts = String(value ?? '').split(':');
  if (parts.length < 3) return null;
  const processId = parts.pop(), runId = parts.pop(), dataDir = parts.join(':');
  return dataDir && runId && processId ? { dataDir, runId, processId } : null;
}

export function scopeFor({ kind, processId, runId, dataDir, limits, support }) {
  const unit = `${dataDir ? unitPrefix(dataDir) : 'phantom-'}${clean(kind)}-${clean(processId)}.scope`;
  return { unit, slice, cgroup: support?.slice ? path.join(support.slice, unit) : null, ...limits,
    description: `Phantom ${kind} ${dataDir ? path.resolve(dataDir) : 'sin-instancia'} run=${runId ?? '-'} process=${processId}`.replaceAll('%', '%%') };
}

export function scopeCommand(scope, command, args = []) {
  return { command: 'systemd-run', args: ['--user', '--scope', '--quiet', '--collect', `--slice=${scope.slice ?? slice}`, `--unit=${scope.unit}`, `--description=${scope.description}`,
    '-p', `MemoryMax=${scope.memoryMax}`, '-p', `CPUWeight=${scope.cpuWeight}`, '-p', 'TimeoutStopSec=3s', '--', command, ...args] };
}

// systemd-run no reproduce ENOENT de spawn; sin ejecutable resoluble se lanza sin scope y falla igual que antes.
export function resolveExecutable(command, { env = process.env, cwd = process.cwd() } = {}) {
  const usable = file => { try { accessSync(file, constants.X_OK); return statSync(file).isFile(); } catch { return false; } };
  if (command.includes('/')) return usable(path.resolve(cwd, command)) ? path.resolve(cwd, command) : null;
  for (const dir of String(env.PATH ?? '').split(path.delimiter)) if (dir && usable(path.join(dir, command))) return path.join(dir, command);
  return null;
}

export function scopeMembers(scope) {
  if (!scope?.cgroup) return [];
  try { return readFileSync(path.join(scope.cgroup, 'cgroup.procs'), 'utf8').split('\n').filter(Boolean).map(Number); }
  catch (error) { if (['ENOENT', 'ENODEV'].includes(error.code)) return []; throw error; }
}

export function signalScope(unit, signal = 'SIGTERM', { run = spawnSync } = {}) {
  if (!unit) return false;
  return run('systemctl', ['--user', 'kill', `--signal=${signal}`, unit], { stdio: 'ignore', timeout: 5000 }).status === 0;
}

export function stopScope(unit, { run = spawnSync } = {}) {
  return run('systemctl', ['--user', 'stop', unit], { stdio: 'ignore', timeout: 15000 }).status === 0;
}

// Scopes vivos de esta instancia con el intento y proceso que declara su descripción.
export function listScopes(dataDir, { run = spawnSync } = {}) {
  const listed = run('systemctl', ['--user', 'list-units', '--all', '--plain', '--no-legend', '--type=scope', `${unitPrefix(dataDir)}*`], { encoding: 'utf8', timeout: 5000 });
  if (listed.error || listed.status !== 0) throw new Error(`systemctl list-units: ${listed.error?.message ?? String(listed.stderr ?? '').trim()}`);
  const units = String(listed.stdout).split('\n').map(l => l.trim().split(/\s+/)[0]).filter(u => u?.startsWith(unitPrefix(dataDir)));
  if (!units.length) return [];
  const shown = run('systemctl', ['--user', 'show', '-p', 'Id', '-p', 'Description', '-p', 'ActiveState', ...units], { encoding: 'utf8', timeout: 5000 });
  if (shown.error || shown.status !== 0) throw new Error(`systemctl show: ${shown.error?.message ?? String(shown.stderr ?? '').trim()}`);
  return String(shown.stdout).split(/\n\s*\n/).map(block => Object.fromEntries(block.split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])))
    .filter(u => u.Id).map(u => { const m = /run=(\S+) process=(\S+)/.exec(u.Description ?? ''); return { unit: u.Id, state: u.ActiveState ?? null, runId: m?.[1] ?? null, processId: m?.[2] ?? null, description: u.Description ?? '' }; });
}
