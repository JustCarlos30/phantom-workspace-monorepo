import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { relativeFile } from './path-rules.mjs';
import { contract } from './contract-schema.mjs';

const missing = error => error.code === 'ENOENT' || error.code === 'ENOTDIR';

export async function judgePolicy(root) {
  let text;
  try { text = await readFile(path.join(root, 'phantom.policy.json'), 'utf8'); }
  catch (error) {
    if (error.code === 'ENOENT') return { judgeRequired: [] };
    throw new Error(`policy_invalid: ${error.message}`);
  }
  return parsePolicy(text, root);
}

// Misma lectura en síncrono para Store.create, que es transaccional y no espera promesas.
export function judgePolicySync(root) {
  let text;
  try { text = readFileSync(path.join(root, 'phantom.policy.json'), 'utf8'); }
  catch (error) {
    if (missing(error)) return { judgeRequired: [] };
    throw new Error(`policy_invalid: ${error.message}`);
  }
  return parsePolicy(text, root);
}

function parsePolicy(text, root) {
  try {
    const policy = JSON.parse(text);
    if (!policy || typeof policy !== 'object' || Array.isArray(policy) ||
      Object.keys(policy).some(key => !['judgeRequired', 'engines', 'live', 'judgeRequiredCascade'].includes(key)) || !Array.isArray(policy.judgeRequired)) {
      throw new Error('se requiere un objeto con judgeRequired como array de rutas');
    }
    for (const file of policy.judgeRequired) if (file !== '.') relativeFile(file);
    if (new Set(policy.judgeRequired).size !== policy.judgeRequired.length) throw new Error('rutas duplicadas');
    // Opt-in explícito del operador: el judge obligatorio por judgeRequired puede ir en cascada (por omisión, no).
    if (Object.hasOwn(policy, 'judgeRequiredCascade') && typeof policy.judgeRequiredCascade !== 'boolean') throw new Error('judgeRequiredCascade requiere un booleano');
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
      for (const key of Object.keys(live)) if (!['paths', 'checks', 'lowRisk'].includes(key)) throw new Error(`Campo live desconocido: ${key}`);
      if (live.lowRisk !== undefined && typeof live.lowRisk !== 'boolean') throw new Error('live.lowRisk requiere un booleano');
      const livePaths = live.paths === undefined && live.lowRisk === true ? [] : live.paths;
      if (!Array.isArray(livePaths) || (!livePaths.length && live.paths !== undefined) || (!livePaths.length && !live.lowRisk)) throw new Error('live.paths requiere un array no vacío de rutas (o live.lowRisk: true)');
      for (const file of livePaths) if (file !== '.') relativeFile(file);
      if (new Set(livePaths).size !== livePaths.length) throw new Error('live.paths duplicados');
      if (live.checks !== undefined && !Array.isArray(live.checks)) throw new Error('live.checks requiere un array');
      contract({ goal: 'política live', lane: 'live', workspace: path.resolve(root), scope: [livePaths[0] === undefined || livePaths[0] === '.' ? 'x' : livePaths[0]], checks: live.checks ?? [] });
      const overlaps = (a, b) => a === '.' || b === '.' || a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
      const shared = livePaths.filter(file => policy.judgeRequired.some(p => overlaps(file, p)));
      if (shared.length) throw new Error(`rutas live solapadas con judgeRequired: ${shared.join(', ')}`);
    }
    return policy;
  } catch (error) { throw new Error(`policy_invalid: ${error.message}`); }
}

export async function enginePolicy(root) {
  return (await judgePolicy(root)).engines ?? [];
}

// `engines` al crear y al iniciar: si la política lo declara, cada modelo que se usará debe tener
// proveedor listado. Sin `engines` no hay restricción (las políticas de solo judgeRequired no cambian);
// revise conserva su regla más estricta (exige `engines`). Devuelve el motivo o null.
export function engineDenial(policy, models, stage) {
  if (!Object.hasOwn(policy, 'engines')) return null;
  for (const model of models) {
    if (typeof model !== 'string' || !model.includes('/')) return `engine_not_enabled: ${stage} requiere un model explícito proveedor/modelo autorizado por engines en phantom.policy.json`;
    const provider = model.split('/')[0];
    if (!policy.engines.includes(provider)) return `engine_not_enabled: ${stage}: el proveedor ${provider} (${model}) no figura en engines de phantom.policy.json (${policy.engines.join(', ')})`;
  }
  return null;
}

// Modelos que declara un contrato (ejecutor y su escalera, judge, e hijos del plan con la suya); los no declarados se comprueban al iniciar.
const ownModels = spec => [spec.model, ...(spec.escalation?.ladder ?? []).map(rung => rung.model)];
export const declaredModels = spec => [...new Set([...ownModels(spec), spec.judge?.model, spec.judge?.cascade?.first?.model, ...(spec.coordination?.children ?? []).flatMap(ownModels)])].filter(model => model !== undefined);

const under = (paths, file) => paths.some(p => p === '.' || file === p || file.startsWith(p + '/'));

export function judgeRequiredFiles(policy, scope) {
  return scope.filter(file => under(policy.judgeRequired, file));
}

export function laneFor(policy, files, { risk } = {}) {
  const livePaths = policy.live?.paths ?? [], judge = judgeRequiredFiles(policy, files);
  const live = files.filter(file => under(livePaths, file) || (risk === 'low' && policy.live?.lowRisk === true && !judge.includes(file)));
  const other = files.filter(file => !live.includes(file) && !judge.includes(file));
  return { lane: files.length && live.length === files.length ? 'live' : 'direct', judge: judge.length > 0, files: { live, judge, other } };
}
