// Binario de Node con el que el harness lanza sus propios procesos (guardián, MCP stdio, CLI). Bajo Electron
// `process.execPath` es el ejecutable de la app, no un Node: lanzado sin ELECTRON_RUN_AS_NODE abre otra app.
// PHANTOM_NODE fija el binario explícitamente; dentro de Electron, sin PHANTOM_NODE, se usa `node` del PATH,
// resuelto a ruta absoluta (las unidades de systemd y las configuraciones MCP la exigen).
import { accessSync, constants } from 'node:fs';
import path from 'node:path';

export function nodeBinary(env = process.env, { electron = Boolean(process.versions.electron) } = {}) {
  if (env.PHANTOM_NODE) return env.PHANTOM_NODE;
  if (!electron) return process.execPath;
  for (const dir of (env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    const file = path.join(dir, process.platform === 'win32' ? 'node.exe' : 'node');
    try { accessSync(file, constants.X_OK); return file; } catch { /* siguiente */ }
  }
  throw new Error('No se encontró node en el PATH: el harness bajo Electron necesita Node; fija PHANTOM_NODE');
}
