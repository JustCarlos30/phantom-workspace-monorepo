/// <reference types="vite/client" />
import { useEffect, useRef, type RefObject } from 'react';
import styles from './PerfOverlay.module.css';
import type { CameraController } from './engine/useCamera';

export interface PerfStats {
  mounted: number;
  total: number;
  commits: number;
}

export interface PerfOverlayProps {
  controller: CameraController;
  /** Estadísticas que el canvas actualiza en cada commit. */
  stats: RefObject<PerfStats>;
  /** El canvas llama a esta función tras cada commit. */
  refresh: RefObject<(() => void) | null>;
}

/**
 * Panel de depuración: FPS, ms/frame, nodos montados/total y commits de React.
 * Escribe en el DOM directamente; no provoca renders.
 *
 * Estado: alpha.
 */
export function PerfOverlay({ controller, stats, refresh }: PerfOverlayProps) {
  const fpsRef = useRef<HTMLElement>(null);
  const msRef = useRef<HTMLElement>(null);
  const nodesRef = useRef<HTMLElement>(null);
  const commitsRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let average = 16.7;
    const paintStats = () => {
      if (nodesRef.current) nodesRef.current.textContent = `${stats.current.mounted}/${stats.current.total}`;
      if (commitsRef.current) commitsRef.current.textContent = String(stats.current.commits);
    };
    refresh.current = paintStats;
    paintStats();
    const off = controller.onFrame((_camera, frameMs) => {
      if (frameMs <= 0) return;
      average += (frameMs - average) * 0.1;
      if (fpsRef.current) fpsRef.current.textContent = String(Math.round(1000 / average));
      if (msRef.current) msRef.current.textContent = average.toFixed(1);
    });
    return () => {
      off();
      refresh.current = null;
    };
  }, [controller, stats, refresh]);

  return (
    <dl className={styles.root} data-canvas-ui="">
      <dt>FPS</dt>
      <dd ref={fpsRef}>–</dd>
      <dt>ms/frame</dt>
      <dd ref={msRef}>–</dd>
      <dt>Nodos</dt>
      <dd ref={nodesRef}>–</dd>
      <dt>Commits</dt>
      <dd ref={commitsRef}>–</dd>
    </dl>
  );
}
