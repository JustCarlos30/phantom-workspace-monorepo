import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { relativeFile, contract } from './contract.mjs';

export async function judgePolicy(root) {
  let text;
  try { text = await readFile(path.join(root, 'phantom.policy.json'), 'utf8'); }
  catch (error) {
    if (error.code === 'ENOENT') return { judgeRequired: [] };
    throw new Error(`policy_invalid: ${error.message}`);
  }
  try {
    const policy = JSON.parse(text);
    if (!policy || typeof policy !== 'object' || Array.isArray(policy) ||
      Object.keys(policy).some(key => !['judgeRequired', 'engines', 'live'].includes(key)) || !Array.isArray(policy.judgeRequired)) {
      throw new Error('se requiere un objeto con judgeRequired como array de rutas');
    }
    for (const file of policy.judgeRequired) if (file !== '.') relativeFile(file);
    if (new Set(policy.judgeRequired).size !== policy.judgeRequired.length) throw new Error('rutas duplicadas');
    if (Object.hasOwn(policy, 'engines')) {
      if (!Array.isArray(policy.engines) || !policy.engines.length ||
        policy.engines.some(engine => typeof engine !== 'string' || engine.trim() !== engine || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(engine))) {
        throw new Error('engines requiere un array no vacío de prefijos de proveedor');
      }
      if (new Set(policy.engines).size !== policy.engines.length) throw new Error('engines duplicados');
    }
    if (Object.hasOwn(policy, 'live')) {
      const live = policy.live;
      if (!live || typeof live !== 'object' || Array.isArray(live)) throw new Error('live requiere un objeto con paths y checks');
      for (const key of Object.keys(live)) if (!['paths', 'checks'].includes(key)) throw new Error(`Campo live desconocido: ${key}`);
      if (!Array.isArray(live.paths) || !live.paths.length) throw new Error('live.paths requiere un array no vacío de rutas');
      for (const file of live.paths) if (file !== '.') relativeFile(file);
      if (new Set(live.paths).size !== live.paths.length) throw new Error('live.paths duplicados');
      if (live.checks !== undefined && !Array.isArray(live.checks)) throw new Error('live.checks requiere un array');
      contract({ goal: 'política live', lane: 'live', workspace: path.resolve(root), scope: [live.paths[0] === '.' ? 'x' : live.paths[0]], checks: live.checks ?? [] });
      const overlaps = (a, b) => a === '.' || b === '.' || a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
      const shared = live.paths.filter(file => policy.judgeRequired.some(p => overlaps(file, p)));
      if (shared.length) throw new Error(`rutas live solapadas con judgeRequired: ${shared.join(', ')}`);
    }
    return policy;
  } catch (error) { throw new Error(`policy_invalid: ${error.message}`); }
}

export async function enginePolicy(root) {
  return (await judgePolicy(root)).engines ?? [];
}

const under = (paths, file) => paths.some(p => p === '.' || file === p || file.startsWith(p + '/'));

export function judgeRequiredFiles(policy, scope) {
  return scope.filter(file => under(policy.judgeRequired, file));
}

export function laneFor(policy, files) {
  const livePaths = policy.live?.paths ?? [];
  const live = files.filter(file => under(livePaths, file)), judge = judgeRequiredFiles(policy, files);
  const other = files.filter(file => !live.includes(file) && !judge.includes(file));
  return { lane: files.length && live.length === files.length ? 'live' : 'direct', judge: judge.length > 0, files: { live, judge, other } };
}
