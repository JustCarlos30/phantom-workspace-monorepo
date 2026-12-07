import { skillFields } from './skill-format.mjs';

const text = maxLength => ({ type: 'string', minLength: 1, ...(maxLength ? { maxLength } : {}) });
const memory = { type: 'object', additionalProperties: false, required: ['key', 'kind', 'title', 'body'], properties: {
  key: text(120), kind: { type: 'string', enum: ['rule', 'decision', 'fact', 'hypothesis'] },
  title: text(200), body: text(6000), scope: text(), space: { type: 'string', enum: ['workspace', 'project'] },
  evidence: { type: 'array', maxItems: 12, items: { oneOf: [text(), {
    type: 'object', properties: { path: text() }, required: ['path'], additionalProperties: false,
  }] } },
  expiresAt: { type: ['string', 'null'] },
} };
const workspace = { type: 'string', minLength: 1, description: 'Raíz Git absoluta; opcional en una instalación vinculada.' };
const id = text(120), revision = { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER }, reason = text(2000);
const tool = (name, description, properties, required, readOnlyHint = false, destructiveHint = false) => ({
  name, description, annotations: { readOnlyHint, destructiveHint, openWorldHint: false },
  inputSchema: { type: 'object', properties: { workspace, ...properties }, required, additionalProperties: false },
});
export const memoryMcpTools = [
  tool('memory_add', 'Declara memoria del operador. Facts requieren evidencia. space project comparte con todos los worktrees del repo: reglas/decisiones del operador, o facts/hypotheses con evidencia (bugs, trampas, mediciones), que valen donde su evidencia coincide. No acredita autenticación humana ni verificación semántica.', { memory }, ['memory']),
  tool('memory_edit', 'Corrige memoria mediante revisión esperada y razón explícita; conserva historia y rechaza conflictos CAS.', { id, revision, memory, reason }, ['id', 'revision', 'memory', 'reason']),
  tool('memory_retire', 'Retira memoria mediante revisión esperada y razón explícita; conserva su historia.', { id, revision, reason }, ['id', 'revision', 'reason'], false, true),
  tool('memory_query', 'Consulta memorias visibles y su vigencia. get requiere id; list e history admiten paginación (limit 1–100, offset desde 0); history requiere id.', {
    operation: { type: 'string', enum: ['list', 'get', 'history'] }, id,
    limit: { type: 'integer', minimum: 1, maximum: 100 }, offset: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
  }, ['operation'], true),
];
export const memoryToolNames = new Set(memoryMcpTools.map(tool => tool.name));

function string(value, name, max) {
  if (typeof value !== 'string' || !value.trim() || max && value.length > max) throw new Error(`${name} inválido`);
}
function validateMemory(value) {
  skillFields(value, Object.keys(memory.properties), 'memory');
  for (const [key, max] of [['key', 120], ['title', 200], ['body', 6000]]) string(value[key], `memory.${key}`, max);
  if (!memory.properties.kind.enum.includes(value.kind)) throw new Error('memory.kind inválido');
  if (value.scope !== undefined) string(value.scope, 'memory.scope');
  if (value.space !== undefined && !memory.properties.space.enum.includes(value.space)) throw new Error('memory.space inválido');
  if (value.expiresAt !== undefined && value.expiresAt !== null && typeof value.expiresAt !== 'string') throw new Error('memory.expiresAt inválido');
  if (value.evidence !== undefined) {
    if (!Array.isArray(value.evidence) || value.evidence.length > 12) throw new Error('memory.evidence inválida (máximo 12 fuentes)');
    for (const source of value.evidence) {
      if (typeof source === 'string') string(source, 'memory.evidence');
      else { skillFields(source, ['path'], 'memory.evidence'); string(source.path, 'memory.evidence.path'); }
    }
  }
}

// Adaptador exclusivo del toolkit portable. Knowledge conserva toda la política
// de persistencia, espacios, evidencia, validez y concurrencia; no es un gate.
export async function dispatchMemory(knowledge, root, name, args, signal) {
  const definition = memoryMcpTools.find(tool => tool.name === name);
  if (!definition) throw new Error('Herramienta de memoria desconocida');
  skillFields(args, Object.keys(definition.inputSchema.properties), name);
  if (args.workspace !== undefined) string(args.workspace, 'workspace');
  for (const key of definition.inputSchema.required) if (args[key] === undefined) throw new Error(`${name} requiere ${key}`);
  if (args.id !== undefined) string(args.id, 'id', 120);
  if (args.revision !== undefined && (!Number.isSafeInteger(args.revision) || args.revision < 1)) throw new Error('revision debe ser entero positivo seguro');
  if (args.reason !== undefined) string(args.reason, 'reason', 2000);
  if (args.memory !== undefined) validateMemory(args.memory);
  signal?.throwIfAborted();
  if (name === 'memory_add') return knowledge.add(root, args.memory);
  if (name === 'memory_edit') return knowledge.edit(root, args.id, args.revision, args.memory, args.reason);
  if (name === 'memory_retire') return knowledge.retire(root, args.id, args.revision, args.reason);
  if (!['list', 'get', 'history'].includes(args.operation)) throw new Error('memory_query requiere operation list, get o history');
  const limit = args.limit === undefined ? 20 : args.limit, offset = args.offset === undefined ? 0 : args.offset;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('limit debe estar entre 1 y 100');
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('offset debe ser entero no negativo seguro');
  if (args.operation !== 'list' && args.id === undefined) throw new Error('memory_query requiere id para get/history');
  if (args.operation === 'list' && args.id !== undefined) throw new Error('list no admite id');
  if (args.operation === 'get') {
    if (args.limit !== undefined || args.offset !== undefined) throw new Error('get no admite paginación');
    return knowledge.get(root, args.id);
  }
  const rows = args.operation === 'list' ? await knowledge.list(root, { signal }) : await knowledge.history(root, args.id);
  const selected = rows.slice(offset, offset + limit);
  return { [args.operation === 'list' ? 'memories' : 'history']: selected, total: rows.length, limit, offset, truncated: offset + selected.length < rows.length };
}
