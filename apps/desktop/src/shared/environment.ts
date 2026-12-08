/**
 * Lo que el main le pasa al renderer sobre el entorno (hoja «Entorno»): los servicios Docker Compose de
 * cada proyecto del host y los puertos del proyecto abierto, ya validados. Solo tipos.
 */
export interface EnvServiceDocument {
  name: string;
  /** El estado tal como lo da Docker: «running», «exited», «not created», «restarting, running»… */
  status: string;
  urls: string[];
  containers: number;
  profiles: string[];
}
export interface EnvProjectDocument {
  id: string;
  name: string;
  root: string;
  compose: boolean;
  /** El host no pudo consultar este proyecto: su motivo. */
  error?: string;
  services: EnvServiceDocument[];
}
export interface EnvPortDocument {
  id: string;
  title: string;
  url: string;
  port?: number;
  source: 'managed' | 'pinned' | 'compose';
  health: 'healthy' | 'unhealthy' | 'unreachable' | 'unknown';
}
export interface EnvDocument {
  /** Proyecto abierto en la mesa: sobre él se actúa sin confirmar. */
  currentId: string | null;
  projects: EnvProjectDocument[];
  ports: EnvPortDocument[];
  portsNote?: string;
  observedAt: string;
}
export type EnvActionName = 'start' | 'stop' | 'restart';
