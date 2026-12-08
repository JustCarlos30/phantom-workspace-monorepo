/**
 * Órdenes de mesa: el catálogo cerrado de lo que el coordinador puede pedirle a la mesa. El agente las escribe
 * en un bloque ```phantom-mesa``` al final de su respuesta; aquí se validan una a una. Lo que escribe el agente
 * es dato no confiable: una orden fuera del catálogo, con campos de más o mal formados, se rechaza y se cuenta.
 * Módulo puro (sin Zod ni DOM): lo usan el main para el preámbulo y el renderer para ejecutar.
 */

export type MesaOrder =
  | { do: 'view.fit' }
  | { do: 'view.flyTo'; id: string }
  | { do: 'session.open'; id: string }
  | { do: 'session.new'; title: string }
  | { do: 'session.send'; id: string; text: string }
  | { do: 'session.stop'; id: string }
  | { do: 'session.close'; id: string }
  | { do: 'task.open'; id: string }
  | { do: 'review.open'; id: string }
  | { do: 'project.switch'; id: string }
  | { do: 'space.go'; index: number };

export type MesaOrderKind = MesaOrder['do'];
type Field = 'id' | 'title' | 'text' | 'index';

interface OrderSpec {
  fields: readonly Field[];
  /** Espera el sí de Carlos en la isla: gasta, corta, destruye o te cambia de sitio (ADR 0008). */
  approval: boolean;
  /** Cómo se le explica al agente. */
  help: string;
}

/** El catálogo. El orden es el del preámbulo. */
export const MESA_ORDERS: Record<MesaOrderKind, OrderSpec> = {
  'view.fit': { fields: [], approval: false, help: 'ajusta la vista para que se vea todo' },
  'view.flyTo': { fields: ['id'], approval: false, help: 'lleva la vista a una sesión o tarea (id)' },
  'session.open': { fields: ['id'], approval: false, help: 'selecciona una sesión y lleva la vista a ella (id)' },
  'session.new': { fields: ['title'], approval: false, help: 'crea una sesión nueva con ese título (title)' },
  'task.open': { fields: ['id'], approval: false, help: 'abre la ficha de una tarea (id)' },
  'review.open': { fields: ['id'], approval: false, help: 'abre la revisión de cambios de una sesión o tarea (id)' },
  'space.go': { fields: ['index'], approval: true, help: 'cambia al espacio número index (1 a 9) del proyecto' },
  'project.switch': { fields: ['id'], approval: true, help: 'cambia la mesa a otro proyecto (id)' },
  'session.send': { fields: ['id', 'text'], approval: true, help: 'envía un mensaje a una sesión (id, text)' },
  'session.stop': { fields: ['id'], approval: true, help: 'detiene el turno de una sesión (id)' },
  'session.close': { fields: ['id'], approval: true, help: 'cierra una sesión (id)' },
};

export const MAX_ORDERS = 8;
export const ORDER_FENCE = 'phantom-mesa';
const ID = /^[\w:.-]{1,200}$/;

export const orderNeedsApproval = (order: MesaOrder): boolean => MESA_ORDERS[order.do].approval;

/** Las órdenes, como se le enseñan al agente: una línea por orden con su ejemplo de campos. */
export function orderHelp(): string {
  return (Object.keys(MESA_ORDERS) as MesaOrderKind[]).map((kind) => {
    const spec = MESA_ORDERS[kind];
    return `- ${kind}: ${spec.help}${spec.approval ? ' · con su sí' : ''}`;
  }).join('\n');
}

/** Valida una orden suelta. Devuelve la orden limpia o el motivo del rechazo. */
export function validateOrder(raw: unknown): { order: MesaOrder } | { problem: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { problem: 'Una orden no es un objeto' };
  const value = raw as Record<string, unknown>, kind = value['do'];
  if (typeof kind !== 'string' || !Object.hasOwn(MESA_ORDERS, kind)) return { problem: `Orden desconocida: ${String(kind).slice(0, 40)}` };
  const spec = MESA_ORDERS[kind as MesaOrderKind];
  const extra = Object.keys(value).filter((key) => key !== 'do' && !spec.fields.includes(key as Field));
  if (extra.length) return { problem: `${kind}: campos no permitidos (${extra.join(', ').slice(0, 60)})` };
  const out: Record<string, unknown> = { do: kind };
  for (const field of spec.fields) {
    const given = value[field];
    if (field === 'id') { if (typeof given !== 'string' || !ID.test(given)) return { problem: `${kind}: id inválido` }; out[field] = given; }
    else if (field === 'index') { if (!Number.isInteger(given) || (given as number) < 1 || (given as number) > 9) return { problem: `${kind}: index debe ir de 1 a 9` }; out[field] = given; }
    else {
      const max = field === 'title' ? 120 : 8000;
      // eslint-disable-next-line no-control-regex
      if (typeof given !== 'string' || !given.trim() || given.length > max || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(given)) return { problem: `${kind}: ${field} inválido` };
      out[field] = given.trim();
    }
  }
  return { order: out as unknown as MesaOrder };
}

export interface ParsedReply {
  /** La respuesta sin los bloques de órdenes: lo que se le enseña a Carlos. */
  text: string;
  orders: MesaOrder[];
  /** Lo que el agente pidió y no se aceptó, para decirlo en vez de callarlo. */
  problems: string[];
}

const FENCE = new RegExp('```' + ORDER_FENCE + '[^\\n]*\\n([\\s\\S]*?)```', 'g');

/** Separa el texto de las órdenes. Un bloque ilegible o una orden inválida no ejecutan nada. */
export function parseReply(reply: string): ParsedReply {
  const orders: MesaOrder[] = [], problems: string[] = [];
  const text = reply.replace(FENCE, (_block, body: string) => {
    let parsed: unknown;
    try { parsed = JSON.parse(body); } catch { problems.push('El bloque de órdenes no es JSON válido'); return ''; }
    const list = parsed && typeof parsed === 'object' && Array.isArray((parsed as { orders?: unknown }).orders) ? (parsed as { orders: unknown[] }).orders : undefined;
    if (!list) { problems.push('El bloque de órdenes no trae la lista «orders»'); return ''; }
    for (const raw of list) {
      if (orders.length >= MAX_ORDERS) { problems.push(`Más de ${MAX_ORDERS} órdenes en una respuesta: el resto se ignoró`); break; }
      const result = validateOrder(raw);
      if ('order' in result) orders.push(result.order); else problems.push(result.problem);
    }
    return '';
  }).replace(/\n{3,}/g, '\n\n').trim();
  return { text, orders, problems };
}
