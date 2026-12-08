/**
 * Datos de ejemplo de la hoja «Entorno», con la forma de `docker.list {scope:'sites'}` y `services.list`
 * del host ya traducida al modelo. Nombres inventados; nada sale de un equipo real.
 */
import type { EnvProject, EnvSnapshot } from '../model';

const OBSERVED = '2026-12-07T18:00:00.000Z';

export const tienda: EnvProject = {
  id: 'tienda',
  name: 'tienda-web',
  root: '/home/ana/proyectos/tienda-web',
  current: true,
  compose: true,
  services: [
    { name: 'web', state: 'running', status: 'running', urls: ['http://127.0.0.1:8080/'], containers: 1, profiles: [] },
    { name: 'api', state: 'running', status: 'running', urls: [], containers: 2, profiles: [] },
    { name: 'db', state: 'stopped', status: 'exited', urls: [], containers: 1, profiles: [] },
    { name: 'e2e', state: 'missing', status: 'not created', urls: [], containers: 0, profiles: ['pruebas'] },
  ],
};

export const blog: EnvProject = {
  id: 'blog',
  name: 'blog',
  root: '/home/ana/proyectos/blog',
  current: false,
  compose: true,
  services: [
    { name: 'sitio', state: 'running', status: 'running', urls: ['http://127.0.0.1:4000/', 'https://127.0.0.1:4443/'], containers: 1, profiles: [] },
    { name: 'buscador', state: 'other', status: 'restarting', urls: [], containers: 1, profiles: [] },
  ],
};

export const facturas: EnvProject = {
  id: 'facturas',
  name: 'facturas',
  root: '/home/ana/proyectos/facturas',
  current: false,
  compose: true,
  error: 'docker: Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?',
  services: [],
};

export const notas: EnvProject = { id: 'notas', name: 'notas', root: '/home/ana/proyectos/notas', current: false, compose: false, services: [] };
export const guiones: EnvProject = { id: 'guiones', name: 'guiones', root: '/home/ana/proyectos/guiones', current: false, compose: false, services: [] };

export const snapshot: EnvSnapshot = {
  projects: [tienda, blog, facturas, notas, guiones],
  ports: [
    { id: 'managed:s1:5173', title: 'Puerto 5173', url: 'http://127.0.0.1:5173/', port: 5173, source: 'managed', health: 'healthy' },
    { id: 'pinned:1', title: 'Panel de pagos', url: 'https://pagos.example.test/', source: 'pinned', health: 'unreachable' },
  ],
  observedAt: OBSERVED,
};

/** El proyecto abierto no tiene Compose: lo dice y no inventa servicios. */
export const sinCompose: EnvSnapshot = {
  projects: [{ ...notas, current: true }, blog],
  ports: [],
  observedAt: OBSERVED,
};

/** Docker no responde: cada proyecto con Compose trae su motivo. */
export const sinDocker: EnvSnapshot = {
  projects: [{ ...tienda, services: [], error: facturas.error }, facturas, notas],
  ports: [],
  portsNote: 'Docker no respondió: no se pueden listar los puertos de los contenedores.',
  observedAt: OBSERVED,
};

export const REGISTRO = [
  '2026-12-07T17:58:01.120Z  listening on :8080',
  '2026-12-07T17:58:04.002Z  GET / 200 12ms',
  '2026-12-07T17:58:09.410Z  GET /carrito 200 31ms',
  '2026-12-07T17:59:30.777Z  GET /pago 500 4ms  error: pasarela sin respuesta',
].join('\n');
