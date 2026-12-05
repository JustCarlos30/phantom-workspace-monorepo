import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const packageRoot = fileURLToPath(new URL('..', import.meta.url));
export const cliFile = fileURLToPath(new URL('../bin/phantom.mjs', import.meta.url));
export async function packageInfo() {
  const value = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  return { name: value.name, version: value.version, node: value.engines.node };
}

export function parsePackResult(text) {
  const parsed = JSON.parse(text);
  const entries = Array.isArray(parsed) ? parsed : parsed?.filename ? [parsed] : Object.values(parsed ?? {});
  if (entries.length !== 1 || !entries[0]?.filename || !Array.isArray(entries[0].files)) throw new Error('Respuesta npm pack no reconocida');
  return entries[0];
}
