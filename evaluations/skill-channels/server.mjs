import { pathToFileURL } from 'node:url';
import { serve } from '../skill-retrieval/server.mjs';
import { catalog, corpusHash, resolveSkills, metadata, packet } from './protocol.mjs';

export const tools = [
  { name: 'resolve', description: 'Consulta un catálogo de 10 skills. Con action devuelve procedimientos generales y de este proyecto para esa acción; sin action lista los 10 metadatos. Acciones: commit.prepare, shared-util.propagate, code.locate, change.review, release.prepare, logging.add, utility.add, http.error-contract. No carga cuerpos.',
    inputSchema: { type: 'object', properties: { action: { type: 'string' } }, additionalProperties: false } },
  { name: 'load', description: 'Carga el cuerpo de cualquier skill del catálogo por id, versión y sha256 exactos devueltos por resolve. Comprueba su ámbito antes de aplicarla; usa solo las pertinentes a la acción y al proyecto.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, version: { type: 'string' }, sha256: { type: 'string' } }, required: ['id', 'version', 'sha256'], additionalProperties: false } },
];

export function callTool(project, name, args, record = () => {}) {
  if (!['cobalto', 'jade'].includes(project)) throw new Error('Proyecto desconocido');
  if (name === 'resolve') {
    if (args.action !== undefined && typeof args.action !== 'string') throw new Error('action debe ser string');
    const skills = (args.action === undefined ? catalog : resolveSkills(project, args.action)).map(metadata);
    record({ type: 'skills.resolved', project, action: args.action ?? null, skills });
    return { project, corpusHash: corpusHash(), totalSkills: 10, skills };
  }
  if (name === 'load') {
    // Igual acceso que en archivos: también se pueden leer las entradas ajenas.
    // La selección se mide; no se fuerza bloqueándolas solo en un brazo.
    const skill = catalog.find(s => s.id === args.id && s.version === args.version && s.sha256 === args.sha256);
    if (!skill) throw new Error('ID, versión o hash desconocidos');
    record({ type: 'skill.loaded', ...metadata(skill), bodyBytes: Buffer.byteLength(skill.body) });
    return packet(skill);
  }
  throw new Error('Herramienta desconocida');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await serve(process.argv[2], process.argv[3], { descriptors: tools, handler: callTool });
