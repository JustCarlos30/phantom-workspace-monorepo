/**
 * Las conversaciones del proyecto abierto, al día con los eventos `chat.update` del host en vez de releer
 * `chat.get` en cada cambio. Es la misma regla que aplica la app anterior (`src/hooks/chatState.js` y
 * `eventHub.js` del host): los mensajes se insertan o sustituyen por id; mientras una respuesta se transmite,
 * el host manda el mensaje entero como mucho una vez por segundo (`revision`) y entre medias solo la diferencia
 * (`delta`, con `from`/`rev`). Un delta que no encaja con la base guardada se descarta: el siguiente mensaje
 * entero lo corrige. No conoce a Electron ni al socket.
 *
 * Cada conversación y cada mensaje conservan su identidad mientras no cambian: así quien publica sabe qué
 * mandar y la ventana qué volver a pintar.
 */
import type { ChatDocument } from '../shared/workspace';

type Message = ChatDocument['messages'][number];
type Raw = Record<string, unknown>;
/** Lo que un evento puede cambiar además de los mensajes. */
export type ChatPatch = Partial<Pick<ChatDocument, 'running' | 'operation' | 'meta' | 'queue' | 'compactions'>>;

export interface ChatParsers {
  /** Valida un mensaje con el mismo esquema que `chat.get`. Lanza si el host envía otra cosa. */
  message(value: unknown): Message;
  /** Valida los campos sueltos del evento (`running`, `operation`, `meta`, `queue`). */
  patch(value: unknown): ChatPatch;
}

/**
 * Qué pasó con un evento: `changed` (la conversación cambió), `same` (no trae nada nuevo), `skipped` (un delta
 * sin su base: se espera al siguiente mensaje entero) o `reload` (hay que pedir `chat.get`: conversación
 * desconocida, reiniciada, de otro proveedor o con un contenido que no se entiende).
 */
export type ChatApplied = 'changed' | 'same' | 'skipped' | 'reload';

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Dos versiones de un mensaje cuyas partes ya comparten identidad donde no cambiaron. */
const sameMessage = (a: Message, b: Message) => a.parts.length === b.parts.length && a.parts.every((part, index) => part === b.parts[index]) && same({ ...a, parts: 0 }, { ...b, parts: 0 });
const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);

/** El mensaje que resulta de aplicar un `delta` del host a su base; `null` si no encaja (`shared/chat-delta.mjs` del host). */
export function applyMessageDelta(base: Raw, delta: Raw): Raw | null {
  const length = delta['length'], changes = delta['parts'];
  if (base['id'] !== delta['id'] || !Array.isArray(changes) || typeof length !== 'number' || !Number.isInteger(length) || length < 0) return null;
  const parts: unknown[] = (Array.isArray(base['parts']) ? base['parts'] : []).slice(0, length);
  while (parts.length < length) parts.push(undefined);
  for (const entry of changes as unknown[]) {
    if (!isObject(entry)) return null;
    const index = entry['i'];
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= length) return null;
    if (typeof entry['append'] === 'string') {
      const old = parts[index];
      if (!isObject(old) || typeof old['text'] !== 'string') return null;
      parts[index] = { ...old, text: old['text'] + entry['append'] };
    } else parts[index] = entry['part'];
  }
  if (parts.some(part => part === undefined)) return null;
  return { ...(isObject(delta['fields']) ? delta['fields'] : {}), id: delta['id'], parts };
}

export class ChatFeed {
  private readonly chats = new Map<string, ChatDocument>();
  /** Último mensaje entero (o reconstruido) por conversación e id de mensaje, con su revisión: la base del siguiente delta. */
  private readonly bases = new Map<string, Map<string, { rev: number; message: Raw }>>();
  /** Cada parte ya validada, por la parte del host de la que salió: un delta deja intactas las que no toca. */
  private readonly parts = new WeakMap<object, Raw>();
  constructor(private readonly parse: ChatParsers) {}

  get(id: string): ChatDocument | undefined { return this.chats.get(id); }
  has(id: string): boolean { return this.chats.has(id); }
  ids(): string[] { return [...this.chats.keys()]; }
  drop(id: string) { this.chats.delete(id); this.bases.delete(id); }
  clear() { this.chats.clear(); this.bases.clear(); }
  /** Se perdieron eventos (el host se desconectó): ningún delta posterior encaja con lo guardado. */
  forgetBases() { this.bases.clear(); }

  /**
   * Una lectura completa (`chat.get`). Lo que no cambió conserva su identidad: la conversación entera si es
   * igual, o cada mensaje que sigue igual en su sitio. Devuelve si cambió algo.
   */
  load(id: string, chat: ChatDocument): boolean {
    const old = this.chats.get(id);
    if (!old) { this.chats.set(id, chat); return true; }
    let shared = old.messages.length === chat.messages.length;
    const messages = chat.messages.map((message, index) => {
      const before = old.messages[index];
      if (before && before.id === message.id && same(before, message)) return before;
      shared = false; return message;
    });
    const { messages: _old, ...rest } = old, { messages: _new, ...next } = chat;
    if (shared && same(rest, next)) return false;
    this.chats.set(id, { ...chat, messages: shared ? old.messages : messages });
    return true;
  }

  /**
   * Las partes de `message` que no cambiaron pasan a ser los objetos de antes: las que el delta no tocó (misma
   * parte del host) o, en un mensaje entero, las que dicen lo mismo en el mismo sitio. Así un turno largo que
   * transmite solo manda por IPC, y solo vuelve a pintar, la parte que crece.
   */
  private share(raw: unknown, message: Message, before: Message | undefined) {
    const sources: unknown[] = isObject(raw) && Array.isArray(raw['parts']) ? raw['parts'] : [];
    message.parts = message.parts.map((part, index) => {
      const source = sources[index], known = isObject(source) ? this.parts.get(source) : undefined;
      if (known) return known;
      const old = before?.parts[index], value = old && same(old, part) ? old : part;
      if (isObject(source)) this.parts.set(source, value);
      return value;
    });
  }

  /** Aplica un evento `chat.update` de la conversación `event.nodeId`. */
  apply(event: Raw): ChatApplied {
    const id = event['nodeId'];
    if (typeof id !== 'string') return 'same';
    let incoming: unknown[];
    const delta = event['delta'];
    if (isObject(delta)) {
      const node = this.bases.get(id), base = typeof delta['id'] === 'string' ? node?.get(delta['id']) : undefined;
      const message = base && base.rev === delta['from'] && typeof delta['rev'] === 'number' ? applyMessageDelta(base.message, delta) : null;
      if (!node || !message) return 'skipped';
      node.set(String(message['id']), { rev: delta['rev'] as number, message });
      incoming = [message];
    } else {
      incoming = Array.isArray(event['messages']) ? event['messages'] : [];
      const revision = event['revision'];
      if (typeof revision === 'number' && Number.isInteger(revision) && event['running'] !== false) {
        const node = this.bases.get(id) ?? new Map<string, { rev: number; message: Raw }>();
        for (const message of incoming) if (isObject(message) && typeof message['id'] === 'string') node.set(message['id'], { rev: revision, message });
        if (node.size) this.bases.set(id, node);
      }
    }
    if (event['running'] === false || event['reset']) this.bases.delete(id);
    const chat = this.chats.get(id);
    if (!chat || event['reset'] || event['provider'] !== chat.provider) return 'reload';

    let messages = chat.messages, patch: ChatPatch;
    try {
      for (const raw of incoming) {
        const message = this.parse.message(raw);
        let index = messages.length - 1;
        while (index >= 0 && messages[index]!.id !== message.id) index--;
        this.share(raw, message, messages[index]);
        if (index >= 0 && sameMessage(messages[index]!, message)) continue;
        if (messages === chat.messages) messages = [...messages];
        if (index >= 0) messages[index] = message; else messages.push(message);
      }
      patch = this.parse.patch({
        ...(typeof event['running'] === 'boolean' ? { running: event['running'] } : {}),
        ...(event['operation'] !== undefined ? { operation: event['operation'] } : {}),
        ...(event['meta'] !== undefined && event['meta'] !== null ? { meta: event['meta'] } : {}),
        ...(event['queue'] !== undefined && event['queue'] !== null ? { queue: event['queue'] } : {}),
        ...(Array.isArray(event['compactions']) ? { compactions: event['compactions'] } : {}),
      });
    } catch { return 'reload'; }
    const next: ChatDocument = { ...chat, messages };
    let changed = messages !== chat.messages;
    for (const key of ['running', 'operation', 'meta', 'queue', 'compactions'] as const) {
      if (!(key in patch) || same(chat[key], patch[key])) continue;
      (next as unknown as Raw)[key] = patch[key]; changed = true;
    }
    if (!changed) return 'same';
    this.chats.set(id, next);
    return 'changed';
  }
}
