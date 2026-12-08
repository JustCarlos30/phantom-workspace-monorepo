/**
 * Objetos del lienzo en memoria: lo que usa la demo (Storybook, navegador sin puente). Mismo contrato que la
 * fuente real, sin persistencia: viven lo que la ventana. En Electron los guarda el host (`workspace.ts`).
 */
import { applyObjectPatch, OBJECT_LIMITS, webUrl, type CanvasObjectDocument, type CanvasObjectPatch, type NewCanvasImage, type NewCanvasObject } from '../../shared/canvas-objects';
import type { CanvasObjectsSource } from './source';

export interface MemoryObjects extends CanvasObjectsSource {
  list(): CanvasObjectDocument[];
  /** A quién avisar de cada cambio (la mesa, al conectar). */
  subscribe(listener: (objects: CanvasObjectDocument[]) => void): () => void;
}

export function createMemoryObjects(now: () => string = () => new Date().toISOString()): MemoryObjects {
  const docs = new Map<string, CanvasObjectDocument>();
  const images = new Map<string, { bytes: Uint8Array; mime: string }>();
  const listeners = new Set<(objects: CanvasObjectDocument[]) => void>();
  let seq = 0;
  const list = () => [...docs.values()];
  const publish = () => {
    for (const listener of listeners) listener(list());
  };
  const found = (id: string) => {
    const doc = docs.get(id);
    if (!doc) throw new Error('El objeto ya no está en el lienzo');
    return doc;
  };
  const store = (doc: CanvasObjectDocument) => {
    docs.set(doc.id, doc);
    publish();
    return doc;
  };
  return {
    storage: 'memory',
    liveBrowser: false,
    list,
    subscribe(listener) {
      listeners.add(listener);
      listener(list());
      return () => {
        listeners.delete(listener);
      };
    },
    async create(input: NewCanvasObject) {
      const id = `obj-${++seq}`;
      if (input.kind === 'note') {
        if (input.markdown.length > OBJECT_LIMITS.markdown) throw new Error('La nota es demasiado larga');
        return store({ ...input, id, version: 1, updatedAt: now() });
      }
      if (input.kind === 'browser') return store({ ...input, id, url: input.url ? webUrl(input.url) : '' });
      return store({ ...input, id, collapsed: false });
    },
    async addImage(input: NewCanvasImage) {
      if (input.bytes.byteLength === 0 || input.bytes.byteLength > OBJECT_LIMITS.imageBytes) throw new Error('La imagen está vacía o supera el límite de 12 MB');
      const id = `obj-${++seq}`;
      const { bytes, ...rest } = input;
      images.set(id, { bytes, mime: 'image/png' });
      return store({ ...rest, id, kind: 'image', mime: 'image/png', version: 1, createdAt: now() });
    },
    async update(id: string, patch: CanvasObjectPatch) {
      const next = applyObjectPatch(found(id), patch.url === undefined ? patch : { ...patch, url: webUrl(patch.url) }, now());
      return store(next);
    },
    async remove(id: string) {
      found(id);
      docs.delete(id);
      images.delete(id);
      publish();
    },
    async readImage(id: string) {
      const image = images.get(id);
      if (!image) throw new Error('La imagen ya no está en el lienzo');
      return image;
    },
    async openExternal(url: string) {
      window.open(webUrl(url), '_blank', 'noopener');
    },
  };
}
