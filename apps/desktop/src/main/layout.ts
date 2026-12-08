/**
 * Frontera entre el layout de la mesa y el host: cajas de las sesiones (`node.update`), cámara, espacios y
 * nombre del proyecto (`workspace.update`) y la lista de proyectos (`state.get`). Lo que envía el renderer se
 * valida con esquemas estrictos; lo que llega del host se lee con tolerancia (un campo raro falta, no rompe la foto).
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import { isBox, LAYOUT_LIMITS, SESSION_MAX, SESSION_MIN, sortProjects, ZOOM_RANGE, type Box, type HostCamera, type ProjectLayout, type RecentProject, type SessionPlace, type SpaceDocument } from '../shared/layout';

const run = promisify(execFile);

/* ---------- Lo que envía el renderer ---------- */

const coordinate = z.number().finite().min(-LAYOUT_LIMITS.coordinate).max(LAYOUT_LIMITS.coordinate);
const side = (min: number) => z.number().finite().min(min).max(SESSION_MAX);
const spaceId = z.string().regex(/^[\w:-]{1,200}$/);
const name = z.string().trim().min(1).max(LAYOUT_LIMITS.name);
const camera = z.object({ x: coordinate, y: coordinate, zoom: z.number().finite().min(ZOOM_RANGE.min).max(ZOOM_RANGE.max) }).strict();

/** Mover o redimensionar una sesión: cualquier parte de su caja. */
export const sessionBoxSchema = z
  .object({ x: coordinate, y: coordinate, width: side(SESSION_MIN.width), height: side(SESSION_MIN.height) })
  .partial()
  .strict()
  .refine((box) => Object.keys(box).length > 0, 'Falta qué cambiar de la caja');

/** Dónde nace una sesión nueva. */
export const sessionPlaceSchema = z.object({ x: coordinate, y: coordinate, width: side(SESSION_MIN.width), height: side(SESSION_MIN.height), spaceId: spaceId.optional() }).strict();

export const layoutChangeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('camera'), spaceId: z.union([z.literal(''), spaceId]), camera }).strict(),
  /* Sin nombre, el espacio toma el siguiente libre («Espacio 2»). */
  z.object({ type: z.literal('space-create'), name: z.string().max(LAYOUT_LIMITS.name), camera }).strict(),
  z.object({ type: z.literal('space-rename'), id: spaceId, name }).strict(),
  z.object({ type: z.literal('space-remove'), id: spaceId }).strict(),
  z.object({ type: z.literal('space-order'), id: spaceId, to: z.number().int().min(0).max(LAYOUT_LIMITS.spaces) }).strict(),
  z.object({ type: z.literal('nodes-space'), ids: z.array(spaceId).min(1).max(500), spaceId: z.union([z.literal(''), spaceId]) }).strict(),
  z.object({ type: z.literal('project-rename'), name }).strict(),
]);

/* ---------- Host → documento ---------- */

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

function cameraOf(value: unknown): HostCamera | undefined {
  const { x, y, zoom } = record(value);
  const cx = number(x), cy = number(y), cz = number(zoom);
  return cx !== undefined && cy !== undefined && cz !== undefined && cz > 0 ? { x: cx, y: cy, zoom: cz } : undefined;
}

/** Lo que se lee de un proyecto del host para el layout. Solo los campos que se usan. */
export interface HostWorkspaceView {
  camera?: unknown;
  spaces?: unknown;
  nodes: readonly { id: string; type?: string; x?: number; y?: number; width?: number; height?: number; data: Record<string, unknown> }[];
}

/** Cámara, espacios y cajas de las sesiones (los nodos con conversación y las terminales) de un proyecto del host. */
export function readLayout(workspace: HostWorkspaceView): ProjectLayout {
  const spaces: SpaceDocument[] = [];
  for (const raw of Array.isArray(workspace.spaces) ? workspace.spaces : []) {
    const id = text(record(raw)['id']), label = text(record(raw)['name']), view = cameraOf(record(raw)['camera']);
    if (id && label && view && !spaces.some((space) => space.id === id)) spaces.push({ id, name: label, camera: view });
  }
  const sessions: Record<string, SessionPlace> = {};
  for (const node of workspace.nodes) {
    if (node.type !== 'terminal' && !record(node.data['chat'])['provider']) continue;
    const box: Partial<Box> = { x: node.x, y: node.y, width: node.width, height: node.height };
    const space = text(node.data['spaceId']);
    if (isBox(box)) sessions[node.id] = { ...box, ...(space ? { spaceId: space } : {}) };
  }
  return { camera: cameraOf(workspace.camera) ?? { x: 0, y: 0, zoom: 1 }, spaces, sessions };
}

/** Los proyectos del host (`state.get` sin filtro), sin la rama: esa la da Git. */
export function readProjects(state: unknown): Omit<RecentProject, 'branch'>[] {
  const out: Omit<RecentProject, 'branch'>[] = [];
  const list = record(state)['workspaces'];
  for (const raw of Array.isArray(list) ? list : []) {
    const item = record(raw), usage = record(item['usage']);
    const id = text(item['id']), label = text(item['name']), path = text(item['canonicalPath']) ?? text(item['path']);
    if (!id || !label || !path || out.some((project) => project.id === id)) continue;
    const uses = number(usage['count']), last = text(usage['lastAccessAt']);
    out.push({ id, name: label.slice(0, LAYOUT_LIMITS.name), path, uses: uses !== undefined && uses > 0 ? uses : 0, ...(last && !Number.isNaN(Date.parse(last)) ? { lastAccessAt: last } : {}) });
  }
  return out;
}

/* ---------- Documento → host ---------- */

/** Patch de `node.update` con lo que cambia de la caja de un nodo, en píxeles enteros. Vacío si nada cambia. */
export function boxPatch(node: { x?: number; y?: number; width?: number; height?: number }, box: Partial<Box>): Partial<Box> {
  const out: Partial<Box> = {};
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    const value = box[key];
    if (value !== undefined && Math.round(value) !== node[key]) out[key] = Math.round(value);
  }
  return out;
}

/* ---------- Git ---------- */

/** Por qué una carpeta sin repositorio no se abre, dicho para quien la eligió. */
export const notGitMessage = (path: string) =>
  `«${path}» no es un repositorio Git. Phantom solo abre proyectos Git: las sesiones trabajan en ramas y worktrees del repositorio. Ejecuta «git init» en esa carpeta y haz un primer commit, o elige otra.`;

const GIT_ENV = { ...process.env, LC_ALL: 'C' };

/** Raíz del repositorio que contiene `path`. Falla con un mensaje claro si no hay repositorio o no hay Git. */
export async function gitRoot(path: string): Promise<string> {
  try {
    const { stdout } = await run('git', ['rev-parse', '--show-toplevel'], { cwd: path, timeout: 5000, env: GIT_ENV });
    if (stdout.trim()) return stdout.trim();
  } catch (error) {
    const failure = error as { code?: unknown; stderr?: unknown };
    if (failure.code === 'ENOENT') throw new Error(`No se pudo abrir «${path}»: la carpeta no existe o Git no está instalado.`);
    /* 128 es el «fatal» de Git; fuera de un repositorio es lo único que puede fallar en esta orden. */
    if (failure.code === 128) throw new Error(notGitMessage(path));
    throw new Error(`No se pudo abrir «${path}»: ${(typeof failure.stderr === 'string' && failure.stderr.trim().split('\n')[0]) || (error instanceof Error ? error.message : String(error))}`);
  }
  throw new Error(notGitMessage(path));
}

/**
 * Rama actual de una carpeta: su nombre, también en un repositorio sin commits; el commit corto si está
 * suelto. Vacía si ya no es un repositorio legible (no impide listar el proyecto).
 */
export async function branchOf(path: string): Promise<string> {
  const git = async (...args: string[]) => (await run('git', args, { cwd: path, timeout: 3000, env: GIT_ENV })).stdout.trim();
  try {
    return await git('symbolic-ref', '--short', '-q', 'HEAD');
  } catch {
    try {
      return await git('rev-parse', '--short', 'HEAD');
    } catch {
      return '';
    }
  }
}

/** Cuántos recientes se enseñan: cada uno cuesta una consulta a Git. */
export const RECENT_LIMIT = 12;

/** Los recientes con su rama, ordenados; el abierto siempre entra. */
export async function recentProjects(state: unknown, activeId: string | undefined): Promise<RecentProject[]> {
  const listed = sortProjects(readProjects(state), activeId).slice(0, RECENT_LIMIT);
  return Promise.all(listed.map(async (project) => ({ ...project, branch: await branchOf(project.path) })));
}
