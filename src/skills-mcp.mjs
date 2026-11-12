export const skillToolNames = new Set(['phantom_skills_resolve', 'phantom_skills_load', 'phantom_skills_resource']);
export const skillToolMethod = name => name.replace(/^phantom_skills_/, '');
const reference = { type: 'object', properties: { scope: { type: 'string' }, id: { type: 'string' }, version: { type: 'string' }, sha256: { type: 'string' } }, required: ['scope', 'id', 'version', 'sha256'], additionalProperties: false };
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
export const skillMcpTools = [
  { name: 'resolve', description: 'Busca skills generales y del proyecto actual cuando falta un procedimiento o convención. Usa action (p. ej. commit.prepare o change.validate) o query textual. Devuelve metadatos y referencias versionadas, no cuerpos. Omite la consulta si el contexto vigente ya basta.', annotations,
    inputSchema: { type: 'object', properties: { action: { type: 'string' }, query: { type: 'string', maxLength: 500 }, limit: { type: 'integer', minimum: 1, maximum: 20 } }, additionalProperties: false } },
  { name: 'load', description: 'Carga una referencia exacta devuelta por resolve. El paquete queda fijado al intento; no amplía permisos ni reemplaza la verificación. already_loaded evita repetir el cuerpo. Si la compactación retiró las instrucciones, usa reload:true.', annotations,
    inputSchema: { type: 'object', properties: { ref: reference, reload: { type: 'boolean' } }, required: ['ref'], additionalProperties: false } },
  { name: 'resource', description: 'Lee un recurso de texto de una skill ya cargada. Usa su ref y el name anunciado por load. Mantiene versión y hash; no ejecuta scripts. reload:true vuelve a entregar un recurso retirado del contexto.', annotations,
    inputSchema: { type: 'object', properties: { ref: reference, name: { type: 'string' }, reload: { type: 'boolean' } }, required: ['ref', 'name'], additionalProperties: false } },
];

export function canonicalArguments(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalArguments).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonicalArguments(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}

// MCP Streamable HTTP sin estado de transporte ni SSE. El estado de ejecución
// pertenece a Phantom. GET no es necesario; todos los mensajes se sirven como JSON.
export async function mcpResponse(request, { tools, call, serverInfo, instructions }) {
  const error = (code, message) => ({ jsonrpc: '2.0', id: request?.id ?? null, error: { code, message } });
  if (!request || Array.isArray(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string') return error(-32600, 'Invalid Request');
  if (!Object.hasOwn(request, 'id')) return null;
  if (typeof request.id !== 'string' && !(typeof request.id === 'number' && Number.isFinite(request.id))) return error(-32600, 'Invalid id');
  let result;
  if (request.method === 'initialize') {
    const supported = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];
    const protocolVersion = supported.includes(request.params?.protocolVersion) ? request.params.protocolVersion : '2025-03-26';
    result = { protocolVersion, capabilities: { tools: {} }, serverInfo, ...(instructions ? { instructions } : {}) };
  } else if (request.method === 'ping') result = {};
  else if (request.method === 'tools/list') result = { tools };
  else if (request.method === 'tools/call') {
    const name = request.params?.name, args = request.params?.arguments ?? {};
    if (!tools.some(t => t.name === name) || !args || typeof args !== 'object' || Array.isArray(args)) return error(-32602, 'Unknown tool or invalid arguments');
    try { result = { content: [{ type: 'text', text: JSON.stringify(await call(name, args)) }] }; }
    catch (failure) { result = { isError: true, content: [{ type: 'text', text: failure.message }] }; }
  } else return error(-32601, 'Method not found');
  return { jsonrpc: '2.0', id: request.id, result };
}

export function skillMcpResponse(request, call) {
  return mcpResponse(request, { tools: skillMcpTools, call, serverInfo: { name: 'phantom-skills', version: '0.1.0' } });
}
