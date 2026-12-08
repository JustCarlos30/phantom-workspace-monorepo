/**
 * Los objetos del lienzo en la mesa: crear, mover, redimensionar, editar, cerrar, borrar con Deshacer, colgar
 * de una sesión y entregarle su contenido. La mesa solo cablea lo que devuelve este hook; los datos se guardan
 * por la fuente (`MesaSource.objects`): el host en Electron, memoria en la demo.
 *
 * Lo que se ve es lo guardado más los cambios que aún viajan (optimistas): si el host los rechaza, se deshacen
 * y el error se enseña.
 */
import { Button } from '@ds/components/Button';
import { Notice } from '@ds/components/Notice';
import { groupSummary, imageNodeSize, OBJECT_NODE_SIZE, placeBeside, type Box, type CanvasDetail, type CanvasFreeNode, type CanvasHandle } from '@ds/patterns/canvas';
import type { CommandHandlers, MapItem, MinimapMeta } from '@ds/patterns/mesa';
import type { AttachableObject, AttachmentVia, Session, SessionNodeProps } from '@ds/patterns/session';
import { sessionState } from '@ds/patterns/session';
import { sameList, useStable } from '../stable';
import { createElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { OBJECT_LIMITS, webUrl, type CanvasObjectDocument, type CanvasObjectPatch, type NewCanvasImage, type NewCanvasObject } from '../../../shared/canvas-objects';
import type { CanvasObjectsSource } from '../../data';
import { agentBrowser } from '../agent-browser/store';
import { attachableFor, attachmentsOf, centered, confirmedDeliveries, deliveryKey, deliveryOf, dueDeliveries, inSpace, mapItemsOf, membersOf, objectTitle, settle, shownObjects, type BrowserLive, type DeliveryLocal } from './model';
import { nodeBox, ObjectsContext, ObjectView, type LiveControls, type ObjectActions, type ObjectsContextValue } from './ObjectView';
import * as styles from './objects.css';

export interface CanvasObjectsOptions {
  /** De dónde salen y dónde se guardan. Sin ella no se ofrece crear nada. */
  source: CanvasObjectsSource | undefined;
  /** Lo guardado: la lista que la fuente entrega por `MesaSink.objects`. */
  docs: readonly CanvasObjectDocument[];
  sessions: readonly Session[];
  /** Los nodos de sesión del lienzo, con su caja: junto a ellos nace lo que se les cuelga. */
  sessionNodes: readonly CanvasFreeNode[];
  canvas: RefObject<CanvasHandle | null>;
  projectId: string;
  spaceId: string | undefined;
  /** Escribe un mensaje en una sesión (la entrega de lo colgado). */
  send(sessionId: string, text: string): Promise<void>;
  goToSession(id: string): void;
  fail(error: unknown): void;
  /**
   * Las cajas son coordenadas del plano (las del host), también negativas: no se recortan a la zona de nodos
   * libres. Lo pone la mesa cuando las sesiones también traen su caja real (`useLayout`).
   */
  plane?: boolean;
  /** Mueve sesiones lo mismo que un grupo que las encierra. Sin ella, un grupo solo se lleva objetos. */
  moveSessions?(ids: readonly string[], dx: number, dy: number): void;
}

/** Lo que el nodo de una sesión recibe de los objetos: su contexto y cómo colgarle cosas. */
export type SessionObjectProps = Pick<SessionNodeProps, 'session' | 'attachable' | 'onAttach' | 'onPasteImage' | 'onDetach' | 'onRedeliver' | 'onReveal' | 'dropping'>;

export interface CanvasObjects {
  /** Nodos libres de los objetos, para sumar a los de las sesiones. */
  nodes: CanvasFreeNode[];
  /** Pinta un objeto, o `undefined` si el id no es suyo. Estable entre renders. */
  render(id: string, detail: CanvasDetail, onscreen: boolean): ReactNode | undefined;
  /** Envuelve el lienzo: los nodos leen de aquí. */
  provide(children: ReactNode): ReactNode;
  meta: ReadonlyMap<string, MinimapMeta>;
  mapItems: MapItem[];
  handlers: CommandHandlers;
  has(id: string): boolean;
  /** Va al objeto; si estaba cerrado, lo reabre. */
  reveal(id: string): void;
  /**
   * Crea un objeto (un paso de Phantom, un comando, el menú del fondo). `url`: la dirección con la que nace un
   * navegador. `at`: el punto del lienzo donde nace (su centro); sin él, el centro de lo que se ve.
   */
  create(kind: 'note' | 'browser' | 'group', label?: string, url?: string, at?: { x: number; y: number }): void;
  /** El documento de un objeto, o `undefined` si el id no es suyo (una sesión). */
  doc(id: string): CanvasObjectDocument | undefined;
  /** Mueve lo mismo los objetos que haya entre `ids` (los demás ids se ignoran: son sesiones). */
  move(ids: readonly string[], dx: number, dy: number): void;
  /** `ids` más lo que encierran sus grupos desplegados: lo que se mueve con una selección. */
  expand(ids: readonly string[]): string[];
  /** Cierra los navegadores y borra lo demás, con un solo aviso para deshacer el conjunto. */
  dismiss(ids: readonly string[]): void;
  /** La próxima vez que se pegue en el lienzo, lo pegado nace en `at`, y un texto pegado nace como nota. */
  pasteAt(at: { x: number; y: number }): void;
  sessionProps(session: Session): SessionObjectProps;
  /** Avisos propios (borrado con Deshacer). */
  notices: ReactNode;
}

interface Removed {
  /** «“Nota” se borró», «3 objetos se borraron». */
  label: string;
  restore(): Promise<unknown>;
}

const GROUP_SIZE = { width: 720, height: 440 } as const;
/** Cuánto vale un «Pegar» pedido desde el menú: si el pegado no llega en ese rato, se olvida el sitio. */
const PASTE_WAIT_MS = 3000;
const UNDO_MS = 12_000;
/** En la zona de nodos libres (la demo) nada sale por arriba ni por la izquierda; en el plano del host no hay orilla. */
const zoneBox = <T extends { x: number; y: number }>(box: T): T => ({ ...box, x: Math.max(0, Math.round(box.x)), y: Math.max(0, Math.round(box.y)) });
const planeBox = <T extends { x: number; y: number }>(box: T): T => ({ ...box, x: Math.round(box.x), y: Math.round(box.y) });

/** Tamaño natural de una imagen, leído de sus bytes. */
async function naturalSize(file: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  try {
    return { width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

const imageIn = (files: FileList | undefined | null) => (files ? Array.from(files).find((file) => file.type.startsWith('image/')) : undefined);
const editable = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select, [role="textbox"]'));

/** Lo que un objeto enseña de una sesión (`ownerOf`, `membersOf`, el selector): nombre y estado. */
const sameOwners = sameList<Session>((a, b) => {
  if (a.id !== b.id || a.title !== b.title) return false;
  const before = sessionState(a), next = sessionState(b);
  return before.tone === next.tone && before.word === next.word && before.needsYou === next.needsYou;
});

export function useCanvasObjects({ source, docs, sessions, sessionNodes, canvas, projectId, spaceId, send, goToSession, fail, plane = false, moveSessions }: CanvasObjectsOptions): CanvasObjects {
  const clampBox = plane ? planeBox : zoneBox;
  /* Cambios en viaje, por objeto: se ven ya y se retiran cuando el guardado contesta. */
  const [overrides, setOverrides] = useState<ReadonlyMap<string, { patch: CanvasObjectPatch; pending: number }>>(new Map());
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [linked, setLinked] = useState<string | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [picking, setPicking] = useState<string | null>(null);
  const [urls, setUrls] = useState<ReadonlyMap<string, string>>(new Map());
  const [live, setLive] = useState<ReadonlyMap<string, BrowserLive>>(new Map());
  const [dropping, setDropping] = useState<{ sessionId: string; objectId: string } | null>(null);
  const [pendingFocus, setPendingFocus] = useState<{ id: string; edit: boolean } | null>(null);
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [local, setLocal] = useState<DeliveryLocal>({ sent: new Set(), failed: new Map() });
  const [now, setNow] = useState(() => Date.now());
  const pasteSpot = useRef<{ at: { x: number; y: number }; asked: number } | null>(null);
  const controls = useRef(new Map<string, LiveControls>());
  const loadingImages = useRef(new Set<string>());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  /* Lo que se ve: lo guardado con los cambios en viaje encima, sin lo que se está borrando. */
  const all = useMemo(
    () =>
      docs
        .filter((doc) => !gone.has(doc.id))
        .map((doc) => {
          const change = overrides.get(doc.id)?.patch;
          if (!change) return doc;
          const { owner, ...rest } = change;
          const next = { ...doc, ...rest } as CanvasObjectDocument & { owner?: string };
          if (owner === null) delete next.owner;
          else if (owner !== undefined) next.owner = owner;
          return next as CanvasObjectDocument;
        }),
    [docs, overrides, gone],
  );
  const byId = useMemo(() => new Map(all.map((doc) => [doc.id, doc])), [all]);
  const shown = useMemo(() => shownObjects(all, spaceId), [all, spaceId]);
  const sessionBoxes = useMemo(() => new Map(sessionNodes.map((node) => [node.id, { x: node.x, y: node.y, width: node.width, height: node.height }])), [sessionNodes]);

  /* Lo último, para los manejadores que viven más que un render. */
  const state = useRef({ source, docs, all, byId, shown, sessions, sessionBoxes, spaceId, send, goToSession, fail, clampBox, moveSessions });
  state.current = { source, docs, all, byId, shown, sessions, sessionBoxes, spaceId, send, goToSession, fail, clampBox, moveSessions };

  /* ---------- Guardar ---------- */

  const write = useCallback((id: string, patch: CanvasObjectPatch) => {
    const { source: store, fail: report } = state.current;
    if (!store) return;
    setOverrides((current) => {
      const next = new Map(current);
      const entry = next.get(id);
      next.set(id, { patch: { ...entry?.patch, ...patch }, pending: (entry?.pending ?? 0) + 1 });
      return next;
    });
    /* La foto con el cambio llega antes que la confirmación: al contestar ya se puede retirar lo optimista. */
    store.update(id, patch).catch(report).finally(() =>
      setOverrides((current) => {
        const entry = current.get(id);
        if (!entry) return current;
        const next = new Map(current);
        if (entry.pending <= 1) next.delete(id);
        else next.set(id, { ...entry, pending: entry.pending - 1 });
        return next;
      }),
    );
  }, []);

  /* ---------- Dónde nace ---------- */

  /** El centro de lo que se ve, en las coordenadas de los nodos libres; `null` si aún no se puede saber. */
  const viewCenter = useCallback((): { x: number; y: number } | null => {
    const handle = canvas.current;
    if (!handle) return null;
    const { sessionBoxes: boxes, byId: known } = state.current;
    /* El origen de la zona de nodos libres no se publica: sale de cualquier nodo cuya caja se conoce. */
    /* En el plano del host no hay zona: el origen es el del plano. */
    const anchor = state.current.clampBox === planeBox ? { x: 0, y: 0 } : handle.getNodes().flatMap((node) => {
      const box = boxes.get(node.id) ?? (known.get(node.id) ? nodeBox(known.get(node.id)!) : undefined);
      return box ? [{ x: node.x - box.x, y: node.y - box.y }] : [];
    })[0];
    let view: { x: number; y: number; width: number; height: number } | undefined;
    handle.subscribeView((next) => {
      view = next;
    })();
    return anchor && view ? { x: view.x + view.width / 2 - anchor.x, y: view.y + view.height / 2 - anchor.y } : null;
  }, [canvas]);

  const takenBoxes = () => [...state.current.sessionBoxes.values(), ...state.current.shown.filter((doc) => doc.kind !== 'group').map(nodeBox)];

  /** Sitio de un objeto nuevo: junto a su sesión si la tiene; si no, en el centro de la vista, sin pisar nada. */
  const spot = useCallback(
    (size: { width: number; height: number }, owner?: string): Box => {
      const ownerBox = owner ? state.current.sessionBoxes.get(owner) : undefined;
      if (ownerBox) return placeBeside(ownerBox, size, takenBoxes());
      const center = viewCenter();
      return settle(clampBox(center ? centered(center, size) : { x: 0, y: 0, ...size }), takenBoxes());
    },
    [viewCenter],
  );

  /* ---------- Crear ---------- */

  const born = useCallback((work: Promise<CanvasObjectDocument>, edit = false) => {
    void work.then((doc) => setPendingFocus({ id: doc.id, edit })).catch(state.current.fail);
  }, []);

  const create = useCallback(
    (kind: 'note' | 'browser' | 'group', label?: string, url = '', at?: { x: number; y: number }) => {
      const { source: store, spaceId: space } = state.current;
      if (!store) return;
      const where = space ? { spaceId: space } : {};
      /* En un punto pedido (el menú del fondo): centrado ahí, apartándose de lo que ya hay. */
      const place = (size: { width: number; height: number }) => (at ? settle(clampBox(centered(at, size)), takenBoxes()) : spot(size));
      let input: NewCanvasObject;
      if (kind === 'note') input = { kind, ...place(OBJECT_NODE_SIZE.note), ...where, markdown: label ? `# ${label}\n` : '' };
      else if (kind === 'browser') input = { kind, ...place(OBJECT_NODE_SIZE.browser), ...where, title: label ?? 'Nueva pestaña', url };
      else {
        const center = at ?? viewCenter();
        input = { kind, ...clampBox(center ? centered(center, GROUP_SIZE) : { x: 0, y: 0, ...GROUP_SIZE }), ...where, title: label ?? 'Misión nueva', tone: 'blue' };
      }
      born(store.create(input), kind === 'note' && !label);
    },
    [spot, viewCenter, born],
  );

  const addImage = useCallback(
    async (file: File, options: { origin: 'pasted' | 'file'; owner?: string; via?: AttachmentVia; at?: { x: number; y: number } }) => {
      const { source: store, spaceId: space } = state.current;
      if (!store) return;
      const natural = await naturalSize(file);
      const size = imageNodeSize(natural);
      const named = file.name && !/^image\.\w+$/i.test(file.name) ? file.name : undefined;
      const box = options.owner || !options.at ? spot(size, options.owner) : settle(clampBox(centered(options.at, size)), takenBoxes());
      const input: NewCanvasImage = {
        ...box,
        ...(space ? { spaceId: space } : {}),
        bytes: new Uint8Array(await file.arrayBuffer()),
        title: named ?? (options.origin === 'pasted' ? 'Imagen pegada' : 'Imagen'),
        natural,
        origin: options.origin,
        ...(named ? { source: named } : {}),
        ...(options.owner ? { owner: options.owner, via: options.via ?? 'paste' } : {}),
      };
      const doc = await store.addImage(input);
      /* Los bytes ya están aquí: no hace falta volver a pedirlos para pintarla. */
      loadingImages.current.add(doc.id);
      setUrls((current) => new Map(current).set(doc.id, URL.createObjectURL(file)));
      setPendingFocus({ id: doc.id, edit: false });
    },
    [spot],
  );

  /* Pegar una imagen en el lienzo (fuera de un campo) y soltar archivos de imagen sobre él. */
  useEffect(() => {
    if (!source) return;
    const onPaste = (event: ClipboardEvent) => {
      if (editable(event.target)) return;
      /* «Pegar» del menú del fondo: lo pegado nace donde se abrió el menú. */
      const at = pasteSpot.current && Date.now() - pasteSpot.current.asked < PASTE_WAIT_MS ? pasteSpot.current.at : undefined;
      pasteSpot.current = null;
      const file = imageIn(event.clipboardData?.files);
      if (file) {
        event.preventDefault();
        addImage(file, { origin: 'pasted', ...(at ? { at } : {}) }).catch(state.current.fail);
        return;
      }
      /* Un texto solo se vuelve nota cuando se pidió pegar desde el menú: Ctrl+V suelto sobre el lienzo no crea nada. */
      const text = at ? event.clipboardData?.getData('text/plain').trim() : '';
      if (!at) return;
      event.preventDefault();
      if (!text) return state.current.fail(new Error('No hay nada que pegar: el portapapeles no tiene una imagen ni texto'));
      const { source: store, spaceId: space } = state.current;
      if (store) born(store.create({ kind: 'note', ...settle(state.current.clampBox(centered(at, OBJECT_NODE_SIZE.note)), takenBoxes()), ...(space ? { spaceId: space } : {}), markdown: text.slice(0, OBJECT_LIMITS.markdown) }));
    };
    const onDragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      const file = imageIn(event.dataTransfer?.files);
      if (!file) return;
      event.preventDefault();
      addImage(file, { origin: 'file' }).catch(state.current.fail);
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [source, addImage, born]);

  /* ---------- Bytes de las imágenes ---------- */

  useEffect(() => {
    if (!source) return;
    for (const doc of shown) {
      if (doc.kind !== 'image' || loadingImages.current.has(doc.id)) continue;
      loadingImages.current.add(doc.id);
      source
        .readImage(doc.id)
        .then(({ bytes, mime }) => setUrls((current) => new Map(current).set(doc.id, URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime })))))
        .catch(fail);
    }
  }, [source, shown, fail]);
  /* Las direcciones de lo que ya no existe se liberan; todas, al desmontar. */
  useEffect(() => {
    const stale = [...urls.keys()].filter((id) => !docs.some((doc) => doc.id === id));
    if (stale.length === 0) return;
    for (const id of stale) {
      URL.revokeObjectURL(urls.get(id)!);
      loadingImages.current.delete(id);
    }
    setUrls((current) => new Map([...current].filter(([id]) => !stale.includes(id))));
  }, [docs, urls]);
  const urlsRef = useRef(urls);
  urlsRef.current = urls;
  useEffect(() => () => urlsRef.current.forEach((url) => URL.revokeObjectURL(url)), []);

  /* ---------- Entregar lo colgado ---------- */

  useEffect(() => {
    if (!source) return;
    for (const due of dueDeliveries(sessions, docs, local)) {
      const key = deliveryKey(due.doc.id, due.doc.version);
      const delivery = deliveryOf(due.doc, due.attachment);
      const failed = (reason: string) => setLocal((current) => ({ sent: current.sent, failed: new Map(current.failed).set(due.doc.id, { version: due.doc.version, reason }) }));
      setLocal((current) => ({ sent: new Set(current.sent).add(key), failed: current.failed }));
      if ('reason' in delivery) failed(delivery.reason);
      else send(due.sessionId, delivery.text).catch((error: unknown) => failed(error instanceof Error ? error.message : String(error)));
    }
  }, [source, sessions, docs, local, send]);

  /* Lo que la conversación confirma se anota en el objeto: el host recorta los mensajes viejos. */
  const noted = useRef(new Set<string>());
  useEffect(() => {
    if (!source) return;
    for (const { id, delivered } of confirmedDeliveries(sessions, docs)) {
      const key = deliveryKey(id, delivered.version);
      if (noted.current.has(key)) continue;
      noted.current.add(key);
      write(id, { delivered });
    }
  }, [source, sessions, docs, write]);

  /* ---------- Acciones de los nodos ---------- */

  const reveal = useCallback(
    (id: string) => {
      const doc = state.current.byId.get(id);
      if (!doc) return;
      if (doc.hidden) write(id, { hidden: false });
      setSelected(id);
      setPendingFocus({ id, edit: false });
    },
    [write],
  );

  /** Borra objetos con un solo aviso para deshacerlos todos. Antes de destruir se guarda con qué rehacer cada uno. */
  const removeAll = useCallback((ids: readonly string[]) => {
    const { source: store, byId: known, fail: report } = state.current;
    const docs = ids.flatMap((id) => known.get(id) ?? []);
    if (!store || docs.length === 0) return;
    void (async () => {
      const restores: Removed['restore'][] = [];
      for (const doc of docs) {
        const { id, ...rest } = doc;
        if (rest.kind === 'note') restores.push(() => store.create({ kind: 'note', x: rest.x, y: rest.y, width: rest.width, height: rest.height, markdown: rest.markdown, ...(rest.spaceId ? { spaceId: rest.spaceId } : {}), ...(rest.owner ? { owner: rest.owner, ...(rest.via ? { via: rest.via } : {}) } : {}) }));
        else if (rest.kind === 'group') restores.push(() => store.create({ kind: 'group', x: rest.x, y: rest.y, width: rest.width, height: rest.height, title: rest.title, tone: rest.tone, ...(rest.spaceId ? { spaceId: rest.spaceId } : {}) }));
        else if (rest.kind === 'browser') restores.push(() => store.create({ kind: 'browser', x: rest.x, y: rest.y, width: rest.width, height: rest.height, title: rest.title, url: rest.url, ...(rest.spaceId ? { spaceId: rest.spaceId } : {}) }));
        else {
          /* Una imagen sin sus bytes no se borra. */
          const { bytes } = await store.readImage(id);
          restores.push(() =>
            store.addImage({ x: rest.x, y: rest.y, width: rest.width, height: rest.height, bytes, title: rest.title, natural: rest.natural ?? { width: rest.width, height: rest.height }, origin: rest.origin === 'pasted' ? 'pasted' : 'file', ...(rest.spaceId ? { spaceId: rest.spaceId } : {}), ...(rest.source && rest.origin !== 'link' ? { source: rest.source } : {}), ...(rest.why ? { why: rest.why } : {}), ...(rest.owner ? { owner: rest.owner, ...(rest.via ? { via: rest.via } : {}) } : {}) }),
          );
        }
      }
      setGone((current) => new Set([...current, ...docs.map((doc) => doc.id)]));
      const done: Removed['restore'][] = [];
      try {
        for (const [index, doc] of docs.entries()) {
          await store.remove(doc.id);
          done.push(restores[index]!);
        }
      } finally {
        setGone((current) => new Set([...current].filter((item) => !docs.some((doc) => doc.id === item))));
        /* Lo que sí se borró se puede deshacer aunque otro borrado fallara. */
        if (done.length > 0) setRemoved({ label: done.length === 1 ? `«${objectTitle(docs[0]!)}» se borró` : `${done.length} objetos se borraron`, restore: () => Promise.all(done.map((restore) => restore())) });
      }
    })().catch(report);
  }, []);
  const remove = useCallback((id: string) => removeAll([id]), [removeAll]);

  useEffect(() => {
    if (!removed) return;
    const timer = window.setTimeout(() => setRemoved((current) => (current === removed ? null : current)), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [removed]);

  const act = useMemo<ObjectActions>(
    () => ({
      select: (id) => setSelected((current) => (current === id ? current : id)),
      link: (id, on) => setLinked((current) => (on ? id : current === id ? null : current)),
      move(ids, dx, dy, dropOn) {
        const { byId: known, sessionBoxes: boxes } = state.current;
        const [first, ...rest] = ids;
        const lead = first ? known.get(first) : undefined;
        if (!lead) return;
        const ownerBox = dropOn ? boxes.get(dropOn) : undefined;
        if (ownerBox && (lead.kind === 'note' || lead.kind === 'image')) {
          /* Soltado sobre una sesión: se cuelga de ella y se aparta a su lado. */
          const taken = [...boxes.values(), ...state.current.shown.filter((doc) => doc.id !== lead.id && doc.kind !== 'group').map(nodeBox)];
          const beside = placeBeside(ownerBox, { width: lead.width, height: lead.height }, taken);
          write(lead.id, { x: beside.x, y: beside.y, owner: dropOn!, via: 'drop' });
          return;
        }
        /* El conjunto se mueve entero: si el primero topa con la orilla, los demás se quedan a su distancia. */
        const { clampBox: clamp, moveSessions: carry } = state.current;
        const to = clamp({ x: lead.x + dx, y: lead.y + dy });
        const shift = { x: to.x - lead.x, y: to.y - lead.y };
        write(lead.id, to);
        for (const id of rest) {
          const doc = known.get(id);
          if (doc) write(id, clamp({ x: doc.x + shift.x, y: doc.y + shift.y }));
        }
        /* Lo que el grupo encierra y no es un objeto son sesiones: su caja la guarda el layout. */
        carry?.(rest.filter((id) => !known.has(id)), shift.x, shift.y);
      },
      hover: (objectId, sessionId) => setDropping(sessionId ? { sessionId, objectId } : null),
      patch: write,
      close: (id) => write(id, { hidden: true }),
      remove,
      attach(id, sessionId, via) {
        write(id, { owner: sessionId, via });
        setPicking(null);
      },
      pick: setPicking,
      goOwner(id) {
        const doc = state.current.byId.get(id);
        if (doc && doc.kind !== 'group' && doc.owner) state.current.goToSession(doc.owner);
      },
      copyText: (text) => void navigator.clipboard.writeText(text).catch(state.current.fail),
      imageAction(id, action) {
        const url = urlsRef.current.get(id);
        const doc = state.current.byId.get(id);
        if (!url || doc?.kind !== 'image') return state.current.fail(new Error('La imagen aún no ha cargado'));
        if (action === 'open') return state.current.fail(new Error('Ver la imagen a tamaño real aún no está conectado'));
        if (action === 'download') {
          const link = Object.assign(document.createElement('a'), { href: url, download: doc.source && doc.origin !== 'link' ? doc.source : `${doc.title}.png` });
          link.click();
          return;
        }
        /* El portapapeles solo admite PNG: lo demás se repinta antes de copiar. */
        void (async () => {
          const bitmap = await createImageBitmap(await (await fetch(url)).blob());
          const surface = new OffscreenCanvas(bitmap.width, bitmap.height);
          surface.getContext('2d')!.drawImage(bitmap, 0, 0);
          bitmap.close();
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': await surface.convertToBlob({ type: 'image/png' }) })]);
        })().catch(state.current.fail);
      },
      navigate(id, address) {
        try {
          const url = webUrl(address);
          const page = controls.current.get(id);
          if (page) page.load(url);
          write(id, { url });
        } catch (error) {
          state.current.fail(error);
        }
      },
      openExternal(url) {
        if (!url) return state.current.fail(new Error('Este navegador aún no tiene una dirección'));
        void state.current.source?.openExternal(url).catch(state.current.fail);
      },
      liveState(id, next) {
        setLive((current) => {
          const map = new Map(current);
          if (next) map.set(id, next);
          else map.delete(id);
          return map;
        });
        /* La página se movió (un enlace, una redirección): se guarda dónde quedó y cómo se llama. */
        const doc = state.current.docs.find((item) => item.id === id);
        if (!next || next.loading || doc?.kind !== 'browser' || !next.url) return;
        const title = next.title?.trim().slice(0, 200);
        const change: CanvasObjectPatch = { ...(next.url !== doc.url && /^https?:/.test(next.url) ? { url: next.url } : {}), ...(title && title !== doc.title ? { title } : {}) };
        if (Object.keys(change).length > 0) write(id, change);
      },
      liveControls(id, next) {
        if (next) controls.current.set(id, next);
        else controls.current.delete(id);
      },
      controls: (id) => controls.current.get(id),
      agentView(id, order) {
        /* Comparar vistas no está conectado: se dice, no se simula. */
        if (order === 'compare') state.current.fail(new Error('Comparar vistas aún no está conectado en esta app'));
        else void agentBrowser[order](id).catch(state.current.fail);
      },
    }),
    [write, remove],
  );

  /* Un clic fuera de todo objeto lo deselecciona. */
  useEffect(() => {
    if (!selected) return;
    const onDown = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-canvas-object], [role="menu"], [role="dialog"]')) setSelected(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [selected]);

  /* ---------- Lo que pinta el lienzo ---------- */

  const nodes = useMemo<CanvasFreeNode[]>(
    () =>
      shown.map((doc) => {
        const attention = doc.kind === 'group' ? groupSummary(membersOf(doc, all, sessions, sessionBoxes)).attention : undefined;
        return { id: doc.id, ...nodeBox(doc), ...(attention ? { attention } : {}) };
      }),
    [shown, all, sessions, sessionBoxes],
  );

  const ids = useRef<ReadonlySet<string>>(new Set());
  ids.current = new Set(shown.map((doc) => doc.id));
  const render = useCallback((id: string, detail: CanvasDetail, onscreen: boolean) => (ids.current.has(id) ? createElement(ObjectView, { id, detail, onscreen }) : undefined), []);

  /* El objeto llega por la foto de la fuente: se vuela a él cuando su nodo ya existe en el lienzo. */
  useLayoutEffect(() => {
    if (!pendingFocus || !canvas.current || !nodes.some((node) => node.id === pendingFocus.id)) return;
    const { id, edit } = pendingFocus;
    canvas.current.flyToTask(id, edit ? () => window.requestAnimationFrame(() => setFresh((current) => new Set(current).add(id))) : undefined);
    setPendingFocus(null);
  }, [pendingFocus, nodes, canvas]);

  /* Rendimiento: a los objetos les importa de cada sesión su nombre y su estado, no su conversación. Con eso igual, el contexto no cambia (`../stable`). */
  const sessionsShown = useStable(sessions, sameOwners);
  const context = useMemo<ObjectsContextValue>(
    () => ({ docs: byId, all, sessions: sessionsShown, sessionBoxes, selected, linked, fresh, picking, urls, live, liveBrowser: source?.liveBrowser === true, now, canvas, act, carriesSessions: moveSessions !== undefined }),
    [byId, all, sessionsShown, sessionBoxes, selected, linked, fresh, picking, urls, live, source, now, canvas, act, moveSessions],
  );
  const provide = useCallback((children: ReactNode) => createElement(ObjectsContext.Provider, { value: context }, children), [context]);

  const meta = useMemo(() => new Map<string, MinimapMeta>(shown.map((doc) => [doc.id, { kind: 'object', label: objectTitle(doc) }])), [shown]);
  const mapItems = useMemo(() => mapItemsOf(all, projectId, spaceId), [all, projectId, spaceId]);

  const handlers = useMemo<CommandHandlers>(
    () => (source ? { 'canvas.note': () => create('note'), 'canvas.browser': () => create('browser'), 'canvas.group': () => create('group') } : {}),
    [source, create],
  );

  /* ---------- Lo que recibe el nodo de una sesión ---------- */

  const sessionProps = useCallback(
    (session: Session): SessionObjectProps => {
      if (!source) return { session };
      const dragged = dropping?.sessionId === session.id ? byId.get(dropping.objectId) : undefined;
      return {
        session: { ...session, attachments: attachmentsOf(session, docs, local) },
        attachable: attachableFor(session.id, all, spaceId) satisfies AttachableObject[],
        onAttach: (id, via) => act.attach(id, session.id, via),
        onPasteImage: (file) => void addImage(file, { origin: 'pasted', owner: session.id, via: 'paste' }).catch(fail),
        onDetach: (id) => write(id, { owner: null }),
        onRedeliver: (id) =>
          setLocal((current) => {
            const doc = state.current.docs.find((item) => item.id === id);
            const sent = new Set(current.sent);
            if (doc && 'version' in doc) sent.delete(deliveryKey(id, doc.version));
            return { sent, failed: new Map([...current.failed].filter(([key]) => key !== id)) };
          }),
        onReveal: reveal,
        ...(dragged && (dragged.kind === 'note' || dragged.kind === 'image') ? { dropping: { kind: dragged.kind, title: objectTitle(dragged) } } : {}),
      };
    },
    [source, docs, all, byId, local, spaceId, dropping, act, addImage, write, reveal, fail],
  );

  const notices = removed
    ? createElement(
        'div',
        { className: styles.notices },
        createElement(
          Notice,
          {
            title: removed.label,
            onDismiss: () => setRemoved(null),
            actions: createElement(
              Button,
              {
                size: 'sm',
                variant: 'secondary',
                onPress: () => {
                  setRemoved(null);
                  void removed.restore().catch(fail);
                },
              },
              'Deshacer',
            ),
          },
          'Puedes recuperarlo ahora; después ya no.',
        ),
      )
    : null;

  const doc = useCallback((id: string) => state.current.byId.get(id), []);
  const move = useCallback((ids: readonly string[], dx: number, dy: number) => {
    const own = ids.filter((id) => state.current.byId.has(id));
    for (const id of own) {
      const item = state.current.byId.get(id)!;
      write(id, state.current.clampBox({ x: item.x + dx, y: item.y + dy }));
    }
  }, [write]);
  const expand = useCallback((ids: readonly string[]) => {
    const { byId: known, all: docs, sessions: open, sessionBoxes: boxes, moveSessions: carry } = state.current;
    const out = new Set(ids);
    for (const id of ids) {
      const item = known.get(id);
      if (item?.kind !== 'group' || item.collapsed) continue;
      for (const member of membersOf(item, docs, carry ? open : [], carry ? boxes : new Map())) out.add(member.id);
    }
    return [...out];
  }, []);
  const dismiss = useCallback((ids: readonly string[]) => {
    const own = ids.flatMap((id) => state.current.byId.get(id) ?? []);
    for (const item of own) if (item.kind === 'browser') write(item.id, { hidden: true });
    removeAll(own.filter((item) => item.kind !== 'browser').map((item) => item.id));
  }, [write, removeAll]);
  const pasteAt = useCallback((at: { x: number; y: number }) => {
    pasteSpot.current = { at, asked: Date.now() };
  }, []);

  const has = useCallback((id: string) => state.current.byId.has(id) && inSpace(state.current.byId.get(id)!, state.current.spaceId), []);

  return { nodes, render, provide, meta, mapItems, handlers, has, reveal, create, doc, move, expand, dismiss, pasteAt, sessionProps, notices };
}
