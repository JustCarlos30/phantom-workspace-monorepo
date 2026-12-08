/**
 * Cuánto tapan del lienzo la barra superior y el centro de mandos (Phantom y el dock), medido en la ventana.
 * El `Canvas` lo recibe como `occludeTop` y `occludeBottom`: al volar a un nodo lo deja en lo que queda libre.
 * El centro de mandos crece hacia arriba con la conversación abierta; se mide lo que hay, no una constante.
 */
import { useLayoutEffect, useState, type RefObject } from 'react';

/** Aire entre el nodo enfocado y el instrumento que tiene encima o debajo, en px de pantalla. */
export const OCCLUSION_GAP = 8;

export interface MesaOcclusion {
  top: number;
  bottom: number;
}

export function useOcclusion(root: RefObject<HTMLElement | null>, top: RefObject<HTMLElement | null>, bottom: RefObject<HTMLElement | null>): MesaOcclusion {
  const [occlusion, setOcclusion] = useState<MesaOcclusion>({ top: 0, bottom: 0 });
  useLayoutEffect(() => {
    const frame = root.current;
    if (!frame) return;
    const measure = () => {
      const box = frame.getBoundingClientRect();
      const above = top.current?.getBoundingClientRect();
      const below = bottom.current?.getBoundingClientRect();
      const next = {
        top: above && above.height > 0 ? Math.max(0, Math.round(above.bottom - box.top + OCCLUSION_GAP)) : 0,
        bottom: below && below.height > 0 ? Math.max(0, Math.round(box.bottom - below.top + OCCLUSION_GAP)) : 0,
      };
      setOcclusion((current) => (current.top === next.top && current.bottom === next.bottom ? current : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [frame, top.current, bottom.current]) if (element) observer.observe(element);
    return () => observer.disconnect();
  }, [root, top, bottom]);
  return occlusion;
}
