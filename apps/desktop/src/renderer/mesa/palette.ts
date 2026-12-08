/**
 * Los sitios a los que el campo de Phantom puede llevar: lo que la mesa ya tiene a la vista (sesiones, objetos del
 * lienzo, tareas del harness y los demás proyectos). Puro: no pide nada a nadie, así que sugerir no gasta un turno.
 */
import type { PaletteItem } from '@ds/patterns/mesa/palette';

type Icon = NonNullable<PaletteItem['icon']>;

/** Lo que la mesa sabe de cada cosa, ya con su palabra (estado, tipo de objeto) y su icono. */
export interface PaletteFacts {
  sessions: readonly { id: string; title: string; word?: string; icon?: Icon }[];
  objects: readonly { id: string; title: string; type: string; icon?: Icon }[];
  tasks: readonly { id: string; goal: string; state: string }[];
  projects: readonly { id: string; name: string; branch: string }[];
  /** El proyecto abierto no se sugiere: ya estás en él. */
  activeProjectId: string;
}

/** El id de una sugerencia lleva su clase: dos cosas de clases distintas pueden compartir id en sus fuentes. */
export const placeId = (kind: PaletteItem['kind'], id: string) => `${kind}:${id}`;
export function placeOf(item: Pick<PaletteItem, 'id' | 'kind'>): string { return item.id.slice(item.kind.length + 1); }

export function paletteItems({ sessions, objects, tasks, projects, activeProjectId }: PaletteFacts): PaletteItem[] {
  return [
    ...sessions.map((session): PaletteItem => ({ id: placeId('session', session.id), kind: 'session', label: session.title, ...(session.word ? { detail: session.word } : {}), ...(session.icon ? { icon: session.icon } : {}) })),
    ...objects.map((object): PaletteItem => ({ id: placeId('object', object.id), kind: 'object', label: object.title, detail: object.type, ...(object.icon ? { icon: object.icon } : {}) })),
    ...tasks.map((task): PaletteItem => ({ id: placeId('task', task.id), kind: 'task', label: task.goal, detail: task.state, icon: 'check' })),
    ...projects.filter(project => project.id !== activeProjectId).map((project): PaletteItem => ({ id: placeId('project', project.id), kind: 'project', label: project.name, ...(project.branch ? { detail: project.branch } : {}), icon: 'folder' })),
  ];
}
