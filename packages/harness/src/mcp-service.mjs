// Servicio de usuario que mantiene vivo el servidor MCP HTTP compartido (ADR 0010 §3). Linux con systemd por ahora;
// macOS (launchd) llegará con la app. Una unidad por instancia: el nombre sale del directorio de estado, así que
// dos instancias (p. ej. la app de hoy y la 2) nunca comparten servicio ni token.
import { readFile, writeFile, mkdir, rm, rename } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import path from 'node:path';
import { cliFile } from './package-info.mjs';
import { DEFAULT_HTTP_PORT, httpEndpoint, httpToken } from './toolkit-http.mjs';
import { nodeBinary } from './node-binary.mjs';

const MARK = '# Generado por phantom mcp-service; no editar a mano.';

export const serviceName = data => `phantom-mcp-${createHash('sha256').update(path.resolve(data)).digest('hex').slice(0, 8)}`;

// Comillas de systemd: % y $ se duplican; las comillas y barras se escapan dentro de "…".
const quote = value => {
  const text = String(value).replaceAll('%', '%%').replaceAll('$', '$$$$');
  return /[\s"'\\;]/.test(text) || !text ? `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"` : text;
};

export function serviceUnit({ data, port = DEFAULT_HTTP_PORT, node = nodeBinary(), cli = cliFile, memoryMax = '768M' }) {
  if (!path.isAbsolute(data)) throw new Error('El directorio de estado debe ser absoluto');
  return [MARK, '[Unit]', `Description=Phantom MCP compartido (${data.replaceAll('%', '%%')})`, 'After=default.target', '',
    '[Service]', 'Type=simple', `ExecStart=${[node, cli, '--data', data, 'mcp', '--http', '--port', String(port)].map(quote).join(' ')}`,
    'Restart=on-failure', 'RestartSec=2', `MemoryMax=${memoryMax}`, 'NoNewPrivileges=yes', '',
    '[Install]', 'WantedBy=default.target', ''].join('\n');
}

const systemctlDefault = args => new Promise((resolve, reject) => execFile('systemctl', ['--user', ...args], { encoding: 'utf8' },
  (error, stdout, stderr) => error && !args.includes('is-active') ? reject(new Error(`systemctl --user ${args.join(' ')}: ${(stderr || error.message).trim()}`)) : resolve({ code: error?.code ?? 0, stdout: stdout.trim() })));

async function probe(url) {
  try { return (await fetch(url, { method: 'POST', signal: AbortSignal.timeout(1500) })).status === 401; } catch { return false; }
}

export async function mcpService(action, { data, port = DEFAULT_HTTP_PORT, dryRun = false, home = homedir(), env = process.env, platform = process.platform, systemctl = systemctlDefault, node, cli } = {}) {
  if (!['install', 'uninstall', 'status'].includes(action)) throw new Error('mcp-service: install, uninstall o status');
  if (platform !== 'linux') throw new Error('mcp-service por ahora solo en Linux con systemd de usuario; en macOS usa `phantom mcp --http` a mano');
  if (!data || !path.isAbsolute(data)) throw new Error('El directorio de estado debe ser absoluto');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port debe ser un entero entre 1 y 65535');
  const name = serviceName(data), unit = `${name}.service`;
  const file = path.join(env.XDG_CONFIG_HOME ? path.resolve(env.XDG_CONFIG_HOME) : path.join(home, '.config'), 'systemd/user', unit);
  const url = httpEndpoint({ port });
  let before = null; try { before = await readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (before !== null && !before.startsWith(MARK)) throw new Error(`mcp-service: ${file} existe y no lo generó Phantom; no se toca`);
  if (action === 'status') {
    const active = before === null ? 'missing' : (await systemctl(['is-active', unit])).stdout || 'unknown';
    return { unit, file, installed: before !== null, active, url, reachable: await probe(url) };
  }
  if (action === 'uninstall') {
    if (before === null) return { unit, file, changed: false, actions: [] };
    if (!dryRun) { await systemctl(['disable', '--now', unit]); await rm(file); await systemctl(['daemon-reload']); }
    return { unit, file, changed: true, dryRun, actions: ['disable --now', 'remove', 'daemon-reload'] };
  }
  const text = serviceUnit({ data, port, ...(node ? { node } : {}), ...(cli ? { cli } : {}) });
  const changed = before !== text, actions = [...(changed ? [before === null ? 'create' : 'update', 'daemon-reload'] : []), 'enable --now', ...(changed && before !== null ? ['restart'] : [])];
  if (!dryRun) {
    await httpToken(data); // el servicio y los clientes leen el mismo token; se crea antes de arrancar
    if (changed) {
      await mkdir(path.dirname(file), { recursive: true });
      const temp = `${file}.${randomUUID()}.tmp`;
      try { await writeFile(temp, text, { mode: 0o644, flag: 'wx' }); await rename(temp, file); } finally { await rm(temp, { force: true }); }
      await systemctl(['daemon-reload']);
    }
    await systemctl(['enable', '--now', unit]);
    if (changed && before !== null) await systemctl(['restart', unit]);
  }
  return { unit, file, url, changed, dryRun, actions };
}
