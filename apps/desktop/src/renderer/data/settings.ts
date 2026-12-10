/**
 * Ajustes en el renderer: traduce la foto del main (`shared/settings`) a lo que pinta la ventana
 * (`@ds/patterns/settings`) y, al guardar, saca de la diferencia entre lo guardado y el borrador el cambio que
 * va a cada dueño. Puro: sin React ni puente, se prueba con Node.
 *
 * Lo que la app todavía no conecta no se inventa: su nombre no entra en `live` y la ventana dice «No conectado».
 */
import type { Provider } from '@ds/patterns/mesa';
import { validShortcutOverrides } from '@ds/patterns/mesa/commands';
import type { EngineArea, EngineOption, ModelsFacts, ModelsFile as UiModelsFile, ProviderInfo, SettingsFacts, SettingsSectionId, SettingsValues } from '@ds/patterns/settings';
import { validateModelsFile, type ModelIssue, type ModelsFile } from '../../shared/models-file';
import type { ModelsSnapshot } from '../../shared/models';
import {
  POLICY_AREAS, PROVIDER_IDS,
  type DesktopPreferences, type HostPolicy, type PolicyArea, type PreferencesPatch, type ProvidersSnapshot, type SettingsChange,
  type SettingsProviderId, type SettingsSnapshot,
} from '../../shared/settings';
import type { PermissionModeId } from '../../shared/session';

const AREA: Record<EngineArea, PolicyArea> = { chats: 'chat', handoffs: 'handoff', tasks: 'task', judge: 'judge' };
/** Áreas que llevan una CLI de agente: admiten Codex y el modelo predeterminado de la CLI. */
const CLI_AREAS: readonly EngineArea[] = ['chats', 'handoffs'];
const PROVIDER_LABEL: Record<SettingsProviderId, string> = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
const DND_LABEL = { hour: 'durante una hora', tomorrow: 'hasta mañana a las 9:00', manual: 'hasta que lo quites' } as const;
const VOICE_LANGUAGES = ['es-MX', 'es-ES', 'en-US'];

/** Un motor como opción de la lista: proveedor y modelo (vacío: el predeterminado de su CLI). */
export const engineId = (client: SettingsProviderId, model: string | null) => `${client}|${model ?? ''}`;
export function parseEngineId(id: string): { client: SettingsProviderId; model: string | null } {
  const at = id.indexOf('|'), client = id.slice(0, at) as SettingsProviderId;
  if (at < 0 || !PROVIDER_IDS.includes(client)) throw new Error(`Motor desconocido: ${id}`);
  return { client, model: id.slice(at + 1) || null };
}

/** Modelos de la app cuando aún no se leyó el configurador: los predeterminados del main (`models-config.ts`). */
const APP_MODELS_FALLBACK: SettingsValues['models']['app'] = { coordinator: { provider: 'claude', model: 'haiku' }, titleModel: 'openrouter/google/gemini-3.1-flash-lite' };

/** Los ajustes conectados cuando el host responde. */
const HOST_LIVE = ['agents.engines', 'agents.relay', 'agents.shell', 'data.export', 'data.import', 'data.folder', 'advanced.quit'];
/** Los que guarda el perfil de Electron: valen aunque el host no esté. */
const PROFILE_LIVE = ['appearance.interfaceScale', 'notices.sound', 'notices.systemNotice', 'notices.doNotDisturb', 'notices.muted', 'shortcuts.overrides', 'voice.language', 'voice.vocabulary'];

/** Valores neutros de lo que la app no conecta: la ventana no los enseña (su fila dice «No conectado»). */
const UNCONNECTED = {
  harnessTimeout: 45,
  git: { base: '', worktreeRoot: '' },
  notices: { settleSeconds: 20, onePerSession: true, digestAfter: 10, escalateAfter: 15, historyKeep: '7d' as const },
  voice: { engine: 'whisper-local', corrections: [], pauseMs: 900, sensitivity: 60, nativeAudio: false, modelsPath: '' },
  advanced: { onClose: 'quit' as const, gpu: true, dockerContext: '', routing: 'local' as const },
};

const dndActive = (preferences: DesktopPreferences, now: number) => {
  const dnd = preferences.notices.doNotDisturb;
  return dnd !== null && (dnd.expiresAt === null || Date.parse(dnd.expiresAt) > now) ? dnd : null;
};

const voiceLanguage = (snapshot: SettingsSnapshot) => {
  const stored = snapshot.preferences.voice.language;
  if (stored && VOICE_LANGUAGES.includes(stored)) return stored;
  return VOICE_LANGUAGES.find(tag => tag.startsWith(`${(stored ?? snapshot.voiceLanguage).slice(0, 2)}-`)) ?? 'es-MX';
};

export interface SettingsLocal {
  theme: SettingsValues['appearance']['theme'];
  density: SettingsValues['appearance']['density'];
  /** La casilla «Con el historial» de exportar: solo vive en la ventana. */
  includeHistory: boolean;
  now: number;
  /** Permisos con los que nacen las sesiones del proyecto abierto (foto del proyecto). Sin proyecto, falta. */
  sessionDefaults?: SessionDefaultsReading;
  /** El configurador de modelos (`models:read`). Sin él, la sección parte vacía. */
  models?: ModelsSnapshot;
}

/** Lo que la foto del proyecto dice de sus permisos predeterminados: de quién son y cuál (`null`: ninguno). */
export interface SessionDefaultsReading {
  project: string;
  mode: PermissionModeId | null;
}

/** Lo guardado, tal como lo pinta la ventana. */
export function settingsValues(snapshot: SettingsSnapshot, local: SettingsLocal): SettingsValues {
  const { preferences } = snapshot, host = snapshot.host.ok ? snapshot.host.value : null;
  const policy = host?.policy, dnd = dndActive(preferences, local.now);
  const engine = (area: PolicyArea) => (policy ? engineId(policy.defaults[area].client, policy.defaults[area].model) : '');
  const integration = snapshot.project && snapshot.integration?.ok ? snapshot.integration.value : null;
  return {
    models: {
      file: (local.models?.document ?? null) as UiModelsFile | null,
      app: local.models ? { coordinator: local.models.app.coordinator, titleModel: local.models.app.titleModel } : APP_MODELS_FALLBACK,
    },
    agents: {
      enabled: { claude: policy?.providers.claude.enabled ?? false, codex: policy?.providers.codex.enabled ?? false, opencode: policy?.providers.opencode.enabled ?? false },
      engines: { chats: engine('chat'), handoffs: engine('handoff'), tasks: engine('task'), judge: engine('judge') },
      relay: host?.relay.auto ?? false,
      // De quién se releva (Claude, el único que el host releva hoy) y después su orden guardado, sin repetir.
      relayOrder: [...new Set(['claude' as const, ...(host?.relay.order ?? [])])],
      shell: host?.shell ?? '',
      harnessTimeout: UNCONNECTED.harnessTimeout,
      ...(local.sessionDefaults ? { sessionDefaults: { project: local.sessionDefaults.project, permissionMode: local.sessionDefaults.mode ?? 'host' } } : {}),
    },
    git: {
      ...UNCONNECTED.git,
      ...(integration && snapshot.project ? { integration: { project: snapshot.project.name, enabled: integration.enabled, checks: integration.checks, detected: integration.detected } } : {}),
    },
    appearance: { theme: local.theme, density: local.density, textSize: 'default', interfaceScale: preferences.interfaceScale, projects: [] },
    notices: {
      ...UNCONNECTED.notices,
      sound: preferences.notices.sound,
      systemNotice: preferences.notices.systemNotice,
      doNotDisturb: dnd ? { on: true, until: dnd.until, label: DND_LABEL[dnd.until] } : { on: false },
      muted: preferences.notices.muted.map(item => ({ id: item.id, title: item.title, until: 'hasta que vuelvas a vigilarla' })),
    },
    shortcuts: { overrides: validShortcutOverrides(preferences.shortcuts).overrides, autonomy: {} },
    voice: { ...UNCONNECTED.voice, language: voiceLanguage(snapshot), vocabulary: preferences.voice.vocabulary },
    phone: { devices: [] },
    connections: [],
    data: {
      folder: host?.dataDir ?? '',
      includeHistory: local.includeHistory,
      ...(preferences.lastExport ? { lastExport: new Date(preferences.lastExport).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' }) } : {}),
    },
    advanced: UNCONNECTED.advanced,
  };
}

const shortModel = (client: SettingsProviderId, model: string) => (client === 'claude' && model.startsWith('claude-code/') ? model.slice('claude-code/'.length) : model);

/** Los motores que se ofrecen: el predeterminado de cada CLI, los catálogos que dio el host y lo que ya está elegido. */
export function engineOptions(policy: HostPolicy | null, models: ProvidersSnapshot['models']): EngineOption[] {
  const options = new Map<string, EngineOption>();
  const add = (client: SettingsProviderId, model: string | null) => {
    const id = engineId(client, model);
    if (options.has(id)) return;
    /* El predeterminado de la CLI y todo Codex solo llevan chats y encargos; tareas y juez piden un modelo del harness. */
    const cliOnly = model === null || client === 'codex';
    options.set(id, { id, provider: client, label: `${PROVIDER_LABEL[client]} · ${model ? shortModel(client, model) : 'predeterminado'}`, ...(cliOnly ? { onlyIn: CLI_AREAS } : {}) });
  };
  for (const client of PROVIDER_IDS) {
    add(client, null);
    for (const model of models[client] ?? []) add(client, model);
  }
  if (policy) for (const area of POLICY_AREAS) add(policy.defaults[area].client, policy.defaults[area].model);
  return [...options.values()];
}

export type ProvidersReading = { state: 'loading' } | { state: 'ready'; value: ProvidersSnapshot } | { state: 'failed'; reason: string };

function providerInfo(reading: ProvidersReading, usage: readonly Provider[]): ProviderInfo[] {
  if (reading.state !== 'ready') return [];
  return reading.value.providers.map((item): ProviderInfo => {
    const used = usage.find(entry => entry.id === item.id);
    return {
      id: item.id,
      label: PROVIDER_LABEL[item.id],
      detected: item.status === 'available' ? { ok: true, path: item.path ?? item.id, version: item.version ?? 'versión sin leer' } : { ok: false, reason: item.reason ?? 'No se encontró en este equipo' },
      ...(item.status === 'available' && item.session && !item.session.available ? { plan: 'sin sesión iniciada' } : item.plan ? { plan: item.plan } : {}),
      ...(used ? { usage: { usedPercent: used.usedPercent, windowMinutes: used.windowMinutes, resetsAt: used.resetsAt, notices: used.notices } } : {}),
    };
  });
}

/** Lo que la sección Modelos necesita saber: archivo, catálogo, tope y la validación del harness. */
export function modelsFacts(snapshot: ModelsSnapshot | undefined, saveIssues: readonly ModelIssue[] = [], saveNote?: string): ModelsFacts | undefined {
  if (!snapshot) return undefined;
  return {
    path: snapshot.file,
    state: snapshot.state,
    ...(snapshot.problem ?? saveNote ? { note: (snapshot.problem ?? saveNote)! } : {}),
    catalog: snapshot.catalog.models,
    ...(snapshot.catalog.problem ? { catalogNote: snapshot.catalog.problem } : {}),
    contextCap: snapshot.contextCap,
    validate: file => validateModelsFile(file),
    saveIssues,
  };
}

/** Lo que el host y el equipo saben, y qué ajustes están conectados de verdad. */
export function settingsFacts(snapshot: SettingsSnapshot, reading: ProvidersReading, usage: readonly Provider[] = [], sessionDefaults = false): SettingsFacts {
  const host = snapshot.host.ok ? snapshot.host.value : null;
  const off = snapshot.host.ok ? null : `Sin conexión con el host: ${snapshot.host.reason}`;
  const integrationProblem = snapshot.integration && !snapshot.integration.ok ? `No se pudo leer la integración del proyecto: ${snapshot.integration.reason}` : null;
  const live = [...PROFILE_LIVE, ...(host ? HOST_LIVE : []), ...(snapshot.integration?.ok ? ['git.integration'] : []), ...(host && sessionDefaults ? ['agents.sessionDefaults'] : [])];
  const catalogProblems = reading.state === 'ready' ? Object.entries(reading.value.problems).map(([id, reason]) => `${PROVIDER_LABEL[id as SettingsProviderId]}: ${reason}`) : [];
  const sections: Partial<Record<SettingsSectionId, { state: 'off' | 'note'; message: string }>> = {
    phone: { state: 'off', message: 'El emparejamiento del teléfono sigue en la app anterior; esta mesa aún no lo conecta.' },
    connections: { state: 'off', message: 'Las conexiones (bitácora de videos, convenciones) siguen en la app anterior; esta mesa aún no las conecta.' },
    notices: { state: 'note', message: 'Sonido, aviso del sistema, no molestar y sesiones sin vigilar se guardan en este equipo. Las notificaciones del sistema respetan sonido, aviso del sistema y no molestar. Una sesión sin vigilar no notifica ni sale en los avisos de la isla; la bandeja la sigue contando.' },
    ...(off ? { agents: { state: 'note' as const, message: off }, data: { state: 'note' as const, message: off } } : {}),
    ...(off || integrationProblem ? { git: { state: 'note' as const, message: (off ?? integrationProblem)! } } : {}),
    ...(snapshot.preferencesProblem ? { appearance: { state: 'note' as const, message: snapshot.preferencesProblem } } : {}),
  };
  return {
    providers: host ? providerInfo(reading, usage) : [],
    providersNote: off ?? (reading.state === 'loading' ? 'Detectando proveedores en el host…' : reading.state === 'failed' ? `No se pudieron detectar: ${reading.reason}` : undefined),
    engines: engineOptions(host?.policy ?? null, reading.state === 'ready' ? reading.value.models : {}),
    enginesNote: catalogProblems.length ? `Sin catálogo de modelos: ${catalogProblems.join(' · ')}` : undefined,
    skills: [],
    verifyJob: null,
    phoneCode: { code: '', url: '', expiresIn: '' },
    voiceInstalled: snapshot.voice.ready,
    voiceDetail: snapshot.voice.ready ? `whisper.cpp en este equipo · ${snapshot.voice.model}` : snapshot.voice.message,
    version: { app: snapshot.versions.app, electron: snapshot.versions.electron, harness: snapshot.versions.harness ?? 'sin conexión' },
    harness: snapshot.harness,
    live,
    sections,
    diagnostics: JSON.stringify({
      app: snapshot.versions,
      host: host ? { ...host.info, dataDir: host.dataDir } : { error: snapshot.host.ok ? null : snapshot.host.reason },
      harness: snapshot.harness,
      project: snapshot.project,
      voice: snapshot.voice,
      preferences: snapshot.preferencesFile,
    }, null, 2),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Los permisos predeterminados del proyecto, si cambiaron: el modo nuevo, o `null` para quitar el predeterminado.
 * `undefined`: no hay nada que guardar. No van en `SettingsChange`: los guarda el puente del proyecto
 * (`workspace:session-defaults`), que es quien conoce el proyecto abierto.
 */
export function sessionDefaultsChange(saved: SettingsValues, next: SettingsValues): PermissionModeId | null | undefined {
  const before = saved.agents.sessionDefaults, after = next.agents.sessionDefaults;
  if (!before || !after || before.permissionMode === after.permissionMode) return undefined;
  return after.permissionMode === 'host' ? null : after.permissionMode;
}

/**
 * Qué hay que guardar y dónde: solo lo que cambió entre lo guardado y el borrador. La apariencia (tema y
 * densidad) no va aquí: la aplica el tema en el renderer.
 */
export function settingsChange(saved: SettingsValues, next: SettingsValues): SettingsChange {
  const change: SettingsChange = {};
  const preferences: PreferencesPatch = {};
  if (next.appearance.interfaceScale !== saved.appearance.interfaceScale) preferences.interfaceScale = next.appearance.interfaceScale;
  if (!same(next.shortcuts.overrides, saved.shortcuts.overrides)) preferences.shortcuts = next.shortcuts.overrides as Record<string, string>;
  const notices: NonNullable<PreferencesPatch['notices']> = {};
  if (next.notices.sound !== saved.notices.sound) notices.sound = next.notices.sound;
  if (next.notices.systemNotice !== saved.notices.systemNotice) notices.systemNotice = next.notices.systemNotice;
  const dnd = (value: SettingsValues['notices']['doNotDisturb']) => (value.on ? value.until : null);
  if (dnd(next.notices.doNotDisturb) !== dnd(saved.notices.doNotDisturb)) notices.doNotDisturb = next.notices.doNotDisturb.on ? { until: next.notices.doNotDisturb.until } : null;
  if (!same(next.notices.muted, saved.notices.muted)) notices.muted = next.notices.muted.map(item => ({ id: item.id, title: item.title }));
  if (Object.keys(notices).length) preferences.notices = notices;
  const voice: NonNullable<PreferencesPatch['voice']> = {};
  if (next.voice.language !== saved.voice.language) voice.language = next.voice.language;
  if (!same(next.voice.vocabulary, saved.voice.vocabulary)) voice.vocabulary = [...next.voice.vocabulary];
  if (Object.keys(voice).length) preferences.voice = voice;
  const models: NonNullable<PreferencesPatch['models']> = {};
  if (!same(next.models.app.coordinator, saved.models.app.coordinator)) models.coordinator = next.models.app.coordinator;
  if (next.models.app.titleModel !== saved.models.app.titleModel) models.titleModel = next.models.app.titleModel;
  if (Object.keys(models).length) preferences.models = models;
  if (Object.keys(preferences).length) change.preferences = preferences;

  const providers: NonNullable<NonNullable<SettingsChange['policy']>['providers']> = {};
  for (const id of PROVIDER_IDS) if (next.agents.enabled[id] !== saved.agents.enabled[id]) providers[id] = { enabled: next.agents.enabled[id] };
  const defaults: NonNullable<NonNullable<SettingsChange['policy']>['defaults']> = {};
  for (const area of Object.keys(AREA) as EngineArea[]) if (next.agents.engines[area] !== saved.agents.engines[area]) defaults[AREA[area]] = parseEngineId(next.agents.engines[area]);
  if (Object.keys(providers).length || Object.keys(defaults).length) change.policy = { ...(Object.keys(providers).length ? { providers } : {}), ...(Object.keys(defaults).length ? { defaults } : {}) };
  if (next.agents.relay !== saved.agents.relay) change.relay = { auto: next.agents.relay };
  if (next.agents.shell !== saved.agents.shell) change.shell = next.agents.shell;

  const before = saved.git.integration, after = next.git.integration;
  if (before && after) {
    const integration: NonNullable<SettingsChange['integration']> = {};
    if (after.enabled !== before.enabled) integration.enabled = after.enabled;
    if (after.checks !== before.checks) integration.checks = after.checks;
    if (Object.keys(integration).length) change.integration = integration;
  }
  return change;
}

/**
 * El phantom.models.json que hay que escribir, si cambió: el documento entero (el main lo vuelve a validar y lo
 * escribe de forma atómica). `undefined`: nada que guardar. No va en `SettingsChange`: tiene su propio canal.
 */
export function modelsFileChange(saved: SettingsValues, next: SettingsValues): ModelsFile | undefined {
  if (!next.models.file || same(saved.models.file, next.models.file)) return undefined;
  return next.models.file as ModelsFile;
}
