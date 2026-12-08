/**
 * Modelo de los objetos del lienzo en la mesa: del documento guardado (`shared/canvas-objects`) a lo que
 * pintan los nodos del sistema de diseño, y lo que se deduce de los datos reales (qué cuelga de qué sesión,
 * qué recibió el agente, qué encierra un grupo). Sin React ni DOM: se prueba con `node --test`.
 */
import { contains, type CanvasGroup, type GroupMember } from '@ds/patterns/canvas/group';
import { noteTitle, OBJECT_GAP, ownerOf, type BrowserObject, type Box, type ImageObject, type NoteObject } from '@ds/patterns/canvas/objects';
import type { MapItem } from '@ds/patterns/mesa/model';
import { attachmentStage, deliveryMessage, sessionState, type Session, type SessionAttachment } from '@ds/patterns/session/model';
import type { CanvasObjectDocument, GroupDocument, ImageDocument, NoteDocument } from '../../../shared/canvas-objects';

/* ---------- Qué se ve ---------- */

/** El objeto es del espacio activo. Sin espacios (el host aún no los publica), solo lo que no pertenece a ninguno. */
export const inSpace = (doc: CanvasObjectDocument, spaceId: string | undefined) => (doc.spaceId ?? '') === (spaceId ?? '');

/** Lo que se pinta: los objetos del espacio que no están cerrados. Los grupos van primero (quedan debajo). */
export function shownObjects(docs: readonly CanvasObjectDocument[], spaceId: string | undefined): CanvasObjectDocument[] {
  const shown = docs.filter((doc) => inSpace(doc, spaceId) && !doc.hidden);
  return [...shown.filter((doc) => doc.kind === 'group'), ...shown.filter((doc) => doc.kind !== 'group')];
}

export function objectTitle(doc: CanvasObjectDocument): string {
  return doc.kind === 'note' ? noteTitle(doc.markdown) : doc.title;
}

const MAP_KIND = { note: 'note', image: 'image', browser: 'browser', group: 'group' } as const;

/** La sección «En el lienzo» de la barra: también lo cerrado, que se reabre al elegirlo. */
export function mapItemsOf(docs: readonly CanvasObjectDocument[], projectId: string, spaceId: string | undefined): MapItem[] {
  return docs
    .filter((doc) => inSpace(doc, spaceId))
    .map((doc) => ({ id: doc.id, kind: MAP_KIND[doc.kind], title: doc.hidden ? `${objectTitle(doc)} (cerrado)` : objectTitle(doc), projectId }));
}

/* ---------- Dónde nace ---------- */

const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Baja la caja hasta que no pise nada: un objeto nuevo nunca nace encima de otro. */
export function settle(box: Box, taken: readonly Box[]): Box {
  const out = { ...box };
  for (let guard = 0; guard < 64; guard += 1) {
    const hit = taken.find((other) => overlaps(out, other));
    if (!hit) return out;
    out.y = hit.y + hit.height + OBJECT_GAP;
  }
  return out;
}

/** Centrada en un punto del plano. */
export const centered = (at: { x: number; y: number }, size: { width: number; height: number }): Box => ({ x: Math.round(at.x - size.width / 2), y: Math.round(at.y - size.height / 2), ...size });

/** La sesión cuyo nodo contiene el punto (soltar un objeto encima la convierte en su dueña). */
export function sessionAt(point: { x: number; y: number }, boxes: ReadonlyMap<string, Box>): string | undefined {
  for (const [id, box] of boxes) if (point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height) return id;
  return undefined;
}

/* ---------- Hace cuánto ---------- */

/** «ahora», «5 min», «2 h», «3 d»: el formato de `updated` y `age` del sistema de diseño. Sin fecha, cadena vacía. */
export function ageOf(iso: string | undefined, now: number): string {
  const at = iso ? Date.parse(iso) : Number.NaN;
  if (!Number.isFinite(at)) return '';
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} d`;
}

/* ---------- Documento → nodo ---------- */

const owner = (doc: { owner?: string }, sessions: readonly Session[]) => {
  const session = doc.owner ? sessions.find((item) => item.id === doc.owner) : undefined;
  return session ? { owner: ownerOf(session) } : {};
};

/** Los hilos de comentarios aún no se leen del host (`comment.*`): la lista va vacía, no inventada. */
const NO_THREADS: never[] = [];

export function toNote(doc: NoteDocument, sessions: readonly Session[], now: number): NoteObject {
  return { id: doc.id, kind: 'note', markdown: doc.markdown, updated: ageOf(doc.updatedAt, now), threads: NO_THREADS, ...owner(doc, sessions) };
}

export function toImage(doc: ImageDocument, src: string, sessions: readonly Session[], now: number): ImageObject {
  /* Sin tamaño natural (imagen de la app anterior), la proporción sobre una base de 1000 px: solo ordena el marco. */
  const natural = doc.natural ?? { width: 1000, height: Math.round(1000 / (doc.aspect ?? 4 / 3)) };
  return {
    id: doc.id,
    kind: 'image',
    src,
    alt: doc.title,
    width: natural.width,
    height: natural.height,
    origin: doc.origin,
    source: doc.source ?? doc.title,
    age: ageOf(doc.createdAt, now),
    threads: NO_THREADS,
    ...(doc.why ? { why: doc.why } : {}),
    ...owner(doc, sessions),
  };
}

/** Lo que la página viva le cuenta al nodo: título, si carga y si hay historial. */
export interface BrowserLive {
  title?: string;
  url?: string;
  loading?: boolean;
  canBack?: boolean;
  canForward?: boolean;
}

export function toBrowser(doc: { id: string; title: string; url: string; owner?: string }, live: BrowserLive | undefined, seenAt: number, sessions: readonly Session[] = []): BrowserObject {
  return {
    id: doc.id,
    kind: 'browser',
    title: live?.title || doc.title,
    url: live?.url ?? doc.url,
    source: 'web',
    seenAt,
    threads: NO_THREADS,
    ...owner(doc, sessions),
    ...(live?.loading ? { loading: true } : {}),
    ...(live?.canBack ? { canBack: true } : {}),
    ...(live?.canForward ? { canForward: true } : {}),
  };
}

/* ---------- Grupos ---------- */

/** Lo que el marco encierra: sesiones y objetos cuyo centro cae dentro. Sale de las cajas reales, no de una lista guardada. */
export function membersOf(group: GroupDocument, docs: readonly CanvasObjectDocument[], sessions: readonly Session[], sessionBoxes: ReadonlyMap<string, Box>): GroupMember[] {
  const inside: GroupMember[] = [];
  for (const session of sessions) {
    const box = sessionBoxes.get(session.id);
    if (!box || !contains(group, box)) continue;
    const state = sessionState(session);
    inside.push({ id: session.id, kind: 'session', title: session.title, tone: state.tone, needsYou: state.needsYou });
  }
  for (const doc of docs) {
    if (doc.id === group.id || doc.kind === 'group' || doc.hidden || !inSpace(doc, group.spaceId) || !contains(group, doc)) continue;
    inside.push({ id: doc.id, kind: doc.kind, title: objectTitle(doc) });
  }
  return inside;
}

export function toGroup(doc: GroupDocument, members: readonly GroupMember[]): CanvasGroup {
  return { id: doc.id, title: doc.title, tone: doc.tone, x: doc.x, y: doc.y, width: doc.width, height: doc.height, collapsed: doc.collapsed, members };
}

/* ---------- Contexto: lo colgado de una sesión ---------- */

/** Lo que solo sabe esta ventana de las entregas: qué pidió escribir y qué rechazó el host. */
export interface DeliveryLocal {
  /** `id@versión` que ya se pidió escribir en la sesión: no se repite. */
  sent: ReadonlySet<string>;
  /** Entregas que el host rechazó, con su motivo literal. */
  failed: ReadonlyMap<string, { version: number; reason: string }>;
}

export const deliveryKey = (id: string, version: number) => `${id}@${version}`;

const MARK = /\[phantom:adjunto (\S+) v(\d+)\]/g;

/**
 * Lo que consta en la conversación del host: por objeto, la última versión que entró como mensaje del usuario
 * (y en qué turno) y la que espera en la cola. Es la evidencia de la entrega: no se da por recibida sin ella.
 */
export function deliveriesIn(session: Pick<Session, 'messages' | 'queue'>): ReadonlyMap<string, { received?: { version: number; turn: number }; queued?: number }> {
  /* Rendimiento: se pide por cada sesión en cada pintado; con los mismos mensajes y la misma cola, la respuesta es la misma. */
  const known = delivered.get(session.messages);
  if (known && known.queue === session.queue) return known.found;
  const found = new Map<string, { received?: { version: number; turn: number }; queued?: number }>();
  const entry = (id: string) => found.get(id) ?? found.set(id, {}).get(id)!;
  let turn = 0;
  for (const message of session.messages) {
    if (message.role !== 'user') continue;
    turn += 1;
    for (const part of message.parts) {
      if (part.type !== 'text') continue;
      for (const match of part.text.matchAll(MARK)) {
        const version = Number(match[2]);
        const slot = entry(match[1]!);
        if (!slot.received || version >= slot.received.version) slot.received = { version, turn };
      }
    }
  }
  for (const item of session.queue ?? []) {
    for (const match of item.text.matchAll(MARK)) {
      const slot = entry(match[1]!);
      slot.queued = Math.max(slot.queued ?? 0, Number(match[2]));
    }
  }
  delivered.set(session.messages, { queue: session.queue, found });
  return found;
}
const delivered = new WeakMap<object, { queue: Session['queue']; found: Map<string, { received?: { version: number; turn: number }; queued?: number }> }>();

type Owned = NoteDocument | ImageDocument;
const isOwned = (doc: CanvasObjectDocument): doc is Owned => doc.kind === 'note' || doc.kind === 'image';

/** Lo colgado de una sesión, con el estado de su entrega. Lo cerrado sigue colgado: «Cerrar» no lo suelta. */
export function attachmentsOf(session: Session, docs: readonly CanvasObjectDocument[], local: DeliveryLocal): SessionAttachment[] {
  const seen = deliveriesIn(session);
  return docs.filter(isOwned).filter((doc) => doc.owner === session.id).map((doc) => {
    const delivery = seen.get(doc.id);
    const failed = local.failed.get(doc.id);
    /* Lo que consta: en la conversación o, si el host ya la recortó, lo anotado en el objeto. */
    const received = [delivery?.received, doc.delivered].filter((item) => item !== undefined).sort((a, b) => b.version - a.version)[0];
    const waiting = delivery?.queued === doc.version || (local.sent.has(deliveryKey(doc.id, doc.version)) && received?.version !== doc.version);
    return {
      id: doc.id,
      kind: doc.kind,
      title: objectTitle(doc),
      via: doc.via ?? 'mention',
      version: doc.version,
      ...(received ? { received } : {}),
      ...(waiting ? { sending: { version: doc.version } } : {}),
      ...(failed && failed.version === doc.version ? { failed } : {}),
      ...(doc.kind === 'image' && doc.path ? { file: doc.path.split('/').pop()! } : {}),
      ...(doc.kind === 'image' && doc.natural ? { size: doc.natural } : {}),
    };
  });
}

/** Entregas vistas en la conversación que el objeto aún no tiene anotadas: lo que hay que guardar en él. */
export function confirmedDeliveries(sessions: readonly Session[], docs: readonly CanvasObjectDocument[]): { id: string; delivered: { version: number; turn: number } }[] {
  const out: { id: string; delivered: { version: number; turn: number } }[] = [];
  for (const session of sessions) {
    const seen = deliveriesIn(session);
    for (const doc of docs) {
      if (!isOwned(doc) || doc.owner !== session.id) continue;
      const received = seen.get(doc.id)?.received;
      if (received && received.version <= doc.version && received.version > (doc.delivered?.version ?? 0)) out.push({ id: doc.id, delivered: received });
    }
  }
  return out;
}

/** Notas e imágenes que aún no cuelgan de esta sesión: lo que ofrece `@` en su campo. */
export function attachableFor(sessionId: string, docs: readonly CanvasObjectDocument[], spaceId: string | undefined): { id: string; kind: 'note' | 'image'; title: string }[] {
  return docs.filter(isOwned).filter((doc) => doc.owner !== sessionId && !doc.hidden && inSpace(doc, spaceId)).map((doc) => ({ id: doc.id, kind: doc.kind, title: objectTitle(doc) }));
}

/** El mensaje que entrega una pieza a su sesión, o el motivo por el que no se puede escribir. */
export function deliveryOf(doc: Owned, attachment: SessionAttachment): { text: string } | { reason: string } {
  if (doc.kind === 'note') return { text: deliveryMessage(attachment, { markdown: doc.markdown }) };
  if (!doc.path) return { reason: 'La imagen no tiene un archivo que el agente pueda leer' };
  const at = doc.path.lastIndexOf('/');
  return { text: deliveryMessage(attachment, { dir: doc.path.slice(0, at), ...(doc.why ? { why: doc.why } : {}) }) };
}

/**
 * Lo que toca escribir ahora: piezas colgadas cuya versión vigente ni consta en la conversación ni se pidió ya.
 * Con la sesión sin conexión no sale nada; con un turno en marcha, el host lo deja en su cola. Una nota vacía
 * no se entrega: no hay nada que leer.
 */
export function dueDeliveries(sessions: readonly Session[], docs: readonly CanvasObjectDocument[], local: DeliveryLocal): { sessionId: string; doc: Owned; attachment: SessionAttachment }[] {
  const due: { sessionId: string; doc: Owned; attachment: SessionAttachment }[] = [];
  for (const session of sessions) {
    if (session.offline) continue;
    for (const attachment of attachmentsOf(session, docs, local)) {
      const stage = attachmentStage(attachment);
      if (stage !== 'pending' && stage !== 'changed') continue;
      const doc = docs.find((item) => item.id === attachment.id);
      if (!doc || !isOwned(doc) || (doc.kind === 'note' && !doc.markdown.trim())) continue;
      due.push({ sessionId: session.id, doc, attachment });
    }
  }
  return due;
}
