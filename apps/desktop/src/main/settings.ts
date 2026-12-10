/**
 * Ajustes en el main: junta lo que sabe el host (proveedores, motor por área, relevo, shell, integración del
 * proyecto, carpeta de datos) con las preferencias del perfil, y reparte cada guardado a su dueño. No importa
 * Electron: el host llega como una función `request` y se prueba con un socket de mentira.
 *
 * El host es la app anterior (ADR 0009): aquí solo se usan sus RPC `state.get`, `system.info`,
 * `settings.update`, `providers.list|models|configure`, `merge.status|configure`, `storage.export|import` y
 * `host.shutdown`. Lo que devuelve se valida antes de pasar al renderer.
 */
import { z } from 'zod';
import type { HarnessStatus } from '../shared/harness';
import {
  HOST_RELAY_TARGETS, POLICY_AREAS, PROVIDER_IDS, RELAY_TARGETS,
  type DetectedProvider, type HostPart, type HostPolicy, type HostSettings, type ProjectIntegration, type ProvidersSnapshot,
  type RelayTarget, type SettingsChange, type SettingsProviderId, type SettingsSaveResult, type SettingsSnapshot,
} from '../shared/settings';
import type { VoiceStatus } from '../shared/voice';
import { preferencesPatchSchema, type Preferences } from './preferences';

/** Tope de una exportación o importación: el mismo del host. */
export const TRANSFER_MAX_BYTES = 16 * 1024 * 1024;
/** Modelos que se ofrecen por proveedor: un catálogo mayor se recorta (OpenCode lista cientos). */
const CATALOG_MAX = 300;
/** El modelo de tareas y juez cuando el host no tiene otro guardado (su `DEFAULT_HARNESS_MODEL`). */
const HARNESS_DEFAULT_MODEL = 'claude-code/sonnet';

const provider = z.enum(PROVIDER_IDS);
const area = z.enum(POLICY_AREAS);
const plainText = (max: number) => z.string().max(max).regex(/^[^\p{Cc}]*$/u, 'Sin caracteres de control');
const model = z.string().min(1).max(200).regex(/^[A-Za-z0-9][\w./:@[\]-]*$/);

/** Lo que el renderer puede pedir guardar. Estricto: nada fuera de esta lista llega al host. */
export const settingsChangeSchema = z.object({
  preferences: preferencesPatchSchema.optional(),
  policy: z.object({
    providers: z.partialRecord(provider, z.object({ enabled: z.boolean() }).strict()).optional(),
    defaults: z.partialRecord(area, z.object({ client: provider, model: model.nullable() }).strict()).optional(),
  }).strict().optional(),
  relay: z.object({ auto: z.boolean() }).strict().optional(),
  shell: plainText(400).optional(),
  integration: z.object({ enabled: z.boolean().optional(), checks: plainText(2000).optional() }).strict().optional(),
}).strict();

const settingsSchema = z.object({
  shell: z.string().optional(),
  providers: z.partialRecord(provider, z.object({ enabled: z.boolean().optional() }).passthrough()).optional(),
  executionDefaults: z.partialRecord(area, z.object({ client: provider.optional(), model: z.string().nullable().optional() }).passthrough()).optional(),
  quotaRelay: z.object({ auto: z.boolean().optional(), order: z.array(z.enum(RELAY_TARGETS)).min(1).optional() }).passthrough().nullable().optional(),
}).passthrough();
const stateSchema = z.object({ settings: settingsSchema }).passthrough();
const infoSchema = z.object({ platform: z.string(), node: z.string(), pid: z.number(), dataDir: z.string().min(1) }).passthrough();
const mergeSchema = z.object({ enabled: z.boolean().optional(), checks: z.object({ command: z.string().nullable().optional(), configured: z.boolean().optional() }).passthrough().optional() }).passthrough();
const detectionSchema = z.object({
  observedAt: z.string(),
  providers: z.array(z.object({
    id: provider, label: z.string(), status: z.enum(['available', 'unavailable', 'error']), reason: z.string().nullable().optional(),
    binary: z.object({ path: z.string().nullable().optional(), version: z.string().nullable().optional() }).passthrough().optional(),
    session: z.object({ available: z.boolean().optional(), plan: z.string().nullable().optional(), reason: z.string().nullable().optional() }).passthrough().optional(),
    enabled: z.boolean().optional(),
  }).passthrough()),
}).passthrough();
const catalogSchema = z.object({ available: z.boolean().optional(), reason: z.string().nullable().optional(), items: z.array(z.object({ id: z.string().min(1).max(200) }).passthrough()).optional() }).passthrough();

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** La política efectiva con lo guardado en el host; lo que falta toma el predeterminado del host (solo Claude Code). */
export function policyOf(settings: z.infer<typeof settingsSchema>): HostPolicy {
  const providers = Object.fromEntries(PROVIDER_IDS.map(id => [id, { enabled: settings.providers?.[id]?.enabled ?? id === 'claude' }])) as HostPolicy['providers'];
  const defaults = Object.fromEntries(POLICY_AREAS.map(name => {
    const stored = settings.executionDefaults?.[name];
    const harness = name === 'task' || name === 'judge';
    return [name, { client: stored?.client ?? 'claude', model: stored?.model === undefined ? (harness ? HARNESS_DEFAULT_MODEL : null) : stored.model }];
  })) as HostPolicy['defaults'];
  return { providers, defaults };
}

/**
 * Proveedor para una sesión nueva sin proveedor pedido, a partir de `state.get`: el motor de chats si está
 * habilitado; si no, el primero habilitado (Claude, OpenCode, Codex). Sin nada habilitado, Claude.
 */
export function chatProviderOf(state: unknown): SettingsProviderId {
  const policy = policyOf(stateSchema.parse(state).settings);
  const chat = policy.defaults.chat.client;
  if (policy.providers[chat].enabled) return chat;
  return (['claude', 'opencode', 'codex'] as const).find(id => policy.providers[id].enabled) ?? 'claude';
}

/** El relevo como lo enseña la app: el orden guardado en el host y, detrás, los destinos que falten (Claude incluido). */
export function relayOf(settings: z.infer<typeof settingsSchema>): { auto: boolean; order: RelayTarget[] } {
  const order = settings.quotaRelay?.order ?? [...HOST_RELAY_TARGETS];
  const missing: RelayTarget[] = [...HOST_RELAY_TARGETS, ...RELAY_TARGETS].filter(target => !order.includes(target));
  return { auto: settings.quotaRelay?.auto === true, order: [...new Set([...order, ...missing])] };
}

/** El orden que se reenvía al host al guardar: el suyo, solo con los destinos que admite (`HOST_RELAY_TARGETS`). */
export function hostRelayOrder(settings: z.infer<typeof settingsSchema>): string[] {
  const order = (settings.quotaRelay?.order ?? [...HOST_RELAY_TARGETS]).filter(target => (HOST_RELAY_TARGETS as readonly string[]).includes(target));
  return order.length ? order : [...HOST_RELAY_TARGETS];
}

export interface SettingsDeps {
  /** Una petición al host actual. Rechaza si no hay conexión. */
  request(method: string, payload?: Record<string, unknown>): Promise<unknown>;
  preferences: Preferences;
  /** El proyecto abierto en la mesa, o nulo. */
  project(): { id: string; name: string } | null;
  voice(): Promise<VoiceStatus>;
  harness(): HarnessStatus;
  versions: { app: string; electron: string; chrome: string; node: string };
  /** Idioma de dictado de la variable de entorno, si la hay. */
  envVoiceLanguage?: string;
}

export class SettingsController {
  constructor(private readonly deps: SettingsDeps) {}

  private async part<T>(work: () => Promise<T>): Promise<HostPart<T>> {
    try { return { ok: true, value: await work() }; }
    catch (error) { return { ok: false, reason: message(error) }; }
  }

  private async hostSettings(project: { id: string } | null) {
    const state = stateSchema.parse(await this.deps.request('state.get', project ? { workspaceId: project.id } : {}));
    return state.settings;
  }

  /** La foto de ajustes. Lo del host que no se pueda leer llega con su motivo; el resto no espera por ello. */
  async read(): Promise<SettingsSnapshot> {
    const { preferences } = this.deps, project = this.deps.project(), status = this.deps.harness();
    const [host, integration, voice] = await Promise.all([
      this.part<HostSettings>(async () => {
        const [settings, info] = await Promise.all([this.hostSettings(project), this.deps.request('system.info').then(value => infoSchema.parse(value))]);
        return { shell: settings.shell ?? '', policy: policyOf(settings), relay: relayOf(settings), dataDir: info.dataDir, info: { platform: info.platform, node: info.node, pid: info.pid } };
      }),
      project ? this.part<ProjectIntegration>(async () => {
        const merge = mergeSchema.parse(await this.deps.request('merge.status', { workspaceId: project.id }));
        const command = merge.checks?.command ?? '';
        return { enabled: merge.enabled === true, checks: merge.checks?.configured ? command : '', detected: merge.checks?.configured ? '' : command };
      }) : null,
      this.deps.voice().catch((error): VoiceStatus => ({ ready: false, message: message(error) })),
    ]);
    const stored = preferences.voice().language, env = this.deps.envVoiceLanguage;
    return {
      preferences: preferences.get(), preferencesProblem: preferences.problem, preferencesFile: preferences.file,
      voiceLanguage: stored ?? (env && /^[a-z]{2}$/.test(env) ? env : 'es'),
      host, project: project ? { id: project.id, name: project.name } : null, integration, voice,
      versions: { ...this.deps.versions, harness: status.state === 'connected' ? status.version : null },
      harness: status.state === 'connected' ? { connected: true, label: 'Conectada' } : status.state === 'connecting' ? { connected: false, label: 'Conectando…' } : { connected: false, label: status.message },
    };
  }

  /** Detección de proveedores y catálogos de los habilitados. Lanza las CLI en el host: puede tardar. */
  async providers(force: boolean): Promise<ProvidersSnapshot> {
    const detection = detectionSchema.parse(await this.deps.request('providers.list', { force }));
    const providers = detection.providers.map((item): DetectedProvider => ({
      id: item.id, label: item.label, status: item.status, path: item.binary?.path ?? null, version: item.binary?.version ?? null, reason: item.reason ?? null,
      plan: item.session?.plan ?? null, session: item.session ? { available: item.session.available === true, reason: item.session.reason ?? null } : null,
    }));
    const models: ProvidersSnapshot['models'] = {}, problems: ProvidersSnapshot['problems'] = {};
    await Promise.all(detection.providers.filter(item => item.enabled && item.status === 'available').map(async item => {
      try {
        const catalog = catalogSchema.parse(await this.deps.request('providers.models', { provider: item.id, force }));
        if (catalog.available === false) problems[item.id] = catalog.reason ?? 'El host no pudo listar sus modelos';
        else models[item.id] = [...new Set((catalog.items ?? []).map(entry => entry.id))].slice(0, CATALOG_MAX);
      } catch (error) { problems[item.id] = message(error); }
    }));
    return { observedAt: detection.observedAt, providers, models, problems };
  }

  /** Guarda cada parte con su dueño. Una parte que falla no impide las demás: se informa y la foto dice lo que quedó. */
  async save(input: unknown): Promise<SettingsSaveResult> {
    const change: SettingsChange = settingsChangeSchema.parse(input);
    const errors: string[] = [];
    const attempt = async (label: string, work: () => Promise<unknown>) => {
      try { await work(); } catch (error) { errors.push(`${label}: ${message(error)}`); }
    };
    if (change.preferences) await attempt('Preferencias de esta app', () => this.deps.preferences.update(change.preferences));
    if (change.policy) await attempt('Proveedores y motores', () => this.deps.request('providers.configure', change.policy as Record<string, unknown>));
    if (change.relay || change.shell !== undefined) {
      await attempt('Relevo y shell', async () => {
        const patch: Record<string, unknown> = {};
        if (change.shell !== undefined) patch['shell'] = change.shell.trim();
        // El host sustituye `quotaRelay` entero: se conserva el orden que ya tenía.
        if (change.relay) patch['quotaRelay'] = { auto: change.relay.auto, order: hostRelayOrder(await this.hostSettings(this.deps.project())) };
        await this.deps.request('settings.update', { patch });
      });
    }
    if (change.integration) {
      await attempt('Integración del proyecto', async () => {
        const project = this.deps.project();
        if (!project) throw new Error('No hay proyecto abierto');
        const { enabled, checks } = change.integration!;
        // Un comando vacío vuelve a la detección del host (`null`), como en la app anterior.
        await this.deps.request('merge.configure', { workspaceId: project.id, ...(enabled !== undefined ? { enabled } : {}), ...(checks !== undefined ? { checks: checks.trim() || null } : {}) });
      });
    }
    return { snapshot: await this.read(), errors };
  }

  /** El respaldo del host como texto JSON, listo para escribirse en un archivo. */
  async exportDocument(includeHistory: boolean): Promise<string> {
    const data = await this.deps.request('storage.export', { includeHistory });
    if (!data || typeof data !== 'object') throw new Error('El host devolvió una exportación vacía');
    const text = `${JSON.stringify(data, null, 2)}\n`;
    if (Buffer.byteLength(text) > TRANSFER_MAX_BYTES) throw new Error(includeHistory ? 'La exportación supera 16 MB. Quita el historial e inténtalo de nuevo.' : 'La exportación supera el límite de 16 MB.');
    return text;
  }

  /** Sustituye el estado del host por el de un respaldo. El host valida el contenido y rechaza si hay terminales vivas. */
  async importDocument(text: string): Promise<void> {
    if (Buffer.byteLength(text) > TRANSFER_MAX_BYTES) throw new Error('El archivo supera 16 MB.');
    let data: unknown;
    try { data = JSON.parse(text); } catch { throw new Error('El archivo no es una exportación válida.'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('El archivo no es una exportación válida.');
    try { await this.deps.request('storage.import', { data: data as Record<string, unknown> }); }
    catch (error) {
      // El host no importa con ningún PTY vivo, y cada sesión abierta tiene la shell de su copia de trabajo.
      if (error instanceof Error && /Stop active terminals before importing/.test(error.message)) throw new Error('El host no importa con terminales en marcha, y cada sesión abierta tiene la shell de su copia. Cierra las sesiones y terminales abiertas, o usa «Detener todo» y vuelve a abrir la app, e importa de nuevo.');
      throw error;
    }
  }

  /** Detiene el host: sesiones, tareas y servicios de todos los proyectos. Solo tras la confirmación de la ventana. */
  async shutdownHost(): Promise<void> {
    await this.deps.request('host.shutdown');
  }
}
