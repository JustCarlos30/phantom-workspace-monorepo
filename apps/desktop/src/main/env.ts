/**
 * Entorno: los servicios Docker Compose de los proyectos del host y los puertos del proyecto abierto.
 * Lee con `docker.list {scope:'sites'}` y `services.list`; el registro, con `docker.logs`; iniciar, detener
 * y reiniciar, con `docker.action`. Aquí no se ejecuta Docker: todo lo hace el host.
 *
 * Reglas: lo que llega del renderer se valida antes de pedir nada; actuar sobre un proyecto que no es el
 * abierto exige `confirmed` (la hoja ya preguntó); una acción no se repite sola si su resultado es ambiguo.
 * Los textos del host son datos: se recortan y se enseñan, nunca se interpretan.
 */
import { z } from 'zod';
import { isWebUrl } from '../shared/canvas-browser';
import type { EnvActionName, EnvDocument, EnvPortDocument, EnvProjectDocument } from '../shared/environment';
import type { ProjectDocument } from '../shared/workspace';

/** El enlace con el host: `HostRpc` en la app, un doble en las pruebas. */
export interface HostLink {
  request(method: string, payload?: Record<string, unknown>, timeoutMs?: number): Promise<unknown>;
}

/* Leer todos los proyectos lanza varios comandos de Docker por proyecto; `compose up` puede tardar: el host
   corta a los 120 s y la app espera un poco más para recibir su respuesta, no la suya propia. */
const READ_TIMEOUT = 60_000;
const ACTION_TIMEOUT = 130_000;
const MAX_LOG = 512 * 1024;

const text = z.string().min(1);
const serviceSchema = z.object({
  name: text, status: z.string().catch('unknown'),
  urls: z.array(z.string()).catch([]), containers: z.array(z.string()).catch([]), profiles: z.array(z.string()).catch([]),
}).passthrough();
const projectSchema = z.object({
  workspaceId: text, name: text, root: z.string().optional(), compose: z.boolean().optional(), error: z.string().optional(),
  services: z.array(serviceSchema).catch([]),
}).passthrough();
const listSchema = z.object({ projects: z.array(projectSchema) }).passthrough();
const portSchema = z.object({
  id: text, title: z.string(), url: z.string(), port: z.number().int().positive().optional(),
  source: z.enum(['managed', 'pinned', 'compose']), health: z.enum(['healthy', 'unhealthy', 'unreachable', 'unknown']).optional(),
}).passthrough();
const portsSchema = z.object({
  items: z.array(z.unknown()), dockerAvailable: z.boolean().optional(), dockerReason: z.string().optional(), processReason: z.string().optional(),
}).passthrough();
const logsSchema = z.object({ text: z.string() }).passthrough();

const projectId = z.string().regex(/^[\w:-]{1,200}$/, 'Proyecto inválido');
/* Nombre de servicio de Compose: letras, cifras, punto, guion y guion bajo. Nunca empieza por guion (no es una opción). */
const serviceName = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/, 'Servicio inválido');
const actionName = z.enum(['start', 'stop', 'restart']);

const CONTROL = new RegExp('[\\u0000-\\u0008\\u000b-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]', 'g');
const ANSI = new RegExp('\\u001b\\[[0-9;?]*[ -/]*[@-~]', 'g');
/** Una línea del host lista para enseñar. */
const line = (value: unknown, max = 400) => {
  const out = String(value ?? '').replace(ANSI, '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
  return out.length > max ? `${out.slice(0, max - 1)}…` : out;
};

export class EnvBridge {
  /** Proyectos de la última lectura: una acción solo vale sobre un proyecto y un servicio que el host listó. */
  private known = new Map<string, Set<string>>();
  constructor(private readonly rpc: HostLink, private readonly project: () => ProjectDocument | null) {}

  async list(): Promise<EnvDocument> {
    const current = this.project();
    const [sites, ports] = await Promise.all([
      this.rpc.request('docker.list', { scope: 'sites' }, READ_TIMEOUT),
      current
        ? this.rpc.request('services.list', { workspaceId: current.id, probe: true }, READ_TIMEOUT).then(value => ({ value }), (error: unknown) => ({ error }))
        : Promise.resolve(undefined),
    ]);
    const projects: EnvProjectDocument[] = listSchema.parse(sites).projects.map(item => ({
      id: item.workspaceId, name: line(item.name, 120), root: line(item.root ?? '', 1024),
      /* Un proyecto con error no dice si tiene Compose: lo tenía, porque el host solo falla al consultarlo. */
      compose: item.compose ?? Boolean(item.error),
      ...(item.error ? { error: line(item.error) } : {}),
      services: item.services.map(service => ({
        name: service.name, status: line(service.status, 80) || 'unknown',
        urls: service.urls.filter(isWebUrl), containers: service.containers.length, profiles: service.profiles.map(profile => line(profile, 60)),
      })),
    }));
    this.known = new Map(projects.map(item => [item.id, new Set(item.services.map(service => service.name))]));
    const document: EnvDocument = { currentId: current && this.known.has(current.id) ? current.id : null, projects, ports: [], observedAt: new Date().toISOString() };
    if (ports && 'error' in ports) document.portsNote = `No se pudieron leer los puertos: ${line(ports.error instanceof Error ? ports.error.message : ports.error)}`;
    else if (ports) {
      const parsed = portsSchema.parse(ports.value);
      document.ports = parsed.items.flatMap((raw): EnvPortDocument[] => {
        const item = portSchema.safeParse(raw);
        if (!item.success || !isWebUrl(item.data.url)) return [];
        const { id, url, port, source, health } = item.data;
        return [{ id, title: line(item.data.title, 120) || url, url, ...(port ? { port } : {}), source, health: health ?? 'unknown' }];
      });
      const notes = [parsed.dockerAvailable === false ? parsed.dockerReason || 'Docker no respondió.' : '', parsed.processReason ?? ''].map(note => line(note)).filter(Boolean);
      if (notes.length) document.portsNote = notes.join(' ');
    }
    return document;
  }

  private target(project: unknown, service: unknown) {
    const workspaceId = projectId.parse(project), name = serviceName.parse(service);
    const services = this.known.get(workspaceId);
    if (!services) throw new Error('El host no listó ese proyecto; actualiza el entorno');
    if (!services.has(name)) throw new Error('El proyecto no tiene ese servicio; actualiza el entorno');
    return { scope: 'sites', workspaceId, service: name };
  }

  async logs(project: unknown, service: unknown): Promise<string> {
    const { text: output } = logsSchema.parse(await this.rpc.request('docker.logs', this.target(project, service), READ_TIMEOUT));
    const clean = output.replace(ANSI, '').replace(CONTROL, '');
    return clean.length > MAX_LOG ? clean.slice(-MAX_LOG) : clean;
  }

  /** Pide la acción una vez. `confirmed`: quien llama ya preguntó; sin él, solo vale sobre el proyecto abierto. */
  async action(project: unknown, service: unknown, action: unknown, confirmed: unknown): Promise<void> {
    const target = this.target(project, service), verb: EnvActionName = actionName.parse(action);
    if (target.workspaceId !== this.project()?.id && confirmed !== true) throw new Error('El servicio es de otro proyecto: confirma antes de actuar sobre él');
    await this.rpc.request('docker.action', { ...target, action: verb }, ACTION_TIMEOUT);
  }
}
