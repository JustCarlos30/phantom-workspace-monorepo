/**
 * Qué carpeta trae una invocación de la app (`phantom-workspace ~/proyecto`, o «Abrir con» desde el gestor de
 * archivos). Vale para la primera instancia y para la segunda, que se la pasa a la que ya está abierta.
 */
import { statSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Invocation {
  argv: readonly string[];
  /** Carpeta desde la que se invocó: las rutas relativas se resuelven contra ella. */
  cwd: string;
  /** Empaquetada: `argv[1]` ya es un argumento. Sin empaquetar es la ruta de la app (`electron .`). */
  packaged: boolean;
}

const isDirectory = (path: string) => {
  try { return statSync(path).isDirectory(); } catch { return false; }
};

/** La primera carpeta existente entre los argumentos; los interruptores de Chromium y lo que no es carpeta se ignoran. */
export function folderFromArgv({ argv, cwd, packaged }: Invocation, exists: (path: string) => boolean = isDirectory): string | undefined {
  const values = argv.slice(1).filter(value => value && !value.startsWith('-'));
  for (const value of packaged ? values : values.slice(1)) {
    let path = value;
    if (value.startsWith('file://')) {
      try { path = fileURLToPath(value); } catch { continue; }
    }
    const absolute = isAbsolute(path) ? path : resolve(cwd, path);
    if (exists(absolute)) return absolute;
  }
  return undefined;
}
