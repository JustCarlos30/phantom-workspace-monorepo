// Censo de lo que sigue vivo: sesiones, procesos de la app, contenedores y huérfanos, por instancia (ADR 0009).
// Solo lectura: usa ps, /proc, git, docker y `phantom list --json`. Compara la app de hoy con Phantom Workspace 2.
// Uso: node research/experimentos/censo.mjs [--horas N]   N es la edad desde la que una sesión cuenta como vieja (por defecto 8).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const flag = process.argv.indexOf('--horas');
const oldHours = flag > -1 ? Number(process.argv[flag + 1]) : 8;
const run = (command, args) => {
  try {
    return execFileSync(command, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
};
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const lines = (text) => text.split('\n').filter(Boolean);
const mb = (kb) => Math.round(kb / 1024);
const short = (dir) => String(dir).replace(/^.*\/worktrees\//, '');

// La instancia es la carpeta de datos que el host hereda a sus terminales (PHANTOM_WORKSPACE_HOME).
// Las ventanas de Electron no la heredan: para ellas cuenta el nombre de la app empaquetada.
const instanceOf = (pid, args) => {
  const home = read(`/proc/${pid}/environ`).split('\0').find((entry) => entry.startsWith('PHANTOM_WORKSPACE_HOME='));
  const dir = home?.slice('PHANTOM_WORKSPACE_HOME='.length);
  if (dir) return dir.startsWith(os.tmpdir()) ? 'temporal (pruebas)' : path.basename(dir);
  const packaged = args.match(/\/out\/([^/]+)-linux-x64\//);
  return packaged ? packaged[1].toLowerCase().replace(/\s+/g, '-') : null;
};
const roleOf = (comm, args) => {
  if (comm === 'claude') return 'sesiones';
  if (/host\/server\.mjs/.test(args)) return 'host';
  if (/voice-stream|whisper/i.test(args)) return 'voz';
  if (/-mcp\.mjs|\bmcp\b/.test(args)) return 'mcp';
  if (/--test\b|--test-|vitest|playwright/.test(args)) return 'pruebas';
  if (/--type=|\/out\/[^/]+-linux-x64\//.test(args)) return 'ventanas';
  if (['bash', 'zsh', 'sh', 'fish'].includes(comm)) return 'terminales';
  return 'otros';
};

const processes = lines(run('ps', ['-eo', 'pid=,etimes=,rss=,comm=,args='])).map((row) => {
  const [, pid, seconds, rss, comm, args] = row.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/) ?? [];
  return { pid, hours: Number(seconds) / 3600, rss: Number(rss), comm, args: args ?? '' };
}).filter((proc) => proc.pid && proc.pid !== String(process.pid))
  .map((proc) => ({ ...proc, instance: instanceOf(proc.pid, proc.args), role: roleOf(proc.comm, proc.args) }))
  .filter((proc) => proc.instance || proc.role === 'sesiones');

const byInstance = {};
for (const proc of processes) {
  const instance = (byInstance[proc.instance ?? 'fuera de Phantom'] ??= { procesos: 0, MB: 0, roles: {} });
  const role = (instance.roles[proc.role] ??= { procesos: 0, MB: 0 });
  instance.procesos += 1; role.procesos += 1;
  instance.MB += mb(proc.rss); role.MB += mb(proc.rss);
}

// Una sesión vieja se puede cerrar sin perder nada si su última tarea cerró, no tiene cambios sin commit
// y su rama no tiene commits fuera de main.
const raw = run('phantom', ['list', '--json']);
const tasks = (() => { try { const parsed = JSON.parse(raw); return Array.isArray(parsed) ? parsed : parsed.tasks ?? []; } catch { return []; } })();
const CLOSED = new Set(['completed', 'cancelled', 'expired', 'superseded']);
const lastTask = (dir) => tasks.filter((task) => task.contract?.workspace === dir)
  .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
const sessions = processes.filter((proc) => proc.role === 'sesiones').map((proc) => {
  const dir = (() => { try { return fs.readlinkSync(`/proc/${proc.pid}/cwd`); } catch { return ''; } })();
  const worktree = dir.includes('/worktrees/');
  const task = worktree ? lastTask(dir) : undefined;
  const base = run('git', ['-C', dir, 'rev-parse', '--verify', '-q', 'main']) ? 'main' : 'master';
  const unmerged = worktree ? lines(run('git', ['-C', dir, 'rev-list', 'HEAD', '--not', base])).length : 0;
  const uncommitted = worktree ? lines(run('git', ['-C', dir, 'status', '--porcelain'])).length : 0;
  const state = !task ? 'sin tareas' : CLOSED.has(task.status) ? 'cerrada' : task.status === 'blocked' ? 'bloqueada' : 'abierta';
  return {
    pid: Number(proc.pid), horas: Number(proc.hours.toFixed(1)), MB: mb(proc.rss), carpeta: short(dir || '?'),
    existe: Boolean(dir) && fs.existsSync(dir), tarea: state, sinIntegrar: unmerged, sinCommit: uncommitted,
    cerrable: worktree && state === 'cerrada' && unmerged === 0 && uncommitted === 0,
  };
}).sort((a, b) => b.horas - a.horas);

// Contenedores: huérfano es el que sigue ahí aunque su carpeta ya no exista.
const containers = lines(run('docker', ['ps', '-a', '--format', '{{json .}}'])).map((line) => JSON.parse(line));
const memory = Object.fromEntries(lines(run('docker', ['stats', '--no-stream', '--format', '{{.Name}}\t{{.MemUsage}}']))
  .map((line) => line.split('\t')).map(([name, usage]) => [name, usage.split(' / ')[0]]));
const folderOf = (labels) => String(labels ?? '').split(',').find((pair) => pair.startsWith('com.docker.compose.project.working_dir='))?.split('=').slice(1).join('=');
const live = containers.filter((box) => box.State === 'running');
const orphans = containers.filter((box) => { const dir = folderOf(box.Labels); return dir && !fs.existsSync(dir); });

const meminfo = Object.fromEntries(lines(read('/proc/meminfo')).map((line) => line.split(/:\s+/)).map(([key, value]) => [key, parseInt(value, 10)]));
const others = processes.filter((proc) => proc.role === 'otros').sort((a, b) => b.rss - a.rss).slice(0, 3);

console.log(JSON.stringify({
  fecha: new Date().toISOString(),
  memoria: { totalGB: Number((meminfo.MemTotal / 1048576).toFixed(1)), disponibleGB: Number((meminfo.MemAvailable / 1048576).toFixed(1)) },
  porInstancia: byInstance,
  sesiones: {
    total: sessions.length,
    MB: sessions.reduce((sum, item) => sum + item.MB, 0),
    cerrables: sessions.filter((item) => item.cerrable).length,
    viejas: sessions.filter((item) => item.horas >= oldHours),
  },
  contenedores: {
    vivos: live.map((box) => ({ nombre: box.Names, memoria: memory[box.Names] ?? '?', estado: box.Status, carpeta: short(folderOf(box.Labels) ?? '') })),
    detenidos: containers.length - live.length,
    huerfanos: orphans.map((box) => ({ nombre: box.Names, estado: box.Status, carpeta: short(folderOf(box.Labels)) })),
  },
  mayoresOtros: others.map((proc) => ({ MB: mb(proc.rss), comando: proc.args.replace(/^.*resources\/app\//, '').slice(0, 80) })),
}, null, 2));
