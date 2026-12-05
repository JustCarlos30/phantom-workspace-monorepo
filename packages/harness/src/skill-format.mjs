import { createHash } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

export const skillHash = value => createHash('sha256').update(value).digest('hex');
const object = (value, label) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label}: se requiere un objeto`);
};
export function skillFields(value, allowed, label) {
  object(value, label);
  for (const key of Object.keys(value)) if (!allowed.includes(key)) throw new Error(`${label}: campo desconocido ${key}`);
}
function text(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || Buffer.byteLength(value) > max || value.includes('\0')) throw new Error(`${label} inválido (máximo ${max} bytes)`);
  return value;
}
export function skillId(value) {
  if (typeof value !== 'string' || value.length > 96 || !/^[a-z0-9]+(?:[./-][a-z0-9]+)*$/.test(value)) throw new Error('skill.id inválido');
  return value;
}
export function skillAction(value) {
  if (typeof value !== 'string' || value.length > 96 || !/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/.test(value)) throw new Error('skill.action inválida');
  return value;
}
export function skillVersion(value) {
  if (typeof value !== 'string' || value.length > 64 || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(value)) throw new Error('skill.version requiere una versión semántica exacta');
  return value;
}
export function skillRef(value) {
  skillFields(value, ['scope', 'id', 'version', 'sha256'], 'skill.ref');
  if (value.scope !== 'global' && !/^project:[0-9a-f]{64}$/.test(value.scope ?? '')) throw new Error('skill.ref.scope inválido');
  if (!/^[0-9a-f]{64}$/.test(value.sha256 ?? '')) throw new Error('skill.ref.sha256 inválido');
  return { scope: value.scope, id: skillId(value.id), version: skillVersion(value.version), sha256: value.sha256 };
}
export const skillIdentity = ref => `${ref.scope}\0${ref.id}`;
export const skillKey = ref => `${skillIdentity(ref)}\0${ref.version}\0${ref.sha256}`;
export function skillRequirements(input) {
  skillFields(input, ['actions', 'required', 'maxBytes'], 'skills');
  const actions = input.actions ?? [], required = input.required ?? [], maxBytes = input.maxBytes ?? 16000;
  if (!Array.isArray(actions) || actions.length > 8 || !Array.isArray(required) || required.length > 16) throw new Error('skills: máximo 8 acciones y 16 referencias requeridas');
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1024 || maxBytes > 48000) throw new Error('skills.maxBytes debe estar entre 1024 y 48000');
  const refs = required.map(skillRef), identities = new Map();
  for (const ref of refs) {
    if (identities.has(skillIdentity(ref)) && identities.get(skillIdentity(ref)) !== skillKey(ref)) throw new Error('skill_version_conflict: dos versiones requeridas de la misma skill');
    identities.set(skillIdentity(ref), skillKey(ref));
  }
  return { actions: [...new Set(actions.map(skillAction))], required: [...new Map(refs.map(ref => [skillKey(ref), ref])).values()], maxBytes };
}

export function resourceName(value) {
  text(value, 'resource.name', 200);
  if (path.isAbsolute(value) || value.includes('\\') || value.split('/').some(p => !p || p === '.' || p === '..')) throw new Error('resource.name debe ser una ruta relativa segura');
  return value;
}
export function sourcePath(value) {
  resourceName(value);
  if (value.split('/').some(p => ['.git', '.phantom'].includes(p)) || /[*?\[\]]/.test(value)) throw new Error('source requiere una ruta exacta del repo');
  return value;
}
export function skillManifest(input) {
  skillFields(input, ['id', 'version', 'description', 'actions', 'body', 'bodySource', 'requiresTools', 'resources'], 'skill');
  if (!Array.isArray(input.actions) || !input.actions.length || input.actions.length > 16) throw new Error('skill.actions requiere entre 1 y 16 acciones');
  const tools = input.requiresTools ?? [], resources = input.resources ?? [];
  if (!Array.isArray(tools) || tools.length > 16 || tools.some(t => typeof t !== 'string' || !/^[a-zA-Z0-9_-]{1,96}$/.test(t))) throw new Error('skill.requiresTools inválido');
  if (!Array.isArray(resources) || resources.length > 8) throw new Error('skill.resources admite hasta 8 recursos de texto');
  const normalized = resources.map(r => {
    skillFields(r, ['name', 'mediaType', 'content', 'sha256', 'source'], 'skill.resource');
    const mediaType = r.mediaType ?? 'text/plain';
    if (typeof mediaType !== 'string' || !/^(text\/[a-z0-9.+-]+|application\/json)$/.test(mediaType)) throw new Error('resource.mediaType debe ser texto o JSON');
    if (typeof r.content !== 'string' || r.content.includes('\0') || Buffer.byteLength(r.content) > 16384) throw new Error('resource.content inválido (máximo 16384 bytes)');
    const sha256 = skillHash(r.content);
    if (r.sha256 !== undefined && r.sha256 !== sha256) throw new Error('resource.sha256 no corresponde al contenido');
    return { name: resourceName(r.name), mediaType, content: r.content, sha256, ...(r.source === undefined ? {} : { source: sourcePath(r.source) }) };
  }).sort((a, b) => a.name.localeCompare(b.name));
  if (new Set(normalized.map(r => r.name)).size !== normalized.length) throw new Error('Recursos duplicados');
  const manifest = { id: skillId(input.id), version: skillVersion(input.version),
    description: text(input.description, 'skill.description', 512).trim(), actions: [...new Set(input.actions.map(skillAction))].sort(),
    body: text(input.body, 'skill.body', 16384), requiresTools: [...new Set(tools)].sort(), resources: normalized,
    ...(input.bodySource === undefined ? {} : { bodySource: sourcePath(input.bodySource) }) };
  if (Buffer.byteLength(JSON.stringify(manifest)) > 128000) throw new Error('El paquete de skill excede 128000 bytes');
  return manifest;
}

// Importación explícita de paquetes: no se escanean ni cargan skills de otros
// runtimes al arrancar. Los archivos referidos se incorporan al paquete inmutable.
export async function readSkillPackage(file) {
  const absolute = await realpath(file), base = path.dirname(absolute);
  if ((await stat(absolute)).size > 128000) throw new Error('Manifiesto de skill excesivo');
  const input = JSON.parse(await readFile(absolute, 'utf8'));
  skillFields(input, ['id', 'version', 'description', 'actions', 'body', 'bodyFile', 'bodySource', 'requiresTools', 'resources'], 'skill package');
  const fromFile = async name => {
    resourceName(name);
    const target = await realpath(path.resolve(base, name)), relative = path.relative(base, target);
    if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('Recurso fuera del paquete');
    if ((await stat(target)).size > 16384) throw new Error('Archivo de skill excesivo');
    const content = await readFile(target, 'utf8');
    if (Buffer.byteLength(content) > 16384) throw new Error('Archivo de skill excesivo');
    return content;
  };
  if (input.bodyFile !== undefined) {
    if (input.body !== undefined) throw new Error('Usa body o bodyFile, no ambos');
    input.body = await fromFile(input.bodyFile); delete input.bodyFile;
  }
  if (input.resources !== undefined) {
    if (!Array.isArray(input.resources)) throw new Error('resources debe ser un array');
    input.resources = await Promise.all(input.resources.map(async resource => {
      skillFields(resource, ['name', 'mediaType', 'content', 'file', 'sha256', 'source'], 'resource package');
      if (resource.file === undefined) return resource;
      if (resource.content !== undefined) throw new Error('Usa content o file, no ambos');
      const { file: name, ...rest } = resource;
      return { ...rest, content: await fromFile(name) };
    }));
  }
  return skillManifest(input);
}
