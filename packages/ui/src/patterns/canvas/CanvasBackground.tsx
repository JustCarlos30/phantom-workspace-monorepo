/// <reference types="vite/client" />
import { useEffect, useRef } from 'react';
import styles from './CanvasBackground.module.css';
import type { Camera } from './engine/camera';
import type { CameraController } from './engine/useCamera';
import type { CanvasBackgroundVariant } from './types';

export interface CanvasBackgroundProps {
  controller: CameraController;
  variant?: CanvasBackgroundVariant;
}

/** Separación mínima en pantalla, en múltiplos de la separación base. */
const MIN_SPACING = 0.25;

/**
 * Rejilla infinita en CSS sobre el viewport. Dos capas (nivel fino y nivel ×4) con fundido
 * entre ellas mantienen la densidad visual al alejar. Se actualiza por frame sin React.
 *
 * Estado: alpha.
 */
export function CanvasBackground({ controller, variant = 'dots' }: CanvasBackgroundProps) {
  const fineRef = useRef<HTMLDivElement>(null);
  const coarseRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fine = fineRef.current;
    const coarse = coarseRef.current;
    if (!fine || !coarse) return;
    const update = (camera: Camera) => {
      const level = Math.max(0, Math.ceil(Math.log(MIN_SPACING / camera.z) / Math.log(4)));
      const multiple = camera.z * 4 ** level;
      const fade = Math.min(1, Math.max(0, (multiple - MIN_SPACING) / (3 * MIN_SPACING)));
      for (const [layer, m] of [
        [fine, multiple],
        [coarse, multiple * 4],
      ] as const) {
        layer.style.setProperty('--m', String(m));
        layer.style.setProperty('--x', `${camera.x}px`);
        layer.style.setProperty('--y', `${camera.y}px`);
      }
      fine.style.opacity = String(fade);
    };
    update(controller.get());
    return controller.onFrame(update);
  }, [controller, variant]);

  if (variant === 'none') return null;
  return (
    <div className={styles.root} data-variant={variant} aria-hidden="true">
      <div ref={fineRef} className={styles.layer} />
      <div ref={coarseRef} className={styles.layer} />
    </div>
  );
}
