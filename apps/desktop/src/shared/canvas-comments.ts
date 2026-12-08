/**
 * Comentarios del lienzo: hilos clavados en un punto del plano o sobre un nodo (sesión u objeto). Es el
 * documento que cruza el IPC y el modelo puro que lo ordena; los guarda el host (`comment.*`), los mismos que
 * ve la app anterior. Sin Electron, sin React y sin validadores: se prueba con `node --test`.
 */

export interface CommentMessage {
  id: string;
  author: string;
  text: string;
  /** ISO 8601. */
  createdAt: string;
}

/** Entrega de un hilo al agente del proyecto (lo hace el host cuando el texto nombra a `@phantom`). */
export interface CommentHandoff {
  status: 'sending' | 'sent' | 'queued' | 'failed' | 'uncertain';
  error?: string;
}

export interface CanvasCommentDocument {
  id: string;
  /** Posición en la lista del proyecto, desde 1: el número con el que el host lo nombra al agente («#3»). */
  number: number;
  /** El nodo sobre el que está clavado; `null` si es del lienzo. */
  nodeId: string | null;
  /** Sobre un nodo, fracción de su caja (0–1); en el lienzo, coordenadas del plano. */
  x: number;
  y: number;
  /** Espacio de un hilo del lienzo; el de un nodo es el de su nodo. */
  spaceId?: string;
  resolved: boolean;
  /** El primero es el comentario; los demás, respuestas y encargos. */
  messages: CommentMessage[];
  handoff?: CommentHandoff;
}

export type CommentCommand =
  | { type: 'add'; nodeId?: string; x: number; y: number; spaceId?: string; text: string }
  | { type: 'reply'; id: string; text: string }
  | { type: 'resolve'; id: string; resolved: boolean }
  | { type: 'remove'; id: string }
  /** Envía el hilo a una sesión del proyecto y lo anota en el hilo. */
  | { type: 'assign'; id: string; sessionId: string };

export const COMMENT_LIMITS = { text: 4000, messages: 100 } as const;

/* ---------- Encargo a una sesión ---------- */

/**
 * El host no guarda a quién se encargó un hilo: se anota como una respuesta del propio hilo, con este autor y
 * un texto que también se lee en la app anterior. De ahí sale el encargado al releer.
 */
export const ASSIGN_AUTHOR = 'Encargo';
const ASSIGN_TEXT = /^Encargado a «([\s\S]*)» · sesión ([\w:-]{1,200})$/;

export const assignNote = (sessionId: string, title: string) => `Encargado a «${title.replace(/[«»]/g, '').slice(0, 200)}» · sesión ${sessionId}`;

/** A quién se encargó por última vez, o `undefined` si a nadie. */
export function assigneeOf(comment: Pick<CanvasCommentDocument, 'messages'>): { sessionId: string; title: string; at: string } | undefined {
  for (let index = comment.messages.length - 1; index > 0; index -= 1) {
    const message = comment.messages[index]!;
    const match = message.author === ASSIGN_AUTHOR ? ASSIGN_TEXT.exec(message.text) : null;
    if (match) return { sessionId: match[2]!, title: match[1]!, at: message.createdAt };
  }
  return undefined;
}

/** Las respuestas de verdad: sin el comentario inicial ni las anotaciones de encargo. */
export const repliesOf = (comment: Pick<CanvasCommentDocument, 'messages'>): CommentMessage[] => comment.messages.slice(1).filter((message) => message.author !== ASSIGN_AUTHOR);

/** Dónde está clavado, dicho para quien recibe el encargo. */
export interface CommentPlace {
  /** Sobre qué: «la nota “Plan”», «la sesión “Arreglar login”». Sin él, es un punto del lienzo. */
  on?: string;
}

/**
 * Lo que recibe la sesión a la que se encarga un hilo: dónde está, qué se dijo y qué se espera. Lleva la marca
 * `[phantom:comentario <id>]` para reconocer la entrega en la conversación.
 */
export function assignBrief(comment: CanvasCommentDocument, place: CommentPlace): string {
  const where = place.on ? `sobre ${place.on}, al ${Math.round(comment.x * 100)} % desde la izquierda y al ${Math.round(comment.y * 100)} % desde arriba` : `en el lienzo, en (${Math.round(comment.x)}, ${Math.round(comment.y)})`;
  return [
    `[phantom:comentario ${comment.id}]`,
    `Te encargo el comentario #${comment.number} del lienzo, clavado ${where}.`,
    '',
    'Hilo:',
    ...comment.messages.filter((message) => message.author !== ASSIGN_AUTHOR).map((message) => `- ${message.author}: ${message.text}`),
    '',
    'Haz lo que pide y cuenta aquí qué hiciste. No lo des por resuelto: eso lo decide quien lo escribió.',
  ].join('\n');
}

/* ---------- Qué se ve ---------- */

/** Espacio de un hilo: el de su nodo si está clavado en uno; si no, el suyo. `undefined` si su nodo ya no existe. */
export function commentSpace(comment: CanvasCommentDocument, spaceOfNode: (id: string) => string | undefined): string | undefined {
  return comment.nodeId ? spaceOfNode(comment.nodeId) : (comment.spaceId ?? '');
}

/** Punto del plano donde va el pin: el suyo, o el que le toca dentro de la caja de su nodo. */
export function pinPoint(comment: CanvasCommentDocument, box: { x: number; y: number; width: number; height: number } | undefined): { x: number; y: number } | undefined {
  if (!comment.nodeId) return { x: comment.x, y: comment.y };
  return box ? { x: box.x + box.width * comment.x, y: box.y + box.height * comment.y } : undefined;
}

/** Hace cuánto, ya escrito («ahora», «12 min», «3 h», «2 d»). */
export function commentAge(iso: string, now: number): string {
  const elapsed = now - Date.parse(iso);
  if (!Number.isFinite(elapsed) || elapsed < 60_000) return 'ahora';
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} d`;
}
