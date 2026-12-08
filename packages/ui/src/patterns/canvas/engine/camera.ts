import type { CanvasDetail } from '../types';

/** Cámara: `screen = world · z + (x, y)`. */
export interface Camera {
  x: number;
  y: number;
  z: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MIN_Z = 0.1;
export const MAX_Z = 4;
/** Umbrales de banda: far < 0.6 ≤ mid < 1.1 ≤ near. */
export const BAND_MID = 0.6;
export const BAND_NEAR = 1.1;
export const BAND_HYSTERESIS = 0.05;
/** La escala más baja que sostiene la banda cercana cuando ya se está en ella (umbral menos histéresis). */
export const NEAR_FLOOR = BAND_NEAR - BAND_HYSTERESIS;
/** Paso de acercar y alejar: el mismo para botones, teclas y quien controle el lienzo desde fuera. */
export const ZOOM_STEP = 1.2;

export const clampZ = (z: number) => Math.min(MAX_Z, Math.max(MIN_Z, z));

/** Banda de detalle con histéresis respecto a la banda anterior. */
export function bandFor(z: number, previous?: CanvasDetail): CanvasDetail {
  const h = previous === undefined ? 0 : BAND_HYSTERESIS;
  const upMid = previous === 'far' ? BAND_MID + h : BAND_MID - h;
  const upNear = previous === 'near' ? BAND_NEAR - h : BAND_NEAR + h;
  if (previous === undefined) return z < BAND_MID ? 'far' : z < BAND_NEAR ? 'mid' : 'near';
  return z < upMid ? 'far' : z < upNear ? 'mid' : 'near';
}

/** Zoom anclado al punto de pantalla (sx, sy). */
export function zoomAt(camera: Camera, z: number, sx: number, sy: number): Camera {
  const next = clampZ(z);
  const wx = (sx - camera.x) / camera.z;
  const wy = (sy - camera.y) / camera.z;
  return { x: sx - wx * next, y: sy - wy * next, z: next };
}

/** Cámara que encuadra `rect` en un viewport de `width × height`. */
export function fitRect(rect: Rect, width: number, height: number, padding = 32, maxZ = 1): Camera {
  const z = clampZ(
    Math.min(
      maxZ,
      (width - 2 * padding) / Math.max(1, rect.width),
      (height - 2 * padding) / Math.max(1, rect.height),
    ),
  );
  return { x: (width - rect.width * z) / 2 - rect.x * z, y: (height - rect.height * z) / 2 - rect.y * z, z };
}

/** Cámara que centra `rect` a la escala `z`. */
export function centerOn(rect: Rect, width: number, height: number, z: number): Camera {
  return {
    x: width / 2 - (rect.x + rect.width / 2) * z,
    y: height / 2 - (rect.y + rect.height / 2) * z,
    z,
  };
}

/** Lo que tapan los instrumentos que flotan sobre el lienzo, en px de pantalla desde cada orilla. */
export interface Occlusion {
  left?: number;
  top?: number;
  bottom?: number;
}

/** De la franja inferior solo se respeta hasta esta fracción del alto: una conversación muy larga no echa el nodo de la vista. */
export const OCCLUDE_BOTTOM_MAX = 0.4;

/**
 * La caja a la que hay que volar para que `rect`, a la escala `z`, quede en la parte libre del viewport y no
 * bajo lo que flota. Si cabe en el alto libre, centrada en él; si no cabe, con su borde inferior en el borde
 * libre de abajo (ahí está lo que se usa de una sesión: el campo y sus controles) y lo que sobra, por arriba.
 * Sin nada que tape devuelve la misma caja.
 */
export function focusTarget(rect: Rect, z: number, width: number, height: number, occlusion: Occlusion = {}): Rect {
  const left = Math.max(0, occlusion.left ?? 0);
  const top = Math.max(0, occlusion.top ?? 0);
  const bottom = height - Math.min(Math.max(0, occlusion.bottom ?? 0), height * OCCLUDE_BOTTOM_MAX);
  const tall = rect.height * z;
  const cx = left + (width - left) / 2;
  const cy = tall <= bottom - top ? top + (bottom - top) / 2 : bottom - tall / 2;
  return { ...rect, x: rect.x + (width / 2 - cx) / z, y: rect.y + (height / 2 - cy) / z };
}

/**
 * La escala a la que volar a un nodo de alto `tall` (unidades del plano) para que quepa entero en el alto libre:
 * la pedida si cabe; si no, la que lo ajusta al alto libre, sin bajar de `floor` (por debajo el nodo dejaría la
 * banda en la que se trabaja con él). Si no cabe ni a `floor`, se queda en `floor` y `focusTarget` decide qué sobra.
 */
export function focusZoom(tall: number, z: number, height: number, occlusion: Occlusion = {}, floor = NEAR_FLOOR): number {
  const top = Math.max(0, occlusion.top ?? 0);
  const bottom = height - Math.min(Math.max(0, occlusion.bottom ?? 0), height * OCCLUDE_BOTTOM_MAX);
  const free = bottom - top;
  if (tall <= 0 || free <= 0 || tall * z <= free) return z;
  return Math.min(z, Math.max(floor, free / tall));
}

/** Área del mundo visible, ampliada `margin` pantallas por lado. */
export function visibleWorld(camera: Camera, width: number, height: number, margin = 0): Rect {
  const w = width / camera.z;
  const h = height / camera.z;
  return { x: -camera.x / camera.z - w * margin, y: -camera.y / camera.z - h * margin, width: w * (1 + 2 * margin), height: h * (1 + 2 * margin) };
}

export const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Trayectoria suave entre dos cámaras (van Wijk & Nuij): si el destino está lejos,
 * aleja y luego acerca. Devuelve la función de interpolación y su longitud `S`.
 */
export function flyPath(from: Camera, to: Camera, width: number, height: number) {
  const rho = Math.SQRT2;
  const r2 = rho * rho;
  const c0 = { x: (width / 2 - from.x) / from.z, y: (height / 2 - from.y) / from.z };
  const c1 = { x: (width / 2 - to.x) / to.z, y: (height / 2 - to.y) / to.z };
  const w0 = width / from.z;
  const w1 = width / to.z;
  const dx = c1.x - c0.x;
  const dy = c1.y - c0.y;
  const d = Math.hypot(dx, dy);

  const at = (cx: number, cy: number, w: number): Camera => {
    const z = clampZ(width / w);
    return { x: width / 2 - cx * z, y: height / 2 - cy * z, z };
  };

  if (d < 1e-6) {
    const S = Math.abs(Math.log(w1 / w0)) / rho;
    const k = w1 < w0 ? -1 : 1;
    return {
      length: S,
      at: (t: number) => at(c0.x, c0.y, w0 * Math.exp(k * rho * t * S)),
    };
  }

  const b0 = (w1 * w1 - w0 * w0 + r2 * r2 * d * d) / (2 * w0 * r2 * d);
  const b1 = (w1 * w1 - w0 * w0 - r2 * r2 * d * d) / (2 * w1 * r2 * d);
  const q0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
  const q1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
  const S = (q1 - q0) / rho;
  return {
    length: S,
    at: (t: number) => {
      if (t >= 1) return { ...to };
      const s = t * S;
      const coshr0 = Math.cosh(q0);
      const u = (w0 / (r2 * d)) * (coshr0 * Math.tanh(rho * s + q0) - Math.sinh(q0));
      return at(c0.x + u * dx, c0.y + u * dy, (w0 * coshr0) / Math.cosh(rho * s + q0));
    },
  };
}

/** Parsea una duración CSS (`120ms`, `0.3s`) a milisegundos. */
export function parseDuration(value: string, fallback: number): number {
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n)) return fallback;
  return value.trim().endsWith('ms') ? n : value.trim().endsWith('s') ? n * 1000 : n;
}
