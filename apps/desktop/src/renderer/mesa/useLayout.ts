/**
 * El layout de la mesa: dónde está cada sesión, qué espacio se ve, con qué cámara y qué proyectos hay. Lee lo
 * que guarda el host (`MesaSink.layout`) y escribe por `MesaSource.layout`; el modelo puro vive en
 * `shared/layout`. `Mesa.tsx` solo cablea lo que devuelve este hook.
 *
 * Lo que se ve es lo guardado más los movimientos que aún viajan (optimistas): si el host los rechaza, se
 * deshacen y el error se enseña. Sin fuente de layout (la demo) la mesa conserva su rejilla y sus espacios de
 * muestra, sin guardar nada.
 */
import type { CanvasHandle, CanvasStore } from '@ds/patterns/canvas';
import type { MesaSpace, SidebarProject } from '@ds/patterns/mesa';
import { sessionState, type Session } from '@ds/patterns/session';
import { createElement, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { CanvasObjectDocument } from '../../shared/canvas-objects';
import {
  arrangeSessions,
  EMPTY_LAYOUT,
  MAIN_SPACE,
  MAIN_SPACE_NAME,
  placed,
  sameCamera,
  savedCamera,
  SESSION_SIZE,
  snapMove,
  spaceIdOf,
  spotAfter,
  spotNear,
  toHostCamera,
  type Box,
  type CanvasCamera,
  type HostCamera,
  type ProjectLayout,
  type RecentProject,
  type SessionPlace,
} from '../../shared/layout';
import type { LayoutSource } from '../data/layout';
import { SessionFrame, type SessionFrameActions } from './SessionFrame';

export interface LayoutOptions {
  /** Dónde se guarda. Sin ella (la demo), nada se guarda y las sesiones van en rejilla. */
  source: LayoutSource | undefined;
  /** Espacios de muestra de la demo. */
  demoSpaces: MesaSpace[];
  projectId: string;
  /** El proyecto abierto, por si aún no llegó la lista de recientes. */
  project: SidebarProject | undefined;
  sessions: readonly Session[];
  objects: readonly CanvasObjectDocument[];
  canvas: RefObject<CanvasHandle | null>;
  createSession(title: string, place?: SessionPlace): Promise<Session>;
  /**
   * Sitio de un nodo que la foto del layout aún no trae (una terminal llega por su propio canal, con su caja).
   * Sin él, ese nodo caería un instante en la rejilla y se guardaría ahí.
   */
  placeHint?(id: string): SessionPlace | undefined;
  fail(error: unknown): void;
}

export interface MesaLayout {
  /** Llega la foto del host: va a `MesaSink.layout`. Estable. */
  accept(layout: ProjectLayout, projects: RecentProject[]): void;
  /** Hay layout guardado en el host (no es la demo). */
  real: boolean;
  spaces: MesaSpace[];
  activeSpaceId: string | undefined;
  goToSpace(id: string): void;
  /** Crea un espacio y va a él. `undefined` si no se pueden guardar. */
  newSpace: (() => void) | undefined;
  /** Renombra el espacio en pantalla. `undefined` en el principal, que no tiene nombre propio en el host. */
  renameSpace: ((name: string) => Promise<void>) | undefined;
  /** Borra un espacio con nombre: lo que tiene dentro pasa al principal. `undefined` si no se pueden guardar. */
  removeSpace: ((id: string) => Promise<void>) | undefined;
  /** Mueve el espacio en pantalla un puesto antes (-1) o después (1). `undefined` si no tiene hacia dónde. */
  shiftSpace: ((by: -1 | 1) => void) | undefined;
  /** Pasa sesiones u objetos a otro espacio. `undefined` si no se pueden guardar. */
  moveToSpace: ((ids: readonly string[], spaceId: string) => Promise<void>) | undefined;
  /** Las sesiones del espacio en pantalla. */
  sessions: readonly Session[];
  /** La caja de cada sesión visible, en coordenadas del host. Vacío en la demo. */
  boxes: ReadonlyMap<string, Box>;
  /** Los objetos con su espacio saneado: los de un espacio borrado vuelven al principal. */
  objects: readonly CanvasObjectDocument[];
  /** Lo que el `Canvas` necesita: se remonta por proyecto y espacio, y lee y guarda ahí su cámara. */
  canvas: { key: string; id: string | undefined; store: CanvasStore | undefined; nodeCoordinates: 'zone' | 'plane' };
  /** Crea una sesión en un hueco libre del espacio en pantalla: cerca de `at` (un punto del plano) o del centro de lo que se ve. */
  createSession(title: string, at?: { x: number; y: number }): Promise<Session>;
  /** Hueco libre del espacio en pantalla para una caja de `size` (una terminal nueva), cerca de `at` si se da. `undefined` en la demo. */
  spot(size: { width: number; height: number }, at?: { x: number; y: number }): SessionPlace | undefined;
  /** Envuelve el nodo de una sesión con su marco (mover, redimensionar, flechas). */
  frame(session: Session, node: ReactNode): ReactNode;
  /** Cambia al espacio donde vive la sesión, si no es el que se ve. */
  reveal(sessionId: string): void;
  /** Mueve varias sesiones lo mismo (las que arrastra un grupo). */
  moveSessions(ids: readonly string[], dx: number, dy: number): void;
  /** Recientes del host para la barra superior. `undefined` en la demo. */
  projects: SidebarProject[] | undefined;
  openProject(id: string): Promise<void>;
  renameProject: ((name: string) => Promise<void>) | undefined;
  /** Guarda ya las cámaras pendientes (antes de cambiar de proyecto). */
  flush(): Promise<void>;
}

/** Qué espacio se ve es preferencia de la ventana, como en la app anterior: no se guarda en el host. */
const storageKey = (projectId: string) => `phantom.space.${projectId}`;
function readSpace(projectId: string): string | undefined {
  try {
    return window.localStorage.getItem(storageKey(projectId)) ?? undefined;
  } catch {
    return undefined;
  }
}
function writeSpace(projectId: string, spaceId: string) {
  try {
    if (spaceId) window.localStorage.setItem(storageKey(projectId), spaceId);
    else window.localStorage.removeItem(storageKey(projectId));
  } catch {
    /* Solo es una preferencia. */
  }
}

/** La cámara se guarda cuando la vista lleva este rato quieta: cada guardado hace releer el proyecto. */
const CAMERA_SAVE_MS = 700;
const canvasKey = (projectId: string, spaceId: string) => `${projectId}\n${spaceId}`;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const boxOf = (doc: CanvasObjectDocument): Box => ({ x: doc.x, y: doc.y, width: doc.width, height: doc.height });

export function useLayout({ source, demoSpaces, projectId, project, sessions, objects, canvas, createSession: create, placeHint, fail }: LayoutOptions): MesaLayout {
  const real = source !== undefined;
  const [doc, setDoc] = useState<ProjectLayout>(EMPTY_LAYOUT);
  const [recents, setRecents] = useState<RecentProject[]>([]);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  /* Movimientos en viaje, por sesión: se ven ya y se retiran cuando el guardado contesta. */
  const [moves, setMoves] = useState<ReadonlyMap<string, { box: Partial<Box>; pending: number }>>(new Map());
  /* Sesiones recién creadas aquí: su sitio se conoce antes de que llegue la foto que las trae. */
  const [created, setCreated] = useState<ReadonlyMap<string, SessionPlace>>(new Map());

  const accept = useCallback((layout: ProjectLayout, projects: RecentProject[]) => {
    setDoc((current) => (same(current, layout) ? current : layout));
    setRecents((current) => (same(current, projects) ? current : projects));
  }, []);

  /* ---------- Espacios ---------- */

  const stored = useRef(new Map<string, string | undefined>());
  if (real && projectId && !stored.current.has(projectId)) stored.current.set(projectId, readSpace(projectId));
  const activeSpaceId = real ? spaceIdOf(chosen[projectId] ?? stored.current.get(projectId), doc.spaces) : (chosen[projectId] ?? demoSpaces[0]?.id);

  const goToSpace = useCallback(
    (id: string) => {
      setChosen((all) => ({ ...all, [projectId]: id }));
      if (real && projectId) {
        stored.current.set(projectId, id);
        writeSpace(projectId, id);
      }
    },
    [projectId, real],
  );

  const placeOf = useCallback((id: string): SessionPlace | undefined => doc.sessions[id] ?? created.get(id) ?? placeHint?.(id), [doc.sessions, created, placeHint]);
  const spaceOfSession = useCallback((id: string) => spaceIdOf(placeOf(id)?.spaceId, doc.spaces), [placeOf, doc.spaces]);

  const spaces = useMemo<MesaSpace[]>(() => {
    if (!real) return demoSpaces;
    return [{ id: MAIN_SPACE, name: MAIN_SPACE_NAME }, ...doc.spaces].map((space) => {
      const states = sessions.filter((session) => spaceOfSession(session.id) === space.id).map(sessionState);
      const attention = states.filter((state) => state.needsYou).length;
      const working = states.filter((state) => !state.needsYou && state.tone === 'working').length;
      return { id: space.id, projectId, name: space.name, ...(attention ? { attention } : {}), ...(working ? { working } : {}) };
    });
  }, [real, demoSpaces, doc.spaces, sessions, spaceOfSession, projectId]);

  const visible = useMemo(() => (real ? sessions.filter((session) => spaceOfSession(session.id) === activeSpaceId) : sessions), [real, sessions, spaceOfSession, activeSpaceId]);

  const cleanObjects = useMemo(() => {
    if (!real || !objects.some((item) => item.spaceId && !doc.spaces.some((space) => space.id === item.spaceId))) return objects;
    return objects.map((item) => {
      if (!item.spaceId || doc.spaces.some((space) => space.id === item.spaceId)) return item;
      const { spaceId: _orphan, ...rest } = item;
      return rest as CanvasObjectDocument;
    });
  }, [real, objects, doc.spaces]);

  /* ---------- Cajas ---------- */

  /** Lo que ya ocupa sitio en el espacio además de las sesiones: sus objetos abiertos (un grupo es un marco, no estorba). */
  const obstacles = useMemo(
    () => (real ? cleanObjects.filter((item) => (item.spaceId ?? MAIN_SPACE) === activeSpaceId && !item.hidden && item.kind !== 'group').map(boxOf) : []),
    [real, cleanObjects, activeSpaceId],
  );

  const arranged = useMemo(() => {
    if (!real) return { boxes: new Map<string, Box>(), relocated: [] as string[] };
    const places: Record<string, SessionPlace> = {};
    for (const session of visible) {
      const base = placeOf(session.id);
      const move = moves.get(session.id)?.box;
      if (base || move) places[session.id] = { ...base, ...move } as SessionPlace;
    }
    return arrangeSessions(visible.map((session) => session.id), places, obstacles);
  }, [real, visible, placeOf, moves, obstacles]);
  const boxes = arranged.boxes;

  /* Lo último, para los manejadores que viven más que un render. */
  const state = useRef({ source, projectId, doc, boxes, obstacles, activeSpaceId, objects: cleanObjects, fail, create });
  state.current = { source, projectId, doc, boxes, obstacles, activeSpaceId, objects: cleanObjects, fail, create };

  const write = useCallback((id: string, box: Partial<Box>) => {
    const { source: store, fail: report } = state.current;
    if (!store) return;
    setMoves((current) => {
      const next = new Map(current);
      const entry = next.get(id);
      next.set(id, { box: { ...entry?.box, ...box }, pending: (entry?.pending ?? 0) + 1 });
      return next;
    });
    /* La foto con el cambio llega antes que la confirmación: al contestar ya se puede retirar lo optimista. */
    store.moveSession(id, box).catch(report).finally(() =>
      setMoves((current) => {
        const entry = current.get(id);
        if (!entry) return current;
        const next = new Map(current);
        if (entry.pending <= 1) next.delete(id);
        else next.set(id, { ...entry, pending: entry.pending - 1 });
        return next;
      }),
    );
  }, []);

  /* Una sesión sin posición cayó en un hueco: se guarda ahí, una vez, para que la app anterior la vea igual. */
  const settled = useRef(new Set<string>());
  useEffect(() => {
    for (const id of arranged.relocated) {
      const box = arranged.boxes.get(id);
      if (!box) continue;
      const key = `${id}@${box.x},${box.y}`;
      if (settled.current.has(key)) continue;
      settled.current.add(key);
      write(id, box);
    }
  }, [arranged, write]);

  /* Lo creado aquí deja de recordarse cuando la foto del host ya lo trae. */
  useEffect(() => {
    if (created.size === 0 || ![...created.keys()].some((id) => doc.sessions[id])) return;
    setCreated((current) => new Map([...current].filter(([id]) => !doc.sessions[id])));
  }, [created, doc.sessions]);

  const moveSessions = useCallback(
    (ids: readonly string[], dx: number, dy: number) => {
      for (const id of ids) {
        const box = state.current.boxes.get(id);
        if (box && (dx !== 0 || dy !== 0)) write(id, placed(box.x + dx, box.y + dy));
      }
    },
    [write],
  );

  const frameActions = useMemo<SessionFrameActions>(
    () => ({
      box: (id) => state.current.boxes.get(id),
      zoom: () => canvas.current?.getCamera().z ?? 1,
      snap(id, dx, dy) {
        const box = state.current.boxes.get(id);
        if (!box) return { dx, dy };
        const others = [...[...state.current.boxes].filter(([other]) => other !== id).map(([, item]) => item), ...state.current.obstacles];
        return snapMove(box, dx, dy, others, canvas.current?.getCamera().z ?? 1);
      },
      move: (id, dx, dy) => moveSessions([id], dx, dy),
      resize: (id, size) => write(id, size),
    }),
    [canvas, moveSessions, write],
  );

  const frame = useCallback(
    (session: Session, node: ReactNode): ReactNode => (real ? createElement(SessionFrame, { id: session.id, title: session.title, actions: frameActions }, node) : node),
    [real, frameActions],
  );

  /* ---------- Crear una sesión en un hueco ---------- */

  const spot = useCallback(
    (size: { width: number; height: number }, at?: { x: number; y: number }): SessionPlace | undefined => {
      const { source: store, boxes: taken, obstacles: others, activeSpaceId: space } = state.current;
      if (!store) return undefined;
      const all = [...taken.values(), ...others];
      let view: { x: number; y: number; width: number; height: number } | undefined;
      canvas.current?.subscribeView((next) => {
        view = next;
      })();
      /* En un espacio vacío, en el origen; si no, lo más cerca posible del centro de lo que se ve. */
      const box = at ? spotNear(size, all, at) : all.length === 0 || !view ? spotAfter(size, all, { x: 0, y: 0 }) : spotNear(size, all, { x: view.x + view.width / 2, y: view.y + view.height / 2 });
      return { ...box, ...(space ? { spaceId: space } : {}) };
    },
    [canvas],
  );

  const createSession = useCallback(
    async (title: string, at?: { x: number; y: number }) => {
      const place = spot(SESSION_SIZE, at);
      if (!place) return state.current.create(title);
      const session = await state.current.create(title, place);
      setCreated((current) => new Map(current).set(session.id, place));
      return session;
    },
    [spot],
  );

  const reveal = useCallback(
    (sessionId: string) => {
      if (!real) return;
      const space = spaceOfSession(sessionId);
      if (space !== activeSpaceId) goToSpace(space);
    },
    [real, spaceOfSession, activeSpaceId, goToSpace],
  );

  /* ---------- Cámara por proyecto y espacio ---------- */

  /* La última cámara de cada lienzo en esta ventana, lo último que se pidió guardar y lo que espera su turno. */
  const cameras = useRef(new Map<string, CanvasCamera>());
  const sent = useRef(new Map<string, HostCamera>());
  const waiting = useRef(new Map<string, { timer: number; run: () => Promise<void> }>());
  /* Solo se guarda una vista que alguien movió: abrir un proyecto no reescribe su cámara con el encuadre automático. */
  const touched = useRef(false);
  const key = canvasKey(projectId, activeSpaceId ?? MAIN_SPACE);
  useEffect(() => {
    touched.current = false;
    const touch = () => {
      touched.current = true;
    };
    window.addEventListener('pointerdown', touch, true);
    window.addEventListener('wheel', touch, { capture: true, passive: true });
    window.addEventListener('keydown', touch, true);
    return () => {
      window.removeEventListener('pointerdown', touch, true);
      window.removeEventListener('wheel', touch, true);
      window.removeEventListener('keydown', touch, true);
    };
  }, [key]);

  const flush = useCallback(async () => {
    const pending = [...waiting.current.values()];
    waiting.current.clear();
    for (const item of pending) window.clearTimeout(item.timer);
    await Promise.all(pending.map((item) => item.run()));
  }, []);
  /* Al cerrar la ventana, lo pendiente sale ya (sin garantía de que llegue: es solo la vista). */
  useEffect(() => {
    const leave = () => void flush();
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [flush]);

  const store = useMemo<CanvasStore | undefined>(() => {
    if (!real) return undefined;
    const hostCamera = (project: string, space: string): HostCamera | undefined => {
      const { projectId: open, doc: layout } = state.current;
      if (project !== open) return undefined;
      return space === MAIN_SPACE ? layout.camera : layout.spaces.find((item) => item.id === space)?.camera;
    };
    return {
      get(id) {
        const local = cameras.current.get(id);
        if (local) return { camera: local, selection: null };
        const [project = '', space = MAIN_SPACE] = id.split('\n');
        const saved = project === state.current.projectId ? savedCamera(state.current.doc, space) : undefined;
        return saved ? { camera: saved, selection: null } : undefined;
      },
      set(id, next) {
        if (!next.camera) return;
        cameras.current.set(id, next.camera);
        const [project = '', space = MAIN_SPACE] = id.split('\n');
        if (!touched.current || !project) return;
        const camera = toHostCamera(next.camera);
        const before = waiting.current.get(id);
        if (before) window.clearTimeout(before.timer);
        waiting.current.delete(id);
        const base = sent.current.get(id) ?? hostCamera(project, space);
        if (base && sameCamera(base, camera)) return;
        const run = async () => {
          const { source: target, fail: report } = state.current;
          if (!target) return;
          sent.current.set(id, camera);
          try {
            await target.change(project, { type: 'camera', spaceId: space, camera });
          } catch (error) {
            sent.current.delete(id);
            /* Cambiar de proyecto o borrar el espacio antes de que se guarde su vista no es un fallo que enseñar. */
            if (!/El proyecto cambió|ya no existe/.test(error instanceof Error ? error.message : String(error))) report(error);
          }
        };
        const timer = window.setTimeout(() => {
          waiting.current.delete(id);
          void run();
        }, CAMERA_SAVE_MS);
        waiting.current.set(id, { timer, run });
      },
    };
  }, [real]);

  /* El lienzo solo avisa a su almacén al acabar un gesto o una animación; un paneo con la rueda o un zoom sin
     animación (movimiento reducido) no pasan por ahí. Se sigue la vista: el guardado ya espera a que se aquiete. */
  useEffect(() => {
    if (!store) return;
    return canvas.current?.subscribeView(() => {
      const camera = canvas.current?.getCamera();
      if (camera) store.set(key, { camera });
    });
  }, [store, key, canvas]);

  /* ---------- Espacios y proyecto: guardar ---------- */

  const newSpace = useMemo(() => {
    if (!source || !projectId) return undefined;
    return () => {
      /* Nace con la cámara inicial: el lienzo encuadra solo hasta que alguien elija una vista. */
      void source
        .change(projectId, { type: 'space-create', name: '', camera: { x: 0, y: 0, zoom: 1 } })
        .then((space) => {
          if (space) goToSpace(space.id);
        })
        .catch(state.current.fail);
    };
  }, [source, projectId, goToSpace]);

  const renameSpace = useMemo(() => {
    if (!source || !projectId || !activeSpaceId) return undefined;
    return async (name: string) => {
      await source.change(projectId, { type: 'space-rename', id: activeSpaceId, name });
    };
  }, [source, projectId, activeSpaceId]);

  const removeSpace = useMemo(() => {
    if (!source || !projectId) return undefined;
    return async (id: string) => {
      await source.change(projectId, { type: 'space-remove', id });
    };
  }, [source, projectId]);

  const shiftSpace = useMemo(() => {
    const at = doc.spaces.findIndex((space) => space.id === activeSpaceId);
    if (!source || !projectId || at < 0 || doc.spaces.length < 2) return undefined;
    return (by: -1 | 1) => {
      const to = at + by;
      if (to < 0 || to >= doc.spaces.length) return;
      void source.change(projectId, { type: 'space-order', id: doc.spaces[at]!.id, to }).catch(state.current.fail);
    };
  }, [source, projectId, doc.spaces, activeSpaceId]);

  const moveToSpace = useMemo(() => {
    if (!source || !projectId) return undefined;
    return async (ids: readonly string[], spaceId: string) => {
      await source.change(projectId, { type: 'nodes-space', ids: [...ids], spaceId });
    };
  }, [source, projectId]);

  const renameProject = useMemo(() => {
    if (!source || !projectId) return undefined;
    return async (name: string) => {
      await source.change(projectId, { type: 'project-rename', name });
    };
  }, [source, projectId]);

  const openProject = useCallback(
    async (id: string) => {
      const target = state.current.source;
      if (!target) return;
      await flush();
      await target.openProject(id);
    },
    [flush],
  );

  const projects = useMemo<SidebarProject[] | undefined>(() => {
    if (!real) return undefined;
    const listed = recents.map((item): SidebarProject => ({ id: item.id, name: item.name, branch: item.branch, ambient: 'blue' }));
    /* El abierto siempre está, con el nombre y la rama que ya se conocen de él. */
    if (!project) return listed;
    return [project, ...listed.filter((item) => item.id !== project.id)];
  }, [real, recents, project]);

  const canvasProps = useMemo(
    () => (real ? { key, id: key, store, nodeCoordinates: 'plane' as const } : { key: 'mesa', id: undefined, store: undefined, nodeCoordinates: 'zone' as const }),
    [real, key, store],
  );

  return {
    accept,
    real,
    spaces,
    activeSpaceId,
    goToSpace,
    newSpace,
    renameSpace,
    removeSpace,
    shiftSpace,
    moveToSpace,
    sessions: visible,
    boxes,
    objects: cleanObjects,
    canvas: canvasProps,
    createSession,
    spot,
    frame,
    reveal,
    moveSessions,
    projects,
    openProject,
    renameProject,
    flush,
  };
}
