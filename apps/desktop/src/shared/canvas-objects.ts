/**
 * Objetos del lienzo que no son sesiones: nota, imagen, navegador y grupo. Es el documento que cruza el IPC:
 * el main lo lee y lo escribe en el host (`node.*`, `reference.add`); el renderer lo pinta con los nodos del
 * sistema de diseño. Módulo puro: sin Electron, sin React y sin validadores.
 */

export type CanvasObjectKind = 'note' | 'image' | 'browser' | 'group';

/** Cómo se colgó de una sesión (`AttachmentVia` del sistema de diseño). */
export type ObjectVia = 'drop' | 'paste' | 'mention';

export const GROUP_TONE_IDS = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink'] as const;
export type GroupToneId = (typeof GROUP_TONE_IDS)[number];

interface ObjectBase {
  id: string;
  /** Caja en el plano, en la zona de nodos libres (el mismo origen que las sesiones). */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Espacio del proyecto al que pertenece; sin él, es del lienzo principal. */
  spaceId?: string;
  /** «Cerrar» lo oculta sin destruirlo (`data.hidden` del host). */
  hidden?: boolean;
}

/** Lo que tienen los objetos que pueden colgar de una sesión. */
interface Attachable {
  /** Id de la sesión dueña. */
  owner?: string;
  via?: ObjectVia;
  /** Sube con cada cambio de contenido: decide si la sesión tiene la versión vigente. */
  version: number;
  /**
   * Última versión que consta entregada a la dueña y en qué turno. Se anota al verla en la conversación del
   * host, que solo conserva los últimos mensajes: sin esto, una entrega antigua se repetiría al reabrir la app.
   */
  delivered?: { version: number; turn: number };
}

export interface NoteDocument extends ObjectBase, Attachable {
  kind: 'note';
  markdown: string;
  /** ISO 8601 del último cambio de contenido, si se conoce. */
  updatedAt?: string;
}

export interface ImageDocument extends ObjectBase, Attachable {
  kind: 'image';
  title: string;
  mime: string;
  /** Tamaño natural en px; sin él, solo se conoce la proporción. */
  natural?: { width: number; height: number };
  aspect?: number;
  origin: 'pasted' | 'file' | 'link';
  /** Nombre del archivo o URL de la fuente. */
  source?: string;
  why?: string;
  /** Ruta del archivo en la carpeta de referencias del host: lo que lee el agente al colgarla. */
  path?: string;
  createdAt?: string;
}

export interface BrowserDocument extends ObjectBase {
  kind: 'browser';
  title: string;
  url: string;
  /** Id de la sesión dueña: la que abrió la página. Lo escribe el main, no el renderer. */
  owner?: string;
  /** Vista de un agente: la sesión del host que la abrió y su `--key` (`shared/agent-browser.ts`). */
  agent?: { session: string; key: string };
}

export interface GroupDocument extends ObjectBase {
  kind: 'group';
  title: string;
  tone: GroupToneId;
  collapsed: boolean;
}

export type CanvasObjectDocument = NoteDocument | ImageDocument | BrowserDocument | GroupDocument;

interface NewBase {
  x: number;
  y: number;
  width: number;
  height: number;
  spaceId?: string;
}

export type NewCanvasObject =
  | (NewBase & { kind: 'note'; markdown: string; owner?: string; via?: ObjectVia })
  | (NewBase & { kind: 'browser'; title: string; url: string })
  | (NewBase & { kind: 'group'; title: string; tone: GroupToneId });

export interface NewCanvasImage extends NewBase {
  bytes: Uint8Array;
  title: string;
  natural: { width: number; height: number };
  origin: 'pasted' | 'file';
  source?: string;
  why?: string;
  owner?: string;
  via?: ObjectVia;
}

/** Cambios de un objeto. `owner: null` lo suelta de su sesión. Cada clase solo admite sus campos. */
export interface CanvasObjectPatch {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  hidden?: boolean;
  markdown?: string;
  why?: string;
  title?: string;
  url?: string;
  tone?: GroupToneId;
  collapsed?: boolean;
  owner?: string | null;
  via?: ObjectVia;
  delivered?: { version: number; turn: number };
}

export const OBJECT_LIMITS = {
  /** Texto de una nota (el host admite 60 000 al pegar). */
  markdown: 60_000,
  /** Imagen: el tope del host para una referencia. */
  imageBytes: 12 * 1024 * 1024,
  title: 200,
  url: 8192,
  why: 4000,
  /** Lado mínimo y máximo de una caja en el plano. */
  minSide: 96,
  maxSide: 8000,
} as const;

/** Campos de contenido: cambiarlos sube la versión de lo colgado. */
const CONTENT_KEYS = ['markdown', 'why'] as const;

/** Campos que admite cada clase además de la caja y `hidden`. */
const PATCH_KEYS: Record<CanvasObjectKind, readonly (keyof CanvasObjectPatch)[]> = {
  note: ['markdown', 'owner', 'via', 'delivered'],
  image: ['why', 'title', 'owner', 'via', 'delivered'],
  browser: ['title', 'url'],
  group: ['title', 'tone', 'collapsed'],
};
const BOX_KEYS = ['x', 'y', 'width', 'height', 'hidden'] as const;

/**
 * Aplica un cambio a un documento. Rechaza campos que la clase no tiene (no se ignoran en silencio) y sube
 * la versión cuando cambia el contenido. `now` fecha el cambio de una nota.
 */
export function applyObjectPatch(doc: CanvasObjectDocument, patch: CanvasObjectPatch, now?: string): CanvasObjectDocument {
  const allowed = new Set<string>([...BOX_KEYS, ...PATCH_KEYS[doc.kind]]);
  for (const key of Object.keys(patch)) {
    if ((patch as Record<string, unknown>)[key] !== undefined && !allowed.has(key)) throw new Error(`Un objeto «${doc.kind}» no admite «${key}»`);
  }
  const next = { ...doc } as Record<string, unknown>;
  /* Cambiar de dueña (o soltarla) olvida lo entregado: era de la otra sesión. */
  if (patch.owner !== undefined && (patch.owner ?? undefined) !== next['owner']) delete next['delivered'];
  let content = false;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (key === 'owner') {
      if (value === null) {
        delete next['owner'];
        delete next['via'];
      } else next['owner'] = value;
      continue;
    }
    if ((CONTENT_KEYS as readonly string[]).includes(key) && next[key] !== value) content = true;
    if (key === 'hidden' && value === false) delete next['hidden'];
    else next[key] = value;
  }
  if (content && 'version' in doc) {
    next['version'] = doc.version + 1;
    if (doc.kind === 'note' && now) next['updatedAt'] = now;
  }
  return next as unknown as CanvasObjectDocument;
}

/** Dirección que escribe el usuario → URL web. Solo http y https: nada de `file:`, `javascript:` ni esquemas propios. */
export function webUrl(input: string): string {
  const text = input.trim();
  if (!text) throw new Error('Escribe una dirección');
  const local = /^(localhost|127\.0\.0\.1|\[::1\]|[\w-]+\.localhost)(:\d+)?(\/|$)/i.test(text);
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `${local ? 'http' : 'https'}://${text}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error('La dirección no es una URL válida');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Solo se abren direcciones http o https');
  if (url.href.length > OBJECT_LIMITS.url) throw new Error('La dirección es demasiado larga');
  return url.href;
}
