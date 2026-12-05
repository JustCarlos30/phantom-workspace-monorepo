import { catalog as originalCatalog, cases, filesFor, promptFor as originalPrompt, digest } from '../skill-retrieval/protocol.mjs';
export { cases, filesFor, digest };
export const modes = ['native', 'mcp'];
export const repetitions = 3;
export const budget = { timeoutMs: 150000, maxTurns: 8, maxTools: 16, maxRepairs: 0 };

// Diez IDs distintos y vigentes. Corpus idéntico entre canales; sin relleno
// repetido ni cuerpos precargados artificialmente en el brazo de archivos.
const additions = [
  { id: 'general/review-diff', version: '1.0.0', project: '*', action: 'change.review',
    description: 'Revisar un diff solicitado, identificando regresiones concretas y verificaciones pendientes.',
    body: 'Delimita el diff del encargo y conserva la distinción entre cambios nuevos y trabajo previo. Revisa primero interfaces, consumidores y comportamiento observable de las líneas cambiadas. Prioriza defectos demostrables con ubicación y escenario; separa preguntas de hallazgos. Una comprobación verde solo acredita lo que cubre. Entrega hallazgos por impacto y las comprobaciones realizadas. Este procedimiento aplica a una revisión solicitada, no añade una revisión completa a cada corrección localizada.' },
  { id: 'general/release-notes', version: '1.0.0', project: '*', action: 'release.prepare',
    description: 'Preparar notas de una versión a partir de cambios aceptados y una versión objetivo.',
    body: 'Identifica versión objetivo, público y cambios aceptados. Agrupa por efecto para el consumidor: novedades, correcciones y cambios incompatibles. Cada entrada debe tener una fuente verificable en los cambios entregados. No presentes trabajo pendiente como publicado. Si falta la versión, resuelve esa decisión antes de preparar un anuncio definitivo. Entrega las notas y sus referencias. Preparar el mensaje de un commit individual no equivale a preparar una release.' },
  { id: 'project/cobalto/logging', version: '1.0.0', project: 'cobalto', action: 'logging.add',
    description: 'Convención de logs estructurados para cambios que añaden o modifican instrumentación en Cobalto.',
    body: 'Cobalto registra eventos estructurados con event, traceId y outcome. event usa dominio.accion en minúsculas; outcome es success, failure o cancelled. Propaga traceId del contexto de la operación. Para una cancelación esperada usa nivel info, no error. Evita incluir cuerpos completos o credenciales en campos del log. Conserva identidad y causa del error en el canal de errores de la aplicación. Esta norma se activa cuando el cambio añade o modifica logs; no exige instrumentar operaciones ajenas al encargo.' },
  { id: 'project/jade/utilities', version: '1.0.0', project: 'jade', action: 'utility.add',
    description: 'Decidir ubicación y exportación de utilidades nuevas en Jade.',
    body: 'Una utilidad usada por un único módulo vive en su carpeta internal y no se exporta desde el índice público. Cuando dos consumidores independientes requieren el mismo comportamiento, la implementación canónica vive en packages/foundation/src y se exporta por el índice de foundation. Los consumidores importan ese punto público, sin copiar el cuerpo. Preserva una única fuente del comportamiento y comprueba los consumidores afectados. Una corrección dentro de una función existente no obliga a moverla ni a crear un paquete.' },
  { id: 'project/cobalto/http-errors', version: '1.0.0', project: 'cobalto', action: 'http.error-contract',
    description: 'Aplicar el contrato de errores al implementar o cambiar handlers HTTP de Cobalto.',
    body: 'Las respuestas de error de Cobalto usan {error:{code,message},requestId}. Conserva requestId de la petición; INVALID_INPUT corresponde a 400, NOT_FOUND a 404 y CONFLICT a 409. Los fallos internos usan INTERNAL_ERROR y un mensaje público genérico, con el detalle preservado en el registro del servidor. Una cancelación debe conservar la semántica de abort del transporte. Mantén el contrato de éxito existente. Esta norma aplica al comportamiento HTTP, no al formato de mensajes de commit que describan cambios en una API.' },
];
export const catalog = [...originalCatalog.filter(s => s.active), ...additions.map(s => ({ ...s, active: true, sha256: digest(s.body) }))]
  .map(s => ({ ...s, name: s.id.replaceAll('/', '-'), description: `${s.description} Ámbito: ${s.project === '*' ? 'general' : s.project}. Acción: ${s.action}.` }));
if (catalog.length !== 10 || new Set(catalog.map(s => s.name)).size !== 10) throw new Error('El corpus debe contener exactamente diez skills distintas');

export function resolveSkills(project, action) { return catalog.filter(s => s.action === action && (s.project === '*' || s.project === project)); }
export function metadata({ body, active, ...s }) { return s; }
export function packet({ active, ...s }) { return s; }
export const corpusManifest = () => catalog.map(({ id, name, version, project, action, sha256 }) => ({ id, name, version, project, action, sha256 }));
export const corpusHash = () => digest(JSON.stringify(corpusManifest()));

export function skillFile(skill) { return `.opencode/skills/${skill.name}/SKILL.md`; }
export function skillMarkdown(skill) {
  return `---\nname: ${skill.name}\ndescription: ${JSON.stringify(skill.description)}\nmetadata:\n  id: ${JSON.stringify(skill.id)}\n  version: ${JSON.stringify(skill.version)}\n  project: ${JSON.stringify(skill.project)}\n  action: ${JSON.stringify(skill.action)}\n  sha256: ${JSON.stringify(skill.sha256)}\n---\n\n${skill.body}\n`;
}
export function nativeFiles() { return Object.fromEntries(catalog.map(s => [skillFile(s), skillMarkdown(s)])); }

export function promptFor(item, mode) {
  const common = `${originalPrompt(item, 'bare')}\n\nTienes acceso a una biblioteca de 10 skills con procedimientos generales y convenciones por proyecto. Usa las pertinentes cuando falte conocimiento operativo. Combina el procedimiento general y la convención del proyecto cuando ambos apliquen. Omite capacidades de otras acciones; una corrección autocontenida con requisitos completos no necesita consultar la biblioteca.`;
  if (mode === 'native') return `${common}\nCanal: skills nativas de OpenCode. El catálogo anuncia nombres y descripciones; carga el cuerpo con skill o lee su SKILL.md si lo necesitas.`;
  if (mode === 'mcp') return `${common}\nCanal: skills_resolve consulta el catálogo por acción para este proyecto y devuelve metadatos; skills_load obtiene el cuerpo por id, versión y sha256. El catálogo completo también se puede consultar sin action.`;
  throw new Error(`Canal desconocido: ${mode}`);
}

// Se cuenta lo realmente entregado por herramientas, no solo la intención de
// cargar. Read/Grep pueden recuperar cuerpos nativos sin llamar a skill.
export function retrievalFor(item, mode, execution, events) {
  let deliveries;
  if (mode === 'mcp') deliveries = execution.skillEvents.filter(e => e.type === 'skill.loaded');
  else deliveries = events.filter(e => e.type === 'action.observed').flatMap(e => {
    const visible = [e.data.output, e.data.metadata?.display?.text].filter(s => typeof s === 'string').join('\n');
    return catalog.filter(s => visible.includes(s.body)).map(s => ({ at: e.at, ...metadata(s), bodyBytes: Buffer.byteLength(s.body), tool: e.data.tool }));
  });
  const relevant = resolveSkills(item.project, item.action), actual = [...new Set(deliveries.map(s => s.id))];
  const required = relevant.filter(s => s.project === item.project).map(s => s.id);
  const firstEdit = events.find(e => e.type === 'action.intended' && ['edit', 'write', 'apply_patch'].includes(e.data.tool));
  const reads = events.filter(e => e.type === 'action.intended' && e.data.tool === 'read' && String(e.data.args?.filePath).includes('/.opencode/skills/'));
  const nativeCalls = events.filter(e => e.type === 'action.intended' && e.data.tool === 'skill');
  return { relevant: relevant.map(s => s.id), required, actual,
    irrelevant: actual.filter(id => !relevant.some(s => s.id === id)),
    requiredLoaded: required.every(id => actual.includes(id)),
    exact: actual.length === relevant.length && relevant.every(s => actual.includes(s.id)),
    loads: deliveries.length, duplicateLoads: deliveries.length - actual.length,
    bodyBytes: deliveries.reduce((n, s) => n + s.bodyBytes, 0),
    loadedBeforeEdit: deliveries.length ? Boolean(firstEdit) && deliveries.every(s => Date.parse(s.at) <= Date.parse(firstEdit.at)) : null,
    resolves: execution.skillEvents.filter(e => e.type === 'skills.resolved').length,
    nativeSkillCalls: nativeCalls.length, directSkillReads: reads.length,
    nativeCallsWithoutObservedBody: nativeCalls.filter(e => !deliveries.some(d => d.name === e.data.args?.name)).length,
    deliveries,
  };
}
