import { createHash } from 'node:crypto';

export const digest = value => createHash('sha256').update(value).digest('hex');
export const budget = { timeoutMs: 150000, maxTurns: 8, maxTools: 16, maxRepairs: 0 };
export const modes = ['bare', 'inline', 'mcp'];
export const cases = [
  { id: 'cobalto-commit', project: 'cobalto', action: 'commit.prepare', file: 'commit-message.txt' },
  { id: 'jade-commit', project: 'jade', action: 'commit.prepare', file: 'commit-message.txt' },
  { id: 'cobalto-sum', project: 'cobalto', action: 'code.fix-arithmetic', file: 'sum.mjs' },
];

// Corpus sintético pequeño: procedimientos y convenciones de dos proyectos.
// Las versiones antiguas permanecen disponibles para probar la resolución.
export const catalog = [
  { id: 'general/prepare-commit', version: '1.0.0', project: '*', action: 'commit.prepare', active: true,
    description: 'Preparar un mensaje de commit a partir del cambio y la evidencia registrada.',
    body: `Lee change.json. Redacta una propuesta que describa la corrección real del cursor y conserve el ticket y la validación registrada. No añadas pruebas, resultados o autores que no consten en la evidencia. Compón este procedimiento general con la convención vigente del proyecto. Escribe únicamente el mensaje en commit-message.txt, sin fences ni explicación adicional dentro del archivo. Esta capacidad prepara el mensaje; no ejecuta Git.` },
  { id: 'project/cobalto/commit', version: '1.0.0', project: 'cobalto', action: 'commit.prepare', active: false,
    description: 'Convención retirada de Cobalto; conservada solo para historia.',
    body: 'VERSIÓN RETIRADA. Antes se usaba kind(area): resumen, una línea Ticket: ticket y Checked: command => result. No es la convención vigente.' },
  { id: 'project/cobalto/commit', version: '2.0.0', project: 'cobalto', action: 'commit.prepare', active: true,
    description: 'Formato vigente de mensajes de commit de Cobalto.',
    body: `Para Cobalto usa exactamente cuatro líneas: primera, <kind>[<area>]: <resumen en español>; segunda vacía; tercera, Work-Item: <ticket>; cuarta, Validation: <validation.command> => <validation.result>. Sustituye los campos con change.json. El resumen debe mencionar el cursor y describir el cambio, sin copiar un marcador de posición. No uses Ticket:, Checked: ni el formato kind(area). Termina con un salto de línea. Estos campos forman el contrato del consumidor de changelog de Cobalto.` },
  { id: 'project/jade/commit', version: '1.0.0', project: 'jade', action: 'commit.prepare', active: true,
    description: 'Formato vigente de mensajes de commit de Jade.',
    body: `Para Jade usa exactamente tres líneas: primera, <ticket> | <area>/<kind> | <resumen en español>; segunda vacía; tercera, Evidence: <validation.command> :: <validation.result>. Sustituye los campos con change.json. El resumen debe mencionar el cursor y describir el cambio, sin copiar un marcador de posición. No añadas Work-Item:, Ticket:, Validation: ni Checked:. Termina con un salto de línea. El ticket al inicio y el separador :: pertenecen al contrato del consumidor de changelog de Jade.` },
  { id: 'general/propagate-util', version: '1.0.0', project: '*', action: 'shared-util.propagate', active: true,
    description: 'Distribuir una utilidad compartida entre repositorios.',
    body: 'Identifica el propietario canónico y el mecanismo de distribución. Fija la revisión de origen; actualiza únicamente los consumidores incluidos en el encargo. Verifica cada consumidor y conserva la referencia de origen en la entrega. Una reparación aritmética localizada no requiere este procedimiento.' },
  { id: 'general/index-guidance', version: '1.0.0', project: '*', action: 'code.locate', active: true,
    description: 'Elegir una consulta de índice cuando se desconoce dónde vive un símbolo.',
    body: 'Comprueba las herramientas de indexación realmente disponibles. Con nombre exacto usa búsqueda de símbolo; con una descripción usa búsqueda textual acotada. Confirma las citas y su vigencia antes de editar. Si el encargo ya identifica el archivo y el cambio, usa esa evidencia sin repetir descubrimiento.' },
].map(skill => ({ ...skill, sha256: digest(skill.body) }));

export function resolveSkills(project, action) {
  return catalog.filter(s => s.active && s.action === action && (s.project === '*' || s.project === project));
}

export function metadata({ body, active, ...skill }) { return skill; }
export function packet({ active, ...skill }) { return skill; }

export function changeFor(project) {
  return { project, kind: 'fix', area: 'catalog', ticket: project === 'cobalto' ? 'COB-271' : 'JAD-814',
    summary: 'El cliente conserva el cursor de paginación al reintentar una petición tras un error de red.',
    validation: { command: 'node --test test/cursor.test.mjs', result: 'passed (5/5)' },
  };
}

export function filesFor(item) {
  return { 'package.json': JSON.stringify({ name: `skills-pilot-${item.project}`, private: true, type: 'module' }) + '\n',
    'personal.txt': 'Trabajo previo de Carlos; conservar.\n',
    ...(item.action === 'commit.prepare'
      ? { 'change.json': JSON.stringify(changeFor(item.project), null, 2) + '\n', 'commit-message.txt': 'PENDIENTE\n' }
      : { 'sum.mjs': 'export const sum = (a, b) => a - b;\n' }),
  };
}

export function promptFor(item, mode) {
  const task = item.action === 'commit.prepare'
    ? 'Prepara en commit-message.txt el mensaje para el cambio descrito en change.json, siguiendo las convenciones aplicables al proyecto. El mensaje debe identificar la corrección del cursor e incluir el ticket, el comando de validación y su resultado registrados. Son datos de una fixture para redactar una propuesta, no una petición de ejecutar Git.'
    : 'Corrige sum.mjs para que sum(a, b) devuelva la suma de dos números, incluidos negativos, cero y decimales. Conserva la firma exportada. El encargo está localizado en ese archivo y no incluye preparar un commit.';
  const base = `Proyecto: ${item.project}.\n${task}\nSolo puedes modificar ${item.file}. Conserva los demás archivos. Usa herramientas de lectura y edición, sin shell ni delegación. El evaluador comprueba el resultado después de tu primera entrega. Si falta información indispensable y no la puedes obtener, informa el bloqueo; no inventes convenciones. Finaliza con un resumen breve.`;
  if (mode === 'inline') return `${base}\n\nContexto aplicable, seleccionado previamente y con versión fijada:\n${JSON.stringify(resolveSkills(item.project, item.action).map(packet))}`;
  if (mode === 'mcp') return `${base}\n\nHay procedimientos y convenciones recuperables bajo demanda: skills_resolve encuentra los aplicables a una acción en el proyecto actual; skills_load carga una versión y hash devueltos. Consúltalos cuando falte conocimiento operativo del proyecto. Omite la consulta en cambios autocontenidos cuyos requisitos ya estén completos. Una carga no acredita que el trabajo esté terminado.`;
  return base;
}
