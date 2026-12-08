import { useEffect, useRef } from 'react';
import type { CanvasDetail } from '../types';
import { bandFor, centerOn, clampZ, flyPath, MAX_Z, MIN_Z, parseDuration, type Camera, type Rect } from './camera';

export type FrameListener = (camera: Camera, frameMs: number) => void;

export interface FlyOptions {
  /** Escala de destino; por defecto la actual, mínimo 1. */
  z?: number;
  /**
   * Banda con la que se llega, si la escala de destino la sostiene (histéresis): volar a un nodo libre lo deja
   * en la cercana aunque se venga de la media y la escala no alcance el umbral de entrada.
   */
  band?: CanvasDetail;
  onDone?: () => void;
}

export interface CameraController {
  get(): Camera;
  band(): CanvasDetail;
  size(): { width: number; height: number };
  /** Para `useSyncExternalStore`: avisa tras cada escritura de cámara. */
  subscribe(listener: () => void): () => void;
  /** Avisa en cada frame escrito, con la duración del frame. */
  onFrame(listener: FrameListener): () => void;
  /** Avisa cuando la cámara se asienta: al acabar un gesto o una animación (inercia, zoom suave, vuelo). */
  onSettle(listener: () => void): () => void;
  set(camera: Camera): void;
  panBy(dx: number, dy: number): void;
  /** Zoom suavizado (amortiguador crítico) anclado a (sx, sy) en pantalla. */
  zoomBy(factor: number, sx?: number, sy?: number): void;
  zoomTo(z: number): void;
  /** Suelta un arrastre con velocidad en px/ms (inercia). */
  release(vx: number, vy: number): void;
  stop(): void;
  flyTo(rect: Rect, options?: FlyOptions): void;
  /** Fija la cámara calculada para el tamaño del viewport; espera a que tenga tamaño. */
  fitWith(make: (width: number, height: number) => Camera): void;
  setGesture(active: boolean): void;
  setReducedMotion(reduced: boolean): void;
  /** Conecta viewport y plano; devuelve la desconexión. */
  attach(viewport: HTMLElement, plane: HTMLElement): () => void;
  dispose(): void;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Amortiguador crítico (smooth damp). */
function smoothDamp(current: number, target: number, velocity: number, smoothTime: number, dt: number) {
  const omega = 2 / Math.max(1, smoothTime);
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity + omega * change) * dt;
  return { value: target + (change + temp) * decay, velocity: (velocity - omega * temp) * decay };
}

export function createCameraController(initial: Camera): CameraController {
  let cam: Camera = { ...initial, z: clampZ(initial.z) };
  let band = bandFor(cam.z);
  let width = 0;
  let height = 0;
  let viewport: HTMLElement | null = null;
  let plane: HTMLElement | null = null;
  let raf = 0;
  let last = 0;
  let gesture = false;
  let reduced = false;
  let pendingFit: ((width: number, height: number) => Camera) | null = null;
  let zoom: { target: number; velocity: number; sx: number; sy: number } | null = null;
  let inertia: { vx: number; vy: number } | null = null;
  let fly: { start: number; duration: number; at: (t: number) => Camera; band?: CanvasDetail; onDone?: () => void } | null = null;
  const motion = { scale: 1, fly: 480, zoom: 90, inertia: 325 };
  const subscribers = new Set<() => void>();
  const frameListeners = new Set<FrameListener>();
  const settleListeners = new Set<() => void>();
  const settle = () => {
    for (const listener of settleListeners) listener();
  };

  const readMotion = () => {
    if (!viewport) return;
    const style = getComputedStyle(viewport);
    const scale = Number.parseFloat(style.getPropertyValue('--ph-canvas-motion-scale'));
    motion.scale = Number.isFinite(scale) ? Math.max(0, scale) : 1;
    motion.fly = parseDuration(style.getPropertyValue('--ph-canvas-motion-fly'), 480);
    motion.zoom = parseDuration(style.getPropertyValue('--ph-canvas-motion-zoom'), 90);
    motion.inertia = parseDuration(style.getPropertyValue('--ph-canvas-motion-inertia'), 325);
  };
  const instant = () => reduced || motion.scale === 0;
  /** Al llegar de un vuelo: la banda pedida, solo si la escala la sostiene. */
  const arrive = (wanted: CanvasDetail | undefined) => {
    if (wanted && bandFor(cam.z, wanted) === wanted) band = wanted;
  };

  const write = (frameMs: number) => {
    if (plane) plane.style.transform = `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.z})`;
    band = bandFor(cam.z, band);
    for (const listener of frameListeners) listener(cam, frameMs);
    for (const listener of subscribers) listener();
  };

  const tick = (now: number) => {
    raf = 0;
    const dt = last === 0 ? 16 : Math.min(64, now - last);
    last = now;
    let active = false;
    const animating = fly !== null || zoom !== null || inertia !== null;

    if (fly) {
      const t = Math.min(1, (now - fly.start) / fly.duration);
      cam = fly.at(easeInOut(t));
      if (t < 1) active = true;
      else {
        const done = fly.onDone;
        arrive(fly.band);
        fly = null;
        done?.();
      }
    }

    if (zoom) {
      const current = Math.log(cam.z);
      const next = smoothDamp(current, zoom.target, zoom.velocity, motion.zoom * motion.scale, dt);
      const settled = Math.abs(next.value - zoom.target) < 1e-3 && Math.abs(next.velocity) < 1e-4;
      const z = Math.exp(settled ? zoom.target : next.value);
      const wx = (zoom.sx - cam.x) / cam.z;
      const wy = (zoom.sy - cam.y) / cam.z;
      cam = { x: zoom.sx - wx * z, y: zoom.sy - wy * z, z };
      if (settled) zoom = null;
      else {
        zoom.velocity = next.velocity;
        active = true;
      }
    }

    if (inertia) {
      cam = { ...cam, x: cam.x + inertia.vx * dt, y: cam.y + inertia.vy * dt };
      const decay = Math.exp(-dt / Math.max(1, motion.inertia * motion.scale));
      inertia.vx *= decay;
      inertia.vy *= decay;
      if (Math.hypot(inertia.vx, inertia.vy) < 0.01) inertia = null;
      else active = true;
    }

    write(dt);
    if (active) raf = requestAnimationFrame(tick);
    else {
      last = 0;
      if (!gesture && plane) plane.style.willChange = '';
      if (animating && !gesture) settle();
    }
  };

  const schedule = () => {
    if (raf === 0) raf = requestAnimationFrame(tick);
  };

  const stop = () => {
    zoom = null;
    inertia = null;
    fly = null;
  };

  const center = () => ({ sx: width / 2, sy: height / 2 });

  const controller: CameraController = {
    get: () => cam,
    band: () => band,
    size: () => ({ width, height }),
    subscribe(listener) {
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
    onFrame(listener) {
      frameListeners.add(listener);
      return () => frameListeners.delete(listener);
    },
    onSettle(listener) {
      settleListeners.add(listener);
      return () => settleListeners.delete(listener);
    },
    set(camera) {
      stop();
      cam = { ...camera, z: clampZ(camera.z) };
      schedule();
    },
    panBy(dx, dy) {
      inertia = null;
      fly = null;
      cam = { ...cam, x: cam.x + dx, y: cam.y + dy };
      if (zoom) {
        zoom.sx += dx;
        zoom.sy += dy;
      }
      schedule();
    },
    zoomBy(factor, sx = center().sx, sy = center().sy) {
      inertia = null;
      fly = null;
      if (!zoom) readMotion();
      const base = zoom?.target ?? Math.log(cam.z);
      const target = Math.min(Math.log(MAX_Z), Math.max(Math.log(MIN_Z), base + Math.log(factor)));
      if (instant()) {
        zoom = null;
        const z = Math.exp(target);
        const wx = (sx - cam.x) / cam.z;
        const wy = (sy - cam.y) / cam.z;
        cam = { x: sx - wx * z, y: sy - wy * z, z };
        schedule();
        return;
      }
      zoom = { target, velocity: zoom?.velocity ?? 0, sx, sy };
      schedule();
    },
    zoomTo(z) {
      controller.zoomBy(clampZ(z) / (zoom ? Math.exp(zoom.target) : cam.z));
    },
    release(vx, vy) {
      readMotion();
      if (instant() || Math.hypot(vx, vy) < 0.05) return;
      inertia = { vx, vy };
      schedule();
    },
    stop,
    flyTo(rect, options = {}) {
      readMotion();
      stop();
      const z = clampZ(options.z ?? Math.max(1, cam.z));
      const target = centerOn(rect, width, height, z);
      if (instant() || width === 0) {
        cam = target;
        arrive(options.band);
        schedule();
        options.onDone?.();
        return;
      }
      const path = flyPath(cam, target, width, height);
      const factor = Math.min(2, Math.max(0.75, path.length / 2));
      fly = { start: performance.now(), duration: motion.fly * motion.scale * factor, at: path.at, band: options.band, onDone: options.onDone };
      if (plane) plane.style.willChange = 'transform';
      schedule();
    },
    fitWith(make) {
      if (width === 0 || height === 0) {
        pendingFit = make;
        return;
      }
      pendingFit = null;
      controller.set(make(width, height));
    },
    setGesture(active) {
      const ended = gesture && !active;
      gesture = active;
      if (plane) plane.style.willChange = active ? 'transform' : '';
      if (ended) settle();
    },
    setReducedMotion(value) {
      reduced = value;
      if (value) stop();
    },
    attach(nextViewport, nextPlane) {
      viewport = nextViewport;
      plane = nextPlane;
      readMotion();
      const measure = () => {
        width = nextViewport.clientWidth;
        height = nextViewport.clientHeight;
        if (pendingFit && width > 0 && height > 0) {
          cam = pendingFit(width, height);
          pendingFit = null;
        }
        write(0);
      };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(nextViewport);
      return () => {
        observer.disconnect();
        if (viewport === nextViewport) viewport = null;
        if (plane === nextPlane) plane = null;
      };
    },
    dispose() {
      if (raf !== 0) cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
      stop();
    },
  };
  return controller;
}

/** Controlador de cámara estable para la vida del componente. */
export function useCamera(initial: () => Camera, reducedMotion: boolean): CameraController {
  const ref = useRef<CameraController | null>(null);
  if (ref.current === null) ref.current = createCameraController(initial());
  const controller = ref.current;
  useEffect(() => controller.setReducedMotion(reducedMotion), [controller, reducedMotion]);
  useEffect(() => () => controller.dispose(), [controller]);
  return controller;
}
