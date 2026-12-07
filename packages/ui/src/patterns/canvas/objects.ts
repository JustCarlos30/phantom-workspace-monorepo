/**
 * Objetos del lienzo que no son sesiones: navegador, nota e imagen.
 * Comparten anatomía con `SessionNode` (cabecera, tres bandas, menú y comentarios) y un dueño opcional:
 * la sesión que los lanzó o de la que cuelgan. Estado: alpha.
 *
 * Estado local de la UI y del host: el harness no conoce estos objetos.
 */
import type { StatusKey } from '../../components/Status/Status';
import { sessionState, type Session } from '../session/model';

export type CanvasObjectKind = 'browser' | 'note' | 'image';

/* ---------- Caja y sitio ---------- */

/**
 * Caja de cada objeto en unidades del plano. La misma en las tres bandas, como la sesión: al cruzar
 * un umbral cambia lo que cuenta, no dónde está. La interfaz, el host y la CLI leen de aquí
 * (inconsistencia 8: hoy cada uno tiene su medida).
 */
export const OBJECT_NODE_SIZE = {
  browser: { width: 640, height: 500 },
  compare: { width: 1040, height: 760 },
  note: { width: 360, height: 420 },
  image: { width: 480, height: 380 },
} as const;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Aire entre un objeto y su sesión, en unidades del plano. */
export const OBJECT_GAP = 48;

const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Dónde nace un objeto con dueño: a la derecha de su sesión, alineado arriba; si está ocupado, debajo del
 * último que estorba, en la misma columna. Nunca en (0,0) (inconsistencia 8).
 */
export function placeBeside(owner: Box, size: { width: number; height: number }, taken: readonly Box[] = []): Box {
  const box: Box = { x: owner.x + owner.width + OBJECT_GAP, y: owner.y, ...size };
  for (let guard = 0; guard < 64; guard += 1) {
    const hit = taken.find((other) => overlaps(box, other));
    if (!hit) return box;
    box.y = hit.y + hit.height + OBJECT_GAP;
  }
  return box;
}

/** Puntos de la línea fina hasta la sesión: del canto más cercano de cada caja. */
export function ownerLine(from: Box, to: Box): { x1: number; y1: number; x2: number; y2: number } {
  const fc = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const tc = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  const horizontal = Math.abs(fc.x - tc.x) / (from.width + to.width) >= Math.abs(fc.y - tc.y) / (from.height + to.height);
  if (horizontal) {
    const right = tc.x > fc.x;
    return { x1: right ? from.x + from.width : from.x, y1: fc.y, x2: right ? to.x : to.x + to.width, y2: tc.y };
  }
  const down = tc.y > fc.y;
  return { x1: fc.x, y1: down ? from.y + from.height : from.y, x2: tc.x, y2: down ? to.y : to.y + to.height };
}

/* ---------- Dueño ---------- */

/** La sesión dueña, tal como la pinta el chip «de <sesión>»: su título y el punto de su estado. */
export interface OwnerView {
  id: string;
  title: string;
  tone: StatusKey;
  word: string;
}

export const ownerOf = (session: Session): OwnerView => {
  const state = sessionState(session);
  return { id: session.id, title: session.title, tone: state.tone, word: state.word };
};

/* ---------- Comentarios ---------- */

/** Un hilo: dónde se clavó, qué se pidió, a quién se encargó y cómo acabó. Uno solo para todo el lienzo. */
export interface CommentThread {
  id: string;
  /** Posición del pin sobre el objeto, en fracción de su contenido (0–1). Sin ella, el hilo es del objeto entero. */
  at?: { x: number; y: number };
  author: string;
  text: string;
  /** Hace cuánto, ya escrito («12 min»). */
  age: string;
  replies?: number;
  /** A quién se encargó (`canvas review`): una sesión o Titi. Sin él, sigue abierto. */
  assignee?: { kind: 'session' | 'titi'; title: string };
  /** Cómo va lo encargado, con la palabra de su sesión. */
  outcome?: { tone: StatusKey; word: string };
  resolved?: boolean;
}

export type ThreadStage = 'open' | 'assigned' | 'resolved';

export const threadStage = (thread: CommentThread): ThreadStage => (thread.resolved ? 'resolved' : thread.assignee ? 'assigned' : 'open');

/** «2 abiertos · 1 encargado»: lo que cabe en la banda media. */
export function threadSummary(threads: readonly CommentThread[]): string | null {
  if (!threads.length) return null;
  const count = { open: 0, assigned: 0, resolved: 0 };
  for (const thread of threads) count[threadStage(thread)] += 1;
  const parts = [
    count.open ? `${count.open} ${count.open === 1 ? 'abierto' : 'abiertos'}` : null,
    count.assigned ? `${count.assigned} ${count.assigned === 1 ? 'encargado' : 'encargados'}` : null,
    count.resolved && !count.open && !count.assigned ? `${count.resolved} ${count.resolved === 1 ? 'resuelto' : 'resueltos'}` : null,
  ];
  return parts.filter(Boolean).join(' · ');
}

/** Hilos que aún piden algo (abiertos o encargados sin acabar): son los que cuentan en la cabecera. */
export const liveThreads = (threads: readonly CommentThread[]) => threads.filter((thread) => threadStage(thread) !== 'resolved');

/* ---------- Navegador ---------- */

/**
 * De dónde sale la página. `live`: el servicio del proyecto, una sola instancia en la rama base («En vivo»).
 * `session`: la vista de una sesión, en `<sesión>.<proyecto>.localhost`. `web`: una página cualquiera.
 */
export type BrowserSource = 'live' | 'session' | 'web';

export const BROWSER_SOURCE_LABEL: Record<BrowserSource, string> = {
  live: 'En vivo',
  session: 'Vista de la sesión',
  web: 'Página',
};

/** Ciclo de la vista previa de una sesión. `failed` es el servicio que no arrancó. */
export type PreviewState = 'starting' | 'ready' | 'asleep' | 'failed';

export const PREVIEW_WORD: Record<PreviewState, string> = {
  starting: 'Levantando',
  ready: 'Lista',
  asleep: 'Dormida',
  failed: 'No arrancó',
};

/** Tono de cada fase. Dormida no es un problema: se despierta al mirarla. */
export const PREVIEW_TONE: Record<PreviewState, StatusKey> = {
  starting: 'working',
  ready: 'done',
  asleep: 'paused',
  failed: 'error',
};

export interface BrowserPreview {
  state: PreviewState;
  /** Servicio de compose (`x-phantom`). */
  service: string;
  /** Lo que dice el host: «hace 4 min», «puerto 32774», el motivo del fallo. */
  detail?: string;
}

/** Foto de la página: en el lienzo se enseña la última; la página viva se monta en la app. */
export interface PageSnapshot {
  src: string;
  width: number;
  height: number;
  /** Hace cuánto, ya escrito. */
  age: string;
}

export interface BrowserObject {
  id: string;
  kind: 'browser';
  /** Título de la página. */
  title: string;
  url: string;
  source: BrowserSource;
  /** La sesión que la levantó (`owner` del host o la sesión de la vista del agente). */
  owner?: OwnerView;
  /** `--key` de la vista de un agente; se enseña para distinguir dos vistas de la misma sesión. */
  viewKey?: string;
  preview?: BrowserPreview;
  snapshot?: PageSnapshot;
  canBack?: boolean;
  canForward?: boolean;
  /** Cargando la página. */
  loading?: boolean;
  /** Última vez que alguien la miró (ms). Decide cuál se duerme al pasar el tope. */
  seenAt: number;
  threads: CommentThread[];
}

/** Tope de vistas vivas a la vez (§4, punto 3). Al pasarlo, se duerme la más vieja. */
export const LIVE_VIEW_CAP = 4;

/**
 * Quién sigue vivo y quién se duerme. «En vivo» no cuenta para el tope: es una sola instancia del
 * proyecto. De las vistas de sesión que no estén dormidas ya, se quedan las `cap` miradas más recientemente.
 */
export function liveViews(browsers: readonly BrowserObject[], cap = LIVE_VIEW_CAP): { live: string[]; asleep: string[] } {
  const views = browsers.filter((browser) => browser.source === 'session' && browser.preview?.state !== 'failed');
  const awake = views.filter((view) => view.preview?.state !== 'asleep').sort((a, b) => b.seenAt - a.seenAt);
  const live = awake.slice(0, cap).map((view) => view.id);
  const asleep = views.filter((view) => !live.includes(view.id)).map((view) => view.id);
  return { live, asleep };
}

/** El host sin esquema ni barra final, para la línea de estado. */
export const hostOf = (url: string) => {
  try {
    const parsed = new URL(url);
    return parsed.host;
  } catch {
    return url;
  }
};

/** Ruta y consulta, para «Comparar»: todas las vistas abren la misma. */
export const routeOf = (url: string) => {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return '/';
  }
};

/* ---------- Nota ---------- */

export interface NoteObject {
  id: string;
  kind: 'note';
  /** Markdown. El título es su primera línea. Una respuesta de «Preguntar» lo trae vacío hasta que llega. */
  markdown: string;
  /** Respuesta de «Preguntar»: cuelga del objeto sobre el que se preguntó, no de una sesión. */
  ask?: ObjectAsk;
  /** Colgada de una sesión: se mueve con ella, lleva la línea y entra en su contexto. Suelta, la lee Titi. */
  owner?: OwnerView;
  updated: string;
  threads: CommentThread[];
}

/** Primera línea sin marcas de Markdown: el título de la nota. */
export function noteTitle(markdown: string): string {
  const first = markdown.split('\n').find((line) => line.trim()) ?? '';
  return first.replace(/^#+\s*/, '').replace(/^[-*]\s+(\[[ x]\]\s+)?/, '').replace(/[*_`]/g, '').trim() || 'Nota';
}

/** Tareas marcadas de una nota: «2 de 5». */
export function noteTasks(markdown: string): { done: number; total: number } | null {
  const tasks = markdown.match(/^\s*[-*]\s+\[[ x]\]/gm) ?? [];
  if (!tasks.length) return null;
  return { done: tasks.filter((task) => task.includes('[x]')).length, total: tasks.length };
}

/* ---------- Preguntar ---------- */

/** Sobre qué se puede preguntar: cualquier objeto del lienzo, grupo incluido. */
export type AskableKind = CanvasObjectKind | 'group';

export const ASKABLE_WORD: Record<AskableKind, string> = { browser: 'página', note: 'nota', image: 'imagen', group: 'grupo' };

/**
 * Una pregunta rápida sobre un objeto: un turno, solo lectura. La respuesta queda como nota colgada del
 * objeto (`about`) y desde ahí se puede colgar de una sesión como cualquier nota.
 * `asking`: el turno está en marcha. `answered`: respondió. `failed`: el turno falló; va el motivo literal.
 */
export type AskState = 'asking' | 'answered' | 'failed';

export const ASK_WORD: Record<AskState, string> = { asking: 'Preguntando', answered: 'Respondida', failed: 'Falló' };
export const ASK_TONE: Record<AskState, StatusKey> = { asking: 'working', answered: 'done', failed: 'error' };

export interface ObjectAsk {
  question: string;
  state: AskState;
  /** De qué objeto cuelga. */
  about: { id: string; kind: AskableKind; title: string };
  /** Quién respondió: proveedor y modelo, como lo informa el turno. */
  by?: string;
  /** El error del turno, tal cual. */
  reason?: string;
}

/** Lo que se le da al modelo de cada objeto: lo que se ve de él, nunca el worktree entero. */
export type AskSubject =
  | { kind: 'note'; title: string; markdown: string }
  | { kind: 'image'; title: string; file: string; alt: string; why?: string }
  | { kind: 'browser'; title: string; url: string; snapshot?: string }
  | { kind: 'group'; title: string; contents: string; members: readonly string[] };

/**
 * El encargo del turno: la pregunta y lo que se ve del objeto. Solo lectura: la imagen y la foto de la página
 * van como rutas que el modelo lee con `Read`; no hay más herramientas ni se toca ningún worktree.
 */
export function askPrompt(question: string, subject: AskSubject): string {
  const head = `Responde en un turno y en Markdown breve, sin usar más herramienta que Read. Pregunta sobre ${ASKABLE_WORD[subject.kind]} «${subject.title}» del lienzo:`;
  const body = (() => {
    switch (subject.kind) {
      case 'note':
        return ['Texto de la nota:', subject.markdown];
      case 'image':
        return [`Imagen (léela): ${subject.file}`, `Qué se ve: ${subject.alt}`, subject.why ? `Por qué está ahí: ${subject.why}` : null];
      case 'browser':
        return [`Página: ${subject.url}`, subject.snapshot ? `Última foto (léela): ${subject.snapshot}` : null];
      case 'group':
        return [`Contiene: ${subject.contents}`, ...subject.members.map((member) => `- ${member}`)];
    }
  })();
  return [head, '', ...body.filter((line) => line != null), '', `Pregunta: ${question}`].join('\n');
}

/** La nota que nace al preguntar: vacía y «Preguntando», junto al objeto. */
export function askNote(id: string, question: string, about: ObjectAsk['about']): NoteObject {
  return { id, kind: 'note', markdown: '', ask: { question, state: 'asking', about }, updated: 'ahora', threads: [] };
}

/** Llega la respuesta (o el fallo) del turno. */
export function settleAsk(note: NoteObject, result: { answer: string; by?: string } | { error: string }): NoteObject {
  if (!note.ask) return note;
  return 'error' in result
    ? { ...note, ask: { ...note.ask, state: 'failed', reason: result.error } }
    : { ...note, markdown: result.answer, ask: { ...note.ask, state: 'answered', by: result.by } };
}

/* ---------- Imagen ---------- */

/** De dónde llegó: pegada en el lienzo, un archivo soltado o un enlace (con su fuente). */
export type ImageOrigin = 'pasted' | 'file' | 'link';

export const IMAGE_ORIGIN_WORD: Record<ImageOrigin, string> = {
  pasted: 'Pegada',
  file: 'Soltada',
  link: 'Enlazada',
};

export interface ImageObject {
  id: string;
  kind: 'image';
  src: string;
  /** Texto alternativo: qué se ve. */
  alt: string;
  /** Tamaño natural, en px. */
  width: number;
  height: number;
  origin: ImageOrigin;
  /** Nombre del archivo o la URL de la fuente. */
  source?: string;
  /** «Por qué» está aquí: la nota de la referencia. */
  why?: string;
  /** Pegada sobre una sesión: entra en su contexto. */
  owner?: OwnerView;
  age: string;
  threads: CommentThread[];
}

export type CanvasObject = BrowserObject | NoteObject | ImageObject;
