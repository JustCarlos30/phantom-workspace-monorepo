/**
 * El layout de la mesa visto desde el renderer: mover sesiones, guardar cámara, espacios y nombre del proyecto,
 * y cambiar de proyecto. Solo existe con el host (Electron); la demo no tiene layout guardado y la mesa cae en
 * su rejilla de siempre.
 */
import type { Box, LayoutChange, SpaceDocument } from '../../shared/layout';

export interface LayoutSource {
  /** Guarda parte de la caja de una sesión (`node.update` del host). */
  moveSession(id: string, box: Partial<Box>): Promise<void>;
  /** Guarda cámara, espacios o nombre de `projectId`, que debe ser el proyecto abierto. Devuelve el espacio creado o renombrado. */
  change(projectId: string, change: LayoutChange): Promise<SpaceDocument | undefined>;
  /** Cambia la mesa a otro proyecto que el host conoce. */
  openProject(id: string): Promise<void>;
}

/** Lo que usa este módulo del puente del preload. */
export interface LayoutBridge {
  layout?: { moveSession(id: string, box: Partial<Box>): Promise<void>; change(projectId: string, change: LayoutChange): Promise<SpaceDocument | undefined> };
  openProject?(id: string): Promise<void>;
}

/** Electron antepone «Error invoking remote method '…': Error:» a lo que falla en el main: se enseña solo el motivo. */
export function plainError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, ''));
}

const plain = <T>(work: Promise<T>): Promise<T> => work.catch((error: unknown) => Promise.reject(plainError(error)));

/** La fuente real, o `undefined` si el puente es anterior a este layout (no se simula nada). */
export function createLayoutSource(bridge: LayoutBridge): LayoutSource | undefined {
  const { layout, openProject } = bridge;
  if (!layout || !openProject) return undefined;
  return {
    moveSession: (id, box) => plain(layout.moveSession(id, box)),
    change: (projectId, change) => plain(layout.change(projectId, change)),
    openProject: (id) => plain(openProject(id)),
  };
}
