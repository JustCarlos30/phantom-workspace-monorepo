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
      Object.keys(policy).some(key => key !== 'judgeRequired') || !Array.isArray(policy.judgeRequired)) {
      throw new Error('se requiere un objeto con judgeRequired como array de rutas');
    }
    for (const file of policy.judgeRequired) if (file !== '.') relativeFile(file);
    if (new Set(policy.judgeRequired).size !== policy.judgeRequired.length) throw new Error('rutas duplicadas');
    return policy;
  } catch (error) { throw new Error(`policy_invalid: ${error.message}`); }
}

export function judgeRequiredFiles(policy, scope) {
  return scope.filter(file => policy.judgeRequired.some(p => p === '.' || file === p || file.startsWith(p + '/')));
}
