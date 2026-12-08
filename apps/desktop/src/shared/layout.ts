/**
 * Dónde está cada cosa en la mesa: cajas de las sesiones, cámara, espacios y proyectos recientes. Es el
 * documento que cruza el IPC y el modelo puro que lo ordena: sin Electron, sin React y sin DOM, se prueba con
 * `node --test`.
 *
 * Un solo sistema de coordenadas, el del host: `x`, `y`, `width` y `height` de un nodo son píxeles del plano a
 * zoom 1, con el origen donde lo dejó el host (hay coordenadas negativas). La cámara es
 * `pantalla = plano · zoom + (x, y)`, igual que en la app anterior; aquí solo cambia el nombre del zoom
 * (`zoom` en el host, `z` en el `Canvas`).
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Cámara como la guarda el host (`workspace.camera` y `spaces[].camera`). */
export interface HostCamera {
  x: number;
  y: number;
  zoom: number;
}

/** Cámara del `Canvas` de la mesa. */
export interface CanvasCamera {
  x: number;
  y: number;
  z: number;
}

/** Un espacio con nombre del proyecto. El principal no está en la lista: es el proyecto sin `spaceId`. */
export interface SpaceDocument {
  id: string;
  name: string;
  camera: HostCamera;
}

/** Caja de una sesión tal como la guarda el host, y el espacio al que pertenece (`data.spaceId`). */
export interface SessionPlace extends Box {
  spaceId?: string;
}

export interface ProjectLayout {
  /** Cámara del espacio principal. */
  camera: HostCamera;
  spaces: SpaceDocument[];
  /** Por id de sesión. Una sesión sin caja válida en el host no aparece: la mesa le busca un hueco. */
  sessions: Record<string, SessionPlace>;
}

/** Un proyecto que el host conoce, con su uso (para ordenar los recientes) y la rama que tiene ahora su carpeta. */
export interface RecentProject {
  id: string;
  name: string;
  path: string;
  /** Vacía si la carpeta ya no es un repositorio legible. */
  branch: string;
  uses: number;
  lastAccessAt?: string;
}

/** Lo que la mesa pide guardar del proyecto abierto. `spaceId` vacío es el espacio principal. */
export type LayoutChange =
  | { type: 'camera'; spaceId: string; camera: HostCamera }
  | { type: 'space-create'; name: string; camera: HostCamera }
  | { type: 'space-rename'; id: string; name: string }
  /** Borra un espacio: sus sesiones y objetos pasan al principal, donde estaban. El principal no se borra. */
  | { type: 'space-remove'; id: string }
  /** Cambia el orden de un espacio: `to` es su posición nueva entre los espacios con nombre (0 = el primero tras el principal). */
  | { type: 'space-order'; id: string; to: number }
  /** Pasa sesiones u objetos a otro espacio (`spaceId` vacío: al principal). Conservan su caja. */
  | { type: 'nodes-space'; ids: string[]; spaceId: string }
  | { type: 'project-rename'; name: string };

/** Id del espacio principal en la mesa: el host no le da ninguno (sus nodos no llevan `spaceId`). */
export const MAIN_SPACE = '';
export const MAIN_SPACE_NAME = 'Principal';

/** Tamaño con el que nace una sesión: el de `SESSION_NODE_SIZE` del sistema de diseño. */
export const SESSION_SIZE = { width: 520, height: 600 } as const;
/** Por debajo de esto el nodo de sesión deja de leerse. */
export const SESSION_MIN = { width: 380, height: 320 } as const;
export const SESSION_MAX = 4000;
/** Aire entre nodos al buscarles hueco. */
export const LAYOUT_GAP = 48;
/** Límites del host para nombres y espacios (`host/store.mjs`). */
export const LAYOUT_LIMITS = { name: 80, spaces: 50, coordinate: 1e7 } as const;
/** Zoom del `Canvas` (`MIN_Z`, `MAX_Z`); el host admite hasta 10. */
export const ZOOM_RANGE = { min: 0.1, max: 4 } as const;
/** Imán: distancia en píxeles de pantalla a la que un borde se pega a otro. */
export const SNAP_PX = 6;
/** Paso al mover con las flechas, y con Mayús. */
export const NUDGE = { step: 8, big: 48 } as const;

export const EMPTY_LAYOUT: ProjectLayout = { camera: { x: 0, y: 0, zoom: 1 }, spaces: [], sessions: {} };

/* ---------- Espacios ---------- */

/** Espacio al que pertenece algo: el suyo si existe; si no tiene o se borró, el principal (nada desaparece). */
export function spaceIdOf(spaceId: string | undefined, spaces: readonly SpaceDocument[]): string {
  return spaceId && spaces.some((space) => space.id === spaceId) ? spaceId : MAIN_SPACE;
}

/** Nombre listo para guardar: sin espacios de más y dentro del límite. Vacío si no queda nada. */
export function cleanName(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, LAYOUT_LIMITS.name);
}

/** Nombre de un espacio nuevo sin nombre: el principal cuenta como el primero. */
export function nextSpaceName(spaces: readonly SpaceDocument[]): string {
  const taken = new Set(spaces.map((space) => space.name));
  for (let n = spaces.length + 2; ; n += 1) if (!taken.has(`Espacio ${n}`)) return `Espacio ${n}`;
}

/**
 * Un cambio como patch de `workspace.update`. Los espacios viajan enteros (el host sustituye la lista), así
 * que parte de la lista vigente. Falla si el espacio no existe o no cabe otro: no se guarda a medias.
 */
export function layoutPatch(
  view: Pick<ProjectLayout, 'camera' | 'spaces'>,
  change: LayoutChange,
  newId: () => string,
): { patch: { name?: string; camera?: HostCamera; spaces?: SpaceDocument[] }; space?: SpaceDocument } {
  if (change.type === 'project-rename') {
    const name = cleanName(change.name);
    if (!name) throw new Error('El proyecto necesita un nombre');
    return { patch: { name } };
  }
  if (change.type === 'camera') {
    if (change.spaceId === MAIN_SPACE) return { patch: { camera: change.camera } };
    if (!view.spaces.some((space) => space.id === change.spaceId)) throw new Error('Ese espacio ya no existe en el proyecto');
    return { patch: { spaces: view.spaces.map((space) => (space.id === change.spaceId ? { ...space, camera: change.camera } : space)) } };
  }
  if (change.type === 'space-create') {
    if (view.spaces.length >= LAYOUT_LIMITS.spaces) throw new Error(`Un proyecto admite hasta ${LAYOUT_LIMITS.spaces} espacios`);
    const space = { id: newId(), name: cleanName(change.name) || nextSpaceName(view.spaces), camera: change.camera };
    return { patch: { spaces: [...view.spaces, space] }, space };
  }
  /* Mover nodos de espacio no toca el proyecto: lo hace quien escribe los nodos (`spacePatch`). */
  if (change.type === 'nodes-space') {
    if (change.spaceId !== MAIN_SPACE && !view.spaces.some((space) => space.id === change.spaceId)) throw new Error('Ese espacio ya no existe en el proyecto');
    return { patch: {} };
  }
  const current = view.spaces.find((space) => space.id === change.id);
  if (!current) throw new Error('Ese espacio ya no existe en el proyecto');
  if (change.type === 'space-remove') return { patch: { spaces: view.spaces.filter((space) => space.id !== change.id) }, space: current };
  if (change.type === 'space-order') {
    const rest = view.spaces.filter((space) => space.id !== change.id);
    const to = clamp(Math.round(change.to), 0, rest.length);
    return { patch: { spaces: [...rest.slice(0, to), current, ...rest.slice(to)] }, space: current };
  }
  const name = cleanName(change.name);
  if (!name) throw new Error('El espacio necesita un nombre');
  const space = { ...current, name };
  return { patch: { spaces: view.spaces.map((item) => (item.id === change.id ? space : item)) }, space };
}

/**
 * El `data` de un nodo del host con otro espacio. `node.update` sustituye `data` entero: se parte del vigente.
 * `undefined` si ya está en ese espacio (no hay nada que escribir). El principal es no llevar `spaceId`.
 */
export function spacePatch(data: Readonly<Record<string, unknown>>, spaceId: string): Record<string, unknown> | undefined {
  const current = typeof data['spaceId'] === 'string' ? data['spaceId'] : MAIN_SPACE;
  if (current === spaceId) return undefined;
  const { spaceId: _old, ...rest } = data;
  return spaceId === MAIN_SPACE ? rest : { ...rest, spaceId };
}

/* ---------- Cámara ---------- */

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Del host al lienzo. Mismo sistema: solo se acota el zoom al rango del lienzo. */
export function toCanvasCamera(camera: HostCamera): CanvasCamera {
  return { x: camera.x, y: camera.y, z: clamp(camera.zoom, ZOOM_RANGE.min, ZOOM_RANGE.max) };
}

/** Del lienzo al host, sin decimales que no se ven (centésimas de píxel, diezmilésimas de zoom). */
export function toHostCamera(camera: CanvasCamera): HostCamera {
  const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;
  return {
    x: clamp(round(camera.x, 2), -LAYOUT_LIMITS.coordinate, LAYOUT_LIMITS.coordinate),
    y: clamp(round(camera.y, 2), -LAYOUT_LIMITS.coordinate, LAYOUT_LIMITS.coordinate),
    zoom: clamp(round(camera.z, 4), ZOOM_RANGE.min, ZOOM_RANGE.max),
  };
}

/** La cámara con la que el host crea un proyecto o que nunca se movió: no es una vista elegida por nadie. */
export const isInitialCamera = (camera: HostCamera) => camera.x === 0 && camera.y === 0 && camera.zoom === 1;

export const sameCamera = (a: HostCamera, b: HostCamera) => a.x === b.x && a.y === b.y && a.zoom === b.zoom;

/** La cámara guardada de un espacio, o `undefined` si nadie la eligió (entonces el lienzo encuadra solo). */
export function savedCamera(layout: Pick<ProjectLayout, 'camera' | 'spaces'>, spaceId: string): CanvasCamera | undefined {
  const camera = spaceId === MAIN_SPACE ? layout.camera : layout.spaces.find((space) => space.id === spaceId)?.camera;
  return camera && !isInitialCamera(camera) ? toCanvasCamera(camera) : undefined;
}

/* ---------- Cajas ---------- */

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Una caja que se puede pintar: cuatro números finitos y lados positivos. */
export const isBox = (box: Partial<Box> | undefined): box is Box =>
  !!box && finite(box.x) && finite(box.y) && finite(box.width) && finite(box.height) && box.width > 0 && box.height > 0;

/** `a` y `b` se pisan, o quedan a menos de `gap`. */
export const overlaps = (a: Box, b: Box, gap = 0) =>
  a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;

const free = (box: Box, taken: readonly Box[]) => !taken.some((other) => overlaps(box, other, LAYOUT_GAP / 2));

/**
 * Hueco libre para una caja de `size`, lo más cerca posible de `center`: se prueba centrada ahí y, si pisa
 * algo, en anillos de celdas alrededor (primero las más cercanas; a igual distancia, a la derecha y abajo).
 */
export function spotNear(size: { width: number; height: number }, taken: readonly Box[], center: { x: number; y: number }): Box {
  const origin = { x: Math.round(center.x - size.width / 2), y: Math.round(center.y - size.height / 2) };
  const stepX = size.width + LAYOUT_GAP;
  const stepY = size.height + LAYOUT_GAP;
  for (let ring = 0; ring <= 24; ring += 1) {
    const cells: { i: number; j: number }[] = [];
    for (let j = -ring; j <= ring; j += 1) for (let i = -ring; i <= ring; i += 1) if (Math.max(Math.abs(i), Math.abs(j)) === ring) cells.push({ i, j });
    cells.sort((a, b) => a.i * a.i + a.j * a.j - (b.i * b.i + b.j * b.j) || b.i - a.i || b.j - a.j);
    for (const { i, j } of cells) {
      const box = { x: origin.x + i * stepX, y: origin.y + j * stepY, ...size };
      if (free(box, taken)) return box;
    }
  }
  return { ...origin, ...size };
}

/** Hueco libre en filas de `columns` celdas desde `origin`, hacia la derecha y hacia abajo: la rejilla de siempre. */
export function spotAfter(size: { width: number; height: number }, taken: readonly Box[], origin: { x: number; y: number }, columns = 3): Box {
  for (let index = 0; index < 4096; index += 1) {
    const box = { x: Math.round(origin.x) + (index % columns) * (size.width + LAYOUT_GAP), y: Math.round(origin.y) + Math.floor(index / columns) * (size.height + LAYOUT_GAP), ...size };
    if (free(box, taken)) return box;
  }
  return { x: Math.round(origin.x), y: Math.round(origin.y), ...size };
}

/** Lado de una sesión dentro de lo que el nodo aguanta. */
const sessionSide = (box: Box): Box => ({
  ...box,
  width: clamp(box.width, SESSION_MIN.width, SESSION_MAX),
  height: clamp(box.height, SESSION_MIN.height, SESSION_MAX),
});

/**
 * Las cajas de las sesiones de un espacio. Cada una va donde dice el host. Una sesión «sin posición» es la que
 * no trae caja válida o la que nació exactamente en la esquina de otra anterior (el host pone 0,0 a lo que se
 * crea sin sitio): esas caen en un hueco libre, en filas desde esa esquina. `relocated` son las que cambiaron
 * de sitio: quien llama decide si lo guarda.
 */
export function arrangeSessions(ids: readonly string[], places: Readonly<Record<string, SessionPlace>>, obstacles: readonly Box[] = []): { boxes: Map<string, Box>; relocated: string[] } {
  const boxes = new Map<string, Box>();
  const corners = new Set<string>();
  const pending: { id: string; from: Box | undefined }[] = [];
  for (const id of ids) {
    const place = places[id];
    const box = isBox(place) ? sessionSide({ x: place.x, y: place.y, width: place.width, height: place.height }) : undefined;
    const corner = box ? `${box.x},${box.y}` : '';
    if (box && !corners.has(corner)) {
      corners.add(corner);
      boxes.set(id, box);
    } else pending.push({ id, from: box });
  }
  const relocated: string[] = [];
  for (const { id, from } of pending) {
    const size = from ? { width: from.width, height: from.height } : { ...SESSION_SIZE };
    const box = spotAfter(size, [...boxes.values(), ...obstacles], from ?? { x: 0, y: 0 });
    boxes.set(id, box);
    relocated.push(id);
  }
  /* En el orden pedido: es el orden en que se pintan. */
  return { boxes: new Map(ids.map((id) => [id, boxes.get(id)!])), relocated };
}

/** Tamaño de una sesión tras arrastrar su esquina. */
export function resizedSession(box: Box, dx: number, dy: number): { width: number; height: number } {
  return { width: clamp(Math.round(box.width + dx), SESSION_MIN.width, SESSION_MAX), height: clamp(Math.round(box.height + dy), SESSION_MIN.height, SESSION_MAX) };
}

/**
 * Imán: cuánto corregir un desplazamiento para que la caja movida quede pegada a otra. Por eje, bordes con
 * bordes y centro con centro, si quedan a menos de `SNAP_PX` de pantalla; gana el más cercano. Sin candidato,
 * el desplazamiento no cambia.
 */
export function snapMove(box: Box, dx: number, dy: number, others: readonly Box[], zoom: number): { dx: number; dy: number } {
  const reach = SNAP_PX / (zoom > 0 ? zoom : 1);
  const axis = (start: number, size: number, delta: number, key: 'x' | 'y', side: 'width' | 'height') => {
    let best: number | undefined;
    for (const other of others) {
      for (const a of [0, 0.5, 1]) {
        for (const b of [0, 0.5, 1]) {
          if ((a === 0.5) !== (b === 0.5)) continue;
          const diff = other[key] + other[side] * b - (start + delta + size * a);
          if (Math.abs(diff) <= reach && (best === undefined || Math.abs(diff) < Math.abs(best))) best = diff;
        }
      }
    }
    return delta + (best ?? 0);
  };
  return { dx: axis(box.x, box.width, dx, 'x', 'width'), dy: axis(box.y, box.height, dy, 'y', 'height') };
}

/** Desplazamiento de una flecha del teclado; `undefined` si la tecla no es una flecha. */
export function nudgeOf(key: string, big: boolean): { dx: number; dy: number } | undefined {
  const step = big ? NUDGE.big : NUDGE.step;
  if (key === 'ArrowLeft') return { dx: -step, dy: 0 };
  if (key === 'ArrowRight') return { dx: step, dy: 0 };
  if (key === 'ArrowUp') return { dx: 0, dy: -step };
  if (key === 'ArrowDown') return { dx: 0, dy: step };
  return undefined;
}

/** Una posición dentro de lo que el host acepta, en píxeles enteros. */
export function placed(x: number, y: number): { x: number; y: number } {
  return { x: clamp(Math.round(x), -LAYOUT_LIMITS.coordinate, LAYOUT_LIMITS.coordinate), y: clamp(Math.round(y), -LAYOUT_LIMITS.coordinate, LAYOUT_LIMITS.coordinate) };
}

/* ---------- Proyectos ---------- */

/** Recientes como en la app anterior: el abierto primero; después los más usados y, a igual uso, el último abierto. */
export function sortProjects<T extends Pick<RecentProject, 'id' | 'name' | 'path' | 'uses' | 'lastAccessAt'>>(projects: readonly T[], activeId: string | undefined): T[] {
  const time = (project: T) => (project.lastAccessAt ? Date.parse(project.lastAccessAt) || 0 : 0);
  return [...projects].sort(
    (a, b) =>
      Number(b.id === activeId) - Number(a.id === activeId) ||
      b.uses - a.uses ||
      time(b) - time(a) ||
      a.name.localeCompare(b.name) ||
      a.path.localeCompare(b.path) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}
