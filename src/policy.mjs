import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { relativeFile } from './contract.mjs';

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
      Object.keys(policy).some(key => !['judgeRequired', 'engines'].includes(key)) || !Array.isArray(policy.judgeRequired)) {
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
    return policy;
  } catch (error) { throw new Error(`policy_invalid: ${error.message}`); }
}

export async function enginePolicy(root) {
  return (await judgePolicy(root)).engines ?? [];
}

export function judgeRequiredFiles(policy, scope) {
  return scope.filter(file => policy.judgeRequired.some(p => p === '.' || file === p || file.startsWith(p + '/')));
}
