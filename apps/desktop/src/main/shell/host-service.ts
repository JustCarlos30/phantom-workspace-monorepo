/**
 * Arranque del host como servicio de usuario de systemd (ADR 0018, propuesta). La app no lanza el host: le
 * pide a systemd que arranque una unidad que Carlos instaló, así el proceso es de systemd y no un proceso
 * detached de la app (ADR 0010 §2). Sin systemd de usuario o sin la unidad, no se ofrece arrancarlo.
 */
import { execFile } from 'node:child_process';

/** El mismo nombre con el que el host ya corre como unidad transitoria (`systemd-run --user`). */
export const HOST_UNIT = 'phantom-workspace-host.service';

export type HostService =
  /** La unidad está instalada: se puede pedir su arranque. `active`: systemd ya la tiene en marcha. */
  | { available: true; unit: string; active: boolean }
  /** No se puede arrancar desde la app; `reason` dice qué falta. */
  | { available: false; reason: string };

export type Run = (file: string, args: readonly string[]) => Promise<{ code: number; stdout: string; stderr: string }>;

const run: Run = (file, args) => new Promise(resolve => {
  execFile(file, [...args], { timeout: 20_000, encoding: 'utf8' }, (error, stdout, stderr) => {
    const code = !error ? 0 : typeof error.code === 'number' ? error.code : -1;
    resolve({ code, stdout, stderr: stderr || (code === -1 ? error!.message : '') });
  });
});

const lastLine = (text: string) => text.trim().split('\n').at(-1)?.trim() ?? '';

/** ¿Está la unidad instalada? Solo lee (`systemctl --user show`). */
export async function hostService(platform: NodeJS.Platform = process.platform, exec: Run = run): Promise<HostService> {
  if (platform !== 'linux') return { available: false, reason: 'El servicio del host solo está preparado para Linux con systemd' };
  const shown = await exec('systemctl', ['--user', 'show', HOST_UNIT, '--property=LoadState,ActiveState']);
  if (shown.code !== 0) return { available: false, reason: lastLine(shown.stderr) || 'systemd de usuario no responde' };
  const fields = Object.fromEntries(shown.stdout.split('\n').filter(Boolean).map(line => line.split('=', 2) as [string, string]));
  if (fields['LoadState'] !== 'loaded') return { available: false, reason: `La unidad ${HOST_UNIT} no está instalada (apps/desktop/packaging/README.md)` };
  return { available: true, unit: HOST_UNIT, active: fields['ActiveState'] === 'active' || fields['ActiveState'] === 'activating' };
}

/** Pide a systemd que arranque el host. Rechaza con lo que dijo systemd; no da por hecho que el host ya atiende. */
export async function startHostService(platform: NodeJS.Platform = process.platform, exec: Run = run): Promise<void> {
  const service = await hostService(platform, exec);
  if (!service.available) throw new Error(service.reason);
  const started = await exec('systemctl', ['--user', 'start', service.unit]);
  if (started.code !== 0) throw new Error(lastLine(started.stderr) || `systemctl no pudo arrancar ${service.unit}`);
}
