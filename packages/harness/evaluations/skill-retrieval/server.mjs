import { createInterface } from 'node:readline';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { catalog, resolveSkills, metadata, packet } from './protocol.mjs';

export const tools = [
  { name: 'resolve', description: 'Busca procedimientos y convenciones vigentes del proyecto actual y generales para una acción. Devuelve solo metadatos. Usa commit.prepare al preparar mensajes de commit; shared-util.propagate al distribuir utilidades; code.locate si falta localizar código. No hace falta para una edición autocontenida con requisitos completos.',
    inputSchema: { type: 'object', properties: { action: { type: 'string' } }, required: ['action'], additionalProperties: false } },
  { name: 'load', description: 'Carga las instrucciones de una skill por id, versión y sha256 exactos obtenidos con resolve. Solo acepta versiones vigentes aplicables al proyecto actual. Componer skill general y convención del proyecto cuando ambas apliquen.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, version: { type: 'string' }, sha256: { type: 'string' } }, required: ['id', 'version', 'sha256'], additionalProperties: false } },
];

export function callTool(project, name, args, record = () => {}) {
  if (!['cobalto', 'jade'].includes(project)) throw new Error('Proyecto no registrado');
  if (name === 'resolve') {
    if (typeof args.action !== 'string' || !args.action) throw new Error('action es requerida');
    const skills = resolveSkills(project, args.action).map(metadata);
    record({ type: 'skills.resolved', project, action: args.action, skills });
    return { project, action: args.action, skills };
  }
  if (name === 'load') {
    const skill = catalog.find(s => s.id === args.id && s.version === args.version && s.sha256 === args.sha256
      && s.active && (s.project === '*' || s.project === project));
    if (!skill) throw new Error('Skill ausente, retirada, ajena al proyecto o hash incorrecto');
    record({ type: 'skill.loaded', ...metadata(skill), bodyBytes: Buffer.byteLength(skill.body) });
    return packet(skill);
  }
  throw new Error('Herramienta desconocida');
}

// Adaptador MCP stdio mínimo para el piloto: JSON-RPC delimitado por líneas.
export async function serve(project, eventFile, { descriptors = tools, handler = callTool } = {}) {
  const record = data => appendFileSync(eventFile, JSON.stringify({ at: new Date().toISOString(), ...data }) + '\n', { mode: 0o600 });
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    if (!line.trim()) continue;
    let request;
    try {
      request = JSON.parse(line);
      if (!Object.hasOwn(request, 'id')) continue;
      let result;
      if (request.method === 'initialize') result = { protocolVersion: request.params?.protocolVersion ?? '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'phantom-skill-pilot', version: '0.1.0' } };
      else if (request.method === 'ping') result = {};
      else if (request.method === 'tools/list') result = { tools: descriptors };
      else if (request.method === 'tools/call') {
        try {
          const payload = handler(project, request.params?.name, request.params?.arguments ?? {}, record);
          result = { content: [{ type: 'text', text: JSON.stringify(payload) }] };
        } catch (error) {
          record({ type: 'skill.rejected', name: request.params?.name, reason: error.message });
          result = { isError: true, content: [{ type: 'text', text: error.message }] };
        }
      } else throw new Error('Método no implementado');
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) + '\n');
    } catch (error) {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request?.id ?? null, error: { code: -32600, message: error.message } }) + '\n');
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await serve(process.argv[2], process.argv[3]);
