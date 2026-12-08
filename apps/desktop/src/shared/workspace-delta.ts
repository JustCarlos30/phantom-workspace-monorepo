/**
 * La foto del proyecto por IPC, en incrementos. El main guarda la foto entera; a la ventana le manda solo lo que
 * cambió desde la última que envió: los campos distintos, las sesiones distintas y, de cada una, los mensajes a
 * partir del primero que cambió. La ventana reconstruye la foto y conserva la identidad de lo que no cambió
 * (sesiones y mensajes), que es lo que deja a React saltarse lo que sigue igual.
 *
 * Puro y sin estado: `snapshotDelta` corre en el main y `applyWorkspaceDelta` en el renderer.
 */
import type { ChatDocument, SessionDocument, WorkspaceSnapshot } from './workspace';

type Message = ChatDocument['messages'][number];
const FIELDS = ['status', 'project', 'models', 'objects', 'comments', 'layout', 'projects', 'extras'] as const;
type Field = typeof FIELDS[number];

export interface SessionDelta {
  id: string;
  title: string;
  side?: SessionDocument['side'];
  chat: Omit<ChatDocument, 'messages'>;
  /** Cuántos mensajes del principio siguen igual que en la foto base. */
  keep: number;
  /** Los mensajes desde ahí hasta el final. */
  messages: Message[];
  /**
   * El primero de `messages` es el mismo mensaje que había en esa posición y conserva sus primeras `parts` partes:
   * solo trae las siguientes (una respuesta larga que se transmite solo cambia por el final).
   */
  parts?: number;
}
export interface WorkspaceDelta {
  revision: number;
  /** Revisión de la foto sobre la que se aplica. `null`: no necesita base, lo trae todo. */
  base: number | null;
  fields: Partial<Pick<WorkspaceSnapshot, Field>>;
  /** Ids de las sesiones en su orden; falta si no cambió. */
  order?: string[];
  sessions: SessionDelta[];
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

function sessionDelta(before: SessionDocument | undefined, session: SessionDocument): SessionDelta {
  const { messages, ...chat } = session.chat, old = before?.chat.messages ?? [];
  let keep = 0;
  while (keep < old.length && keep < messages.length && old[keep] === messages[keep]) keep++;
  const tail = messages.slice(keep), first = tail[0], was = old[keep];
  let parts = 0;
  if (first && was && was.id === first.id) while (parts < was.parts.length && parts < first.parts.length && was.parts[parts] === first.parts[parts]) parts++;
  if (first && parts > 0) tail[0] = { ...first, parts: first.parts.slice(parts) };
  return { id: session.id, title: session.title, ...(session.side ? { side: session.side } : {}), chat, keep, messages: tail, ...(parts > 0 ? { parts } : {}) };
}

/** Lo que hay que mandar para pasar de `before` (la última foto enviada) a `next`. Sin `before`, todo. */
export function snapshotDelta(before: WorkspaceSnapshot | undefined, next: WorkspaceSnapshot): WorkspaceDelta {
  const fields: Partial<Pick<WorkspaceSnapshot, Field>> = {};
  for (const key of FIELDS) if (!before || !same(before[key], next[key])) Object.assign(fields, { [key]: next[key] });
  const known = new Map(before?.sessions.map(session => [session.id, session]));
  const order = !before || before.sessions.length !== next.sessions.length || next.sessions.some((session, index) => before.sessions[index]!.id !== session.id);
  return {
    revision: next.revision, base: before ? before.revision : null, fields,
    ...(order ? { order: next.sessions.map(session => session.id) } : {}),
    sessions: next.sessions.filter(session => known.get(session.id) !== session).map(session => sessionDelta(known.get(session.id), session)),
  };
}

/** ¿El incremento no trae nada? El main no lo envía. */
export const emptyDelta = (delta: WorkspaceDelta) => delta.base !== null && !delta.order && delta.sessions.length === 0 && Object.keys(delta.fields).length === 0;

/**
 * La foto que resulta de aplicar `delta` a `before`. `null` si no encaja (falta la base o es de otra revisión):
 * quien recibe pide entonces la foto entera.
 */
export function applyWorkspaceDelta(before: WorkspaceSnapshot | undefined, delta: WorkspaceDelta): WorkspaceSnapshot | null {
  if (delta.base !== null && (!before || before.revision !== delta.base)) return null;
  const base = delta.base === null ? undefined : before;
  const known = new Map(base?.sessions.map(session => [session.id, session]));
  for (const change of delta.sessions) {
    const old = known.get(change.id), messages = old?.chat.messages ?? [];
    if (change.keep > messages.length) return null;
    const untouched = old && change.keep === messages.length && change.messages.length === 0;
    const tail = change.messages;
    if (change.parts) {
      const was = messages[change.keep], first = tail[0];
      if (!was || !first || was.id !== first.id || was.parts.length < change.parts) return null;
      tail[0] = { ...first, parts: [...was.parts.slice(0, change.parts), ...first.parts] };
    }
    known.set(change.id, { id: change.id, title: change.title, ...(change.side ? { side: change.side } : {}), chat: { ...change.chat, messages: untouched ? messages : [...messages.slice(0, change.keep), ...tail] } });
  }
  const sessions: SessionDocument[] = [];
  for (const id of delta.order ?? base?.sessions.map(session => session.id) ?? []) {
    const session = known.get(id);
    if (!session) return null;
    sessions.push(session);
  }
  if (!base) {
    const { status, project, models, objects, comments, layout, projects } = delta.fields;
    if (!status || project === undefined || !models || !objects || !comments || !layout || !projects) return null;
    return { revision: delta.revision, status, project, models, objects, comments, layout, projects, ...('extras' in delta.fields ? { extras: delta.fields.extras } : {}), sessions };
  }
  return { ...base, ...delta.fields, revision: delta.revision, sessions };
}
