import { readFile, stat } from 'node:fs/promises';
import { boundedPath, hash } from './workspace.mjs';

// Solo transforma el paquete inicial: Read mantiene acceso íntegro al archivo.
// Una referencia comparte bytes, nunca el ámbito o autoridad del otro registro.
export async function initialContext(root, input, { reuse = true } = {}) {
  if (typeof reuse !== 'boolean') throw new Error('contextReuse debe ser booleano');
  const profile = structuredClone(input), originals = new Map(), delivered = new Map(), aliases = [];
  delete profile.contextFiles;
  const metrics = { reuse, duplicateBodies: 0, duplicateBodyBytes: 0, verifiedFiles: 0, staleFiles: 0, originalBytes: Buffer.byteLength(JSON.stringify(input)) };
  const register = (entry, key, pointer) => {
    if (typeof entry[key] !== 'string') return;
    const value = entry[key], digest = hash(value), previous = delivered.get(digest);
    originals.set(pointer, value);
    if (reuse && previous && originals.get(previous) === value) {
      delete entry[key]; entry[`${key}Ref`] = previous;
      metrics.duplicateBodies++; metrics.duplicateBodyBytes += Buffer.byteLength(value);
    } else delivered.set(digest, pointer);
    return { digest, pointer: reuse && previous ? previous : pointer, value };
  };
  // Un alias de archivo vigente solo se crea tras comprobar los bytes contra el worktree propio del run.
  const alias = async (source, content, extra = {}) => {
    try {
      const { absolute } = await boundedPath(root, source), info = await stat(absolute);
      const matches = info.isFile() && info.size === Buffer.byteLength(content.value) && hash(await readFile(absolute)) === content.digest;
      if (matches) {
        aliases.push({ path: source, hash: content.digest, contentRef: content.pointer, ...extra }); metrics.verifiedFiles++;
      } else { aliases.push({ path: source, status: 'different_from_package', ...extra }); metrics.staleFiles++; }
    } catch (error) {
      aliases.push({ path: source, status: 'unavailable', reason: error.code === 'ENOENT' ? 'missing' : 'not_a_regular_repo_source', ...extra }); metrics.staleFiles++;
    }
  };
  (profile.sources ?? []).forEach((source, i) => register(source, 'text', `#/sources/${i}/text`));
  // Contexto común de la coordinación: solo las fuentes entregadas tienen cuerpo; las changed/not-delivered nunca generan alias.
  const shared = profile.delegation?.context?.sources ?? [];
  metrics.sharedSources = 0; metrics.sharedBodyBytes = 0;
  for (const [i, source] of shared.entries()) {
    if (source.status !== 'delivered' || typeof source.text !== 'string') continue;
    const content = register(source, 'text', `#/delegation/context/sources/${i}/text`);
    metrics.sharedSources++; metrics.sharedBodyBytes += Buffer.byteLength(content.value);
    if (reuse) await alias(source.path, content, { origin: 'delegation.context' });
  }
  for (const [i, skill] of (profile.skills?.required ?? []).entries()) {
    const content = register(skill, 'body', `#/skills/required/${i}/body`), source = skill.bodySource;
    delete skill.bodySource;
    // Los recursos lazy NO están entregados por aparecer en la lista.
    for (const resource of skill.resources ?? []) delete resource.source;
    if (!reuse || !source || !content) continue;
    await alias(source, content);
  }
  if (aliases.length || metrics.duplicateBodies) profile.contextFiles = aliases;
  metrics.deliveredBytes = Buffer.byteLength(JSON.stringify(profile));
  return { profile, metrics };
}
