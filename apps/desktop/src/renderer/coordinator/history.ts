/**
 * El historial de la isla al reabrir la app: los turnos que el host guarda en la conversación del coordinador
 * (`chat.get` de `phantom:<proyecto>`), como los pinta `Phantom`. Puro: sin React ni DOM.
 * Solo texto: las órdenes de entonces no se vuelven a ofrecer ni se dan por hechas.
 */
import { stripProtocol } from '../../shared/coordinator';
import { parseReply } from '../../shared/mesa-orders';
import type { ChatDocument } from '../../shared/workspace';

export interface HistoryTurn {
  id: string;
  role: 'user' | 'phantom';
  text: string;
}

type Message = ChatDocument['messages'][number];
const textOf = (message: Message) => message.parts.flatMap((part) => part['type'] === 'text' && typeof part['text'] === 'string' ? [part['text']] : []).join('\n');

/**
 * Los turnos ya terminados de un hilo. Se omiten los mensajes automáticos de la app (preámbulo solo, resumen y
 * reinicio por compactación) con su respuesta, y la respuesta que aún se está escribiendo.
 */
export function historyTurns(chat: ChatDocument | null | undefined): HistoryTurn[] {
  const turns: HistoryTurn[] = [];
  let automatic = false;
  for (const [index, message] of (chat?.messages ?? []).entries()) {
    const id = `h-${message.id || index}`;
    if (message.role === 'user') {
      const text = stripProtocol(textOf(message));
      automatic = !text;
      if (text) turns.push({ id, role: 'user', text });
      continue;
    }
    if (automatic || message.status === 'streaming') continue;
    const parsed = parseReply(textOf(message));
    const notes = [
      ...(parsed.orders.length ? [parsed.orders.length === 1 ? 'Pidió una orden de mesa.' : `Pidió ${parsed.orders.length} órdenes de mesa.`] : []),
      ...(message.status === 'error' ? ['La respuesta terminó con error.'] : message.status === 'stopped' ? ['La respuesta se detuvo.'] : []),
    ];
    const text = [parsed.text, ...notes].filter(Boolean).join('\n\n');
    if (text) turns.push({ id, role: 'phantom', text });
  }
  return turns;
}
