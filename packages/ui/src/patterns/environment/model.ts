/**
 * Entorno: los servicios Docker Compose de cada proyecto que el host conoce, y los puertos del proyecto
 * abierto. Estado: alpha. Módulo puro: sin React ni DOM.
 *
 * De dónde sale cada dato (host actual, `integrations/sites.mjs` y `services.mjs`):
 * - proyectos y servicios: `docker.list {scope:'sites'}`; el estado es el de sus contenedores;
 * - URL de un servicio: solo los puertos publicados que Compose declara como http(s) o que son el 80 o el 443;
 * - puertos del proyecto abierto: `services.list {probe:true}` (procesos de sus sesiones, sitios fijados y
 *   contenedores), con la salud de un HEAD.
 * Lo que el host no da no se pinta: uso de CPU o memoria, salud del contenedor por servicio, quién lo levantó.
 */
import type { StatusKey } from '../../components/Status/status';

/** `running`, `stopped` (existe y no corre), `missing` (sin crear) u `other` (reiniciando, mezcla…: se dice tal cual). */
export type EnvServiceState = 'running' | 'stopped' | 'missing' | 'other';

export interface EnvService {
  /** Nombre del servicio en el archivo Compose. */
  name: string;
  state: EnvServiceState;
  /** El estado tal como lo da Docker («running», «exited», «restarting, running»…). */
  status: string;
  /** Direcciones http(s) publicadas. */
  urls: string[];
  /** Cuántos contenedores tiene. */
  containers: number;
  /** Perfiles de Compose a los que pertenece; vacío si arranca siempre. */
  profiles: string[];
}

export interface EnvProject {
  id: string;
  name: string;
  /** Carpeta del proyecto. */
  root: string;
  /** Es el proyecto abierto en la mesa. */
  current: boolean;
  /** Tiene archivo Compose en la raíz. */
  compose: boolean;
  /** No se pudo consultar (Docker apagado, contenedores ajenos…): el motivo, tal como lo da el host. */
  error?: string;
  services: EnvService[];
}

export type EnvPortSource = 'managed' | 'pinned' | 'compose';
export type EnvPortHealth = 'healthy' | 'unhealthy' | 'unreachable' | 'unknown';

/** Un puerto o sitio del proyecto abierto. */
export interface EnvPort {
  id: string;
  title: string;
  url: string;
  port?: number;
  /** `managed`: lo abrió un proceso de una sesión. `pinned`: sitio fijado. `compose`: un contenedor. */
  source: EnvPortSource;
  health: EnvPortHealth;
}

export interface EnvSnapshot {
  projects: EnvProject[];
  /** Puertos y sitios del proyecto abierto. */
  ports: EnvPort[];
  /** Por qué faltan puertos (Docker o la atribución de procesos no respondieron). */
  portsNote?: string;
  /** ISO 8601 de la lectura. */
  observedAt: string;
}

export type EnvAction = 'start' | 'stop' | 'restart';

/** Cómo va la lectura: la hoja no enseña una lista vieja como si fuera la de ahora. */
export type EnvLoad =
  | { state: 'loading' }
  | { state: 'ready'; snapshot: EnvSnapshot; refreshing?: boolean }
  | { state: 'error'; message: string };

/** Registro de un servicio, pedido al abrirlo. */
export type EnvLogs = { state: 'loading' } | { state: 'ready'; text: string } | { state: 'error'; message: string };

export const ALL_PROJECTS = 'all';

/** Clave de un servicio entre proyectos. */
export const serviceKey = (projectId: string, service: string) => `${projectId}:${service}`;

export const ENV_ACTION_LABEL: Record<EnvAction, string> = { start: 'Iniciar', stop: 'Detener', restart: 'Reiniciar' };

/** Estado de Docker → estado de la hoja. Varios contenedores con estados distintos no se resumen: `other`. */
export function serviceState(status: string): EnvServiceState {
  if (status === 'running') return 'running';
  if (status === 'not created') return 'missing';
  if (status === 'exited' || status === 'created' || status === 'dead') return 'stopped';
  return 'other';
}

/** Punto y palabra de un servicio. En marcha es verde (trabaja); parado o sin crear, neutro; lo demás pide mirar. */
export function serviceStatus(service: EnvService): { tone: StatusKey; word: string } {
  if (service.state === 'running') return { tone: 'working', word: 'En marcha' };
  if (service.state === 'stopped') return { tone: 'paused', word: 'Detenido' };
  if (service.state === 'missing') return { tone: 'paused', word: 'Sin crear' };
  return { tone: 'attention', word: service.status };
}

/** Lo que se puede pedir según el estado: nunca «Iniciar» lo que ya corre ni «Detener» lo que no. */
export function serviceActions(service: EnvService): EnvAction[] {
  if (service.state === 'running') return ['stop', 'restart'];
  if (service.state === 'other') return ['start', 'stop', 'restart'];
  return ['start'];
}

/** Un servicio sin contenedor no tiene registro que leer. */
export const hasLogs = (service: EnvService) => service.state !== 'missing';

export const PORT_HEALTH: Record<EnvPortHealth, { tone: StatusKey; word: string }> = {
  healthy: { tone: 'working', word: 'Responde' },
  unhealthy: { tone: 'attention', word: 'Responde con error' },
  unreachable: { tone: 'error', word: 'No responde' },
  unknown: { tone: 'paused', word: 'Sin comprobar' },
};

export const PORT_SOURCE_LABEL: Record<EnvPortSource, string> = {
  managed: 'De una sesión',
  pinned: 'Sitio fijado',
  compose: 'Contenedor',
};

export function projectCounts(project: EnvProject) {
  return { running: project.services.filter((service) => service.state === 'running').length, services: project.services.length };
}

export function totals(projects: readonly EnvProject[]) {
  return projects.reduce(
    (sum, project) => {
      const counts = projectCounts(project);
      return { running: sum.running + counts.running, services: sum.services + counts.services };
    },
    { running: 0, services: 0 },
  );
}

/** El orden de lectura: el proyecto abierto, los que tienen algo en marcha, el resto por nombre. */
export function orderedProjects(projects: readonly EnvProject[]): EnvProject[] {
  const rank = (project: EnvProject) => (project.current ? 0 : projectCounts(project).running > 0 ? 1 : project.error ? 2 : project.compose ? 3 : 4);
  return [...projects].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'es'));
}

/** Los proyectos que se ven con la selección de la barra: uno, o todos los que tienen Compose o un error que contar. */
export function shownProjects(projects: readonly EnvProject[], selected: string): EnvProject[] {
  const ordered = orderedProjects(projects);
  if (selected !== ALL_PROJECTS) return ordered.filter((project) => project.id === selected);
  return ordered.filter((project) => project.compose || project.error || project.current);
}

/** Proyectos sin archivo Compose: se nombran al pie de «Todos», sin ocupar una sección cada uno. */
export const withoutCompose = (projects: readonly EnvProject[]) => orderedProjects(projects).filter((project) => !project.compose && !project.error && !project.current);

/** Actuar sobre un servicio de otro proyecto pide tu sí: puede cortar el trabajo de sus sesiones. */
export const needsConfirm = (project: EnvProject) => !project.current;
