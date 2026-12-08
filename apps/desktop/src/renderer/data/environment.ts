/**
 * La hoja «Entorno» sobre el puente: lo que el main leyó del host (`EnvDocument`) con la forma que pinta el
 * patrón (`EnvSnapshot`). Sin puente (la demo, un preload anterior) no hay fuente y la mesa no ofrece la hoja.
 */
import { serviceState, type EnvSnapshot } from '@ds/patterns/environment/model';
import type { PhantomBridge } from '../../preload/index';
import type { EnvDocument } from '../../shared/environment';
import type { EnvironmentSource } from './source';

export function toEnvSnapshot(document: EnvDocument): EnvSnapshot {
  return {
    projects: document.projects.map(({ id, name, root, compose, error, services }) => ({
      id, name, root, compose, current: id === document.currentId, ...(error ? { error } : {}),
      services: services.map(service => ({ ...service, state: serviceState(service.status) })),
    })),
    ports: document.ports,
    ...(document.portsNote ? { portsNote: document.portsNote } : {}),
    observedAt: document.observedAt,
  };
}

export const createEnvironmentSource = (bridge: PhantomBridge['env']): EnvironmentSource => ({
  read: async () => toEnvSnapshot(await bridge.list()),
  logs: (project, service) => bridge.logs(project.id, service.name),
  /* La hoja ya preguntó si el proyecto no es el abierto; el main vuelve a comprobar cuál es el abierto. */
  act: (project, service, action) => bridge.action(project.id, service.name, action, !project.current),
});
