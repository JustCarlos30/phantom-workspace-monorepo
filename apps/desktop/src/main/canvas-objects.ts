/**
 * Frontera entre los objetos del lienzo y los nodos del host. El host ya guarda notas (`note`), navegadores
 * (`browser`), zonas (`zone`) y referencias (`reference`) con su caja, por proyecto y espacio: aquí solo se
 * traduce. Lo que el renderer envía se valida con esquemas estrictos antes de tocar el host.
 */
import { lstat, readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { z } from 'zod';
import {
  applyObjectPatch,
  GROUP_TONE_IDS,
  OBJECT_LIMITS,
  webUrl,
  type CanvasObjectDocument,
  type CanvasObjectPatch,
  type GroupToneId,
  type NewCanvasImage,
  type NewCanvasObject,
  type ObjectVia,
} from '../shared/canvas-objects';

/** Nodo del host tal como llega en `state.get`: solo lo que se lee aquí. */
export interface HostNode {
  id: string;
  type: string;
  title: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  data: Record<string, unknown>;
}

/* ---------- Lo que envía el renderer ---------- */

const coordinate = z.number().finite().min(-1e7).max(1e7);
const side = z.number().finite().min(OBJECT_LIMITS.minSide).max(OBJECT_LIMITS.maxSide);
const id = z.string().regex(/^[\w:-]{1,200}$/);
const via = z.enum(['drop', 'paste', 'mention']);
const tone = z.enum(GROUP_TONE_IDS);
const title = z.string().trim().min(1).max(OBJECT_LIMITS.title);
const url = z.string().max(OBJECT_LIMITS.url).transform((value, context) => {
  try {
    return webUrl(value);
  } catch (error) {
    context.addIssue({ code: 'custom', message: error instanceof Error ? error.message : 'URL inválida' });
    return z.NEVER;
  }
});
const box = { x: coordinate, y: coordinate, width: side, height: side, spaceId: id.optional() };

export const newObjectSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('note'), ...box, markdown: z.string().max(OBJECT_LIMITS.markdown), owner: id.optional(), via: via.optional() }).strict(),
  /* Un navegador nace sin dirección («Nueva pestaña»): vacío, o una URL web. */
  z.object({ kind: z.literal('browser'), ...box, title, url: z.union([z.literal(''), url]) }).strict(),
  z.object({ kind: z.literal('group'), ...box, title, tone }).strict(),
]);

export const newImageSchema = z
  .object({
    ...box,
    bytes: z.instanceof(Uint8Array).refine((bytes) => bytes.byteLength > 0 && bytes.byteLength <= OBJECT_LIMITS.imageBytes, 'La imagen está vacía o supera el límite de 12 MB'),
    title,
    natural: z.object({ width: z.number().int().positive().max(100_000), height: z.number().int().positive().max(100_000) }).strict(),
    origin: z.enum(['pasted', 'file']),
    source: z.string().max(512).optional(),
    why: z.string().max(OBJECT_LIMITS.why).optional(),
    owner: id.optional(),
    via: via.optional(),
  })
  .strict();

export const objectPatchSchema = z
  .object({
    x: coordinate,
    y: coordinate,
    width: side,
    height: side,
    hidden: z.boolean(),
    markdown: z.string().max(OBJECT_LIMITS.markdown),
    why: z.string().max(OBJECT_LIMITS.why),
    title,
    url,
    tone,
    collapsed: z.boolean(),
    owner: id.nullable(),
    via,
    delivered: z.object({ version: z.number().int().positive(), turn: z.number().int().nonnegative() }).strict(),
  })
  .partial()
  .strict();

/* ---------- Host → documento ---------- */

/** Los cinco colores de zona de la app anterior, en los tonos del sistema (`LEGACY_ZONE_TONE` de la UI). */
const LEGACY_TONE: Record<string, GroupToneId> = { iris: 'purple', mint: 'green', amber: 'orange', rose: 'pink', slate: 'blue' };

const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
const viaOf = (value: unknown): ObjectVia | undefined => (value === 'drop' || value === 'paste' || value === 'mention' ? value : undefined);
const deliveredOf = (value: unknown) => {
  const { version, turn } = (value ?? {}) as { version?: unknown; turn?: unknown };
  return typeof version === 'number' && Number.isInteger(version) && version > 0 && typeof turn === 'number' && Number.isInteger(turn) && turn >= 0 ? { version, turn } : undefined;
};
const versionOf = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 1);
const IMAGE_FILE = /^[0-9a-f]{32}\.(png|jpg|gif|webp|avif)$/;

/**
 * Un nodo del host como objeto del lienzo, o `null` si no es uno (una terminal, un panel de la app anterior,
 * una referencia de video o enlace) o le falta la caja. No se inventan campos: lo que el host no trae, falta.
 */
export function fromHostNode(node: HostNode, paths: ReadonlyMap<string, string> = new Map()): CanvasObjectDocument | null {
  const x = number(node.x), y = number(node.y), width = number(node.width), height = number(node.height);
  if (x === undefined || y === undefined || width === undefined || height === undefined || width <= 0 || height <= 0) return null;
  const data = node.data;
  const base = { id: node.id, x, y, width, height, ...(text(data['spaceId']) ? { spaceId: text(data['spaceId'])! } : {}), ...(data['hidden'] === true ? { hidden: true } : {}) };
  const owned = { ...(text(data['owner']) ? { owner: text(data['owner'])! } : {}), ...(viaOf(data['via']) ? { via: viaOf(data['via'])! } : {}), version: versionOf(data['version']), ...(deliveredOf(data['delivered']) ? { delivered: deliveredOf(data['delivered'])! } : {}) };
  if (node.type === 'note') {
    return { ...base, ...owned, kind: 'note', markdown: text(data['text']) ?? '', ...(text(data['updatedAt']) ? { updatedAt: text(data['updatedAt'])! } : {}) };
  }
  if (node.type === 'browser') {
    /* Sin dirección, o con una que no es web (de la app anterior), es una pestaña en blanco: no se carga nada raro. */
    const address = text(data['url']) ?? '';
    /* Vista de un agente (`agentTerminal`, `agentKey`): su dueña es el nodo de la sesión que la abrió (`owner`). */
    const session = text(data['agentTerminal']), key = text(data['agentKey']);
    return { ...base, kind: 'browser', title: node.title, url: /^https?:\/\//i.test(address) ? address : '', ...(text(data['owner']) ? { owner: text(data['owner'])! } : {}), ...(session && key ? { agent: { session, key } } : {}) };
  }
  if (node.type === 'zone') {
    const stored = text(data['tone']);
    const chosen = (GROUP_TONE_IDS as readonly string[]).includes(stored ?? '') ? (stored as GroupToneId) : (LEGACY_TONE[text(data['color']) ?? ''] ?? 'blue');
    return { ...base, kind: 'group', title: node.title, tone: chosen, collapsed: data['collapsed'] === true };
  }
  if (node.type === 'reference' && data['kind'] === 'image') {
    const file = text(data['file']);
    if (!file || !IMAGE_FILE.test(file)) return null;
    const natural = data['natural'] as { width?: unknown; height?: unknown } | undefined;
    const naturalWidth = number(natural?.width), naturalHeight = number(natural?.height);
    const origin = data['origin'] === 'pasted' || data['origin'] === 'file' ? data['origin'] : text(data['source']) ? 'link' : 'file';
    const source = text(data['source']) ?? text(data['name']);
    return {
      ...base,
      ...owned,
      kind: 'image',
      title: node.title,
      mime: text(data['mime']) ?? 'image/png',
      origin,
      ...(naturalWidth && naturalHeight ? { natural: { width: naturalWidth, height: naturalHeight } } : {}),
      ...(number(data['aspect']) ? { aspect: number(data['aspect'])! } : {}),
      ...(source ? { source } : {}),
      ...(text(data['note']) ? { why: text(data['note'])! } : {}),
      ...(paths.get(node.id) ? { path: paths.get(node.id)! } : {}),
      ...(text(data['createdAt']) ? { createdAt: text(data['createdAt'])! } : {}),
    };
  }
  return null;
}

/* ---------- Documento → host ---------- */

const put = (data: Record<string, unknown>, key: string, value: unknown) => {
  if (value === undefined || value === '' || value === false) delete data[key];
  else data[key] = value;
};

/** `data` completo del nodo: el host lo sustituye entero en `node.update`, así que parte del que ya tenía. */
function hostData(doc: CanvasObjectDocument, current: Record<string, unknown>): Record<string, unknown> {
  const data = { ...current };
  put(data, 'hidden', doc.hidden === true);
  if (doc.kind === 'note' || doc.kind === 'image') {
    put(data, 'owner', doc.owner);
    put(data, 'via', doc.owner ? doc.via : undefined);
    data['version'] = doc.version;
    put(data, 'delivered', doc.owner ? doc.delivered : undefined);
  }
  if (doc.kind === 'note') {
    data['text'] = doc.markdown;
    put(data, 'updatedAt', doc.updatedAt);
  } else if (doc.kind === 'image') {
    put(data, 'note', doc.why);
    data['origin'] = doc.origin;
    put(data, 'natural', doc.natural);
    put(data, 'createdAt', doc.createdAt);
    /* `source` del host es una URL: el nombre de un archivo pegado va aparte. */
    if (doc.origin !== 'link') put(data, 'name', doc.source);
  } else if (doc.kind === 'browser') {
    data['url'] = doc.url;
  } else {
    data['tone'] = doc.tone;
    put(data, 'collapsed', doc.collapsed);
  }
  return data;
}

/** Título del nodo en el host: la primera línea de la nota, sin marcas. */
const noteTitle = (markdown: string) =>
  (markdown.split('\n').find((line) => line.trim()) ?? '').replace(/^#+\s*/, '').replace(/[*_`]/g, '').trim().slice(0, OBJECT_LIMITS.title) || 'Nota';

const rounded = (box: { x: number; y: number; width: number; height: number }) => ({ x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) });

/** Payload de `node.create` para un objeto nuevo. */
export function hostCreate(input: NewCanvasObject, now: string): { type: string; title: string; x: number; y: number; width: number; height: number; data: Record<string, unknown> } {
  const space = input.spaceId ? { spaceId: input.spaceId } : {};
  if (input.kind === 'note') {
    return { type: 'note', title: noteTitle(input.markdown), ...rounded(input), data: { ...space, text: input.markdown, version: 1, updatedAt: now, ...(input.owner ? { owner: input.owner, ...(input.via ? { via: input.via } : {}) } : {}) } };
  }
  if (input.kind === 'browser') return { type: 'browser', title: input.title, ...rounded(input), data: { ...space, url: input.url } };
  return { type: 'zone', title: input.title, ...rounded(input), data: { ...space, tone: input.tone } };
}

/** Payload de `reference.add` y los campos que se le añaden después con `node.update` (el host no los admite al crear). */
export function hostImage(input: NewCanvasImage, now: string): { add: Record<string, unknown>; extra: Record<string, unknown> } {
  return {
    add: {
      data: Buffer.from(input.bytes).toString('base64'),
      title: input.title,
      ...rounded(input),
      ...(input.why ? { note: input.why } : {}),
      ...(input.spaceId ? { spaceId: input.spaceId } : {}),
    },
    extra: {
      origin: input.origin,
      natural: input.natural,
      version: 1,
      createdAt: now,
      ...(input.source ? { name: input.source } : {}),
      ...(input.owner ? { owner: input.owner, ...(input.via ? { via: input.via } : {}) } : {}),
    },
  };
}

/**
 * Patch de `node.update` para un cambio. Devuelve también el documento resultante. Falla si el nodo no es un
 * objeto del lienzo o si el cambio no es de su clase.
 */
export function hostUpdate(node: HostNode, patch: CanvasObjectPatch, now: string): { patch: Record<string, unknown>; doc: CanvasObjectDocument } {
  const current = fromHostNode(node);
  if (!current) throw new Error('El nodo no es un objeto del lienzo');
  const doc = applyObjectPatch(current, patch, now);
  const box = rounded(doc);
  const out: Record<string, unknown> = {};
  for (const key of ['x', 'y', 'width', 'height'] as const) if (box[key] !== node[key]) out[key] = box[key];
  const nextTitle = doc.kind === 'note' ? noteTitle(doc.markdown) : doc.title;
  if (nextTitle !== node.title) out['title'] = nextTitle;
  const data = hostData(doc, node.data);
  if (JSON.stringify(data) !== JSON.stringify(node.data)) out['data'] = data;
  return { patch: out, doc: { ...doc, ...box } };
}

/* ---------- Bytes de una imagen ---------- */

/**
 * Lee el archivo de una referencia de imagen. La ruta la da el host (`reference.list`); aun así solo se lee
 * un archivo regular con nombre de referencia de imagen, sin seguir enlaces y dentro del tope de tamaño.
 */
export async function readImageFile(path: string): Promise<Uint8Array> {
  if (!IMAGE_FILE.test(basename(path))) throw new Error('El archivo no es una imagen del lienzo');
  const stat = await lstat(path);
  if (!stat.isFile()) throw new Error('La imagen no es un archivo regular');
  if (stat.size > OBJECT_LIMITS.imageBytes) throw new Error('La imagen supera el límite de 12 MB');
  return new Uint8Array(await readFile(path));
}
