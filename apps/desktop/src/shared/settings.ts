/**
 * Contrato de Ajustes entre el main y el renderer. Cada ajuste vive con quien lo consume
 * (docs/arquitectura/ajustes.md): lo que cambia cómo ejecutan los agentes y los proyectos es del host; lo que
 * solo afecta a esta ventana (escala, atajos, avisos, voz) es del perfil de Electron.
 */
import type { VoiceStatus } from './voice';

export const PROVIDER_IDS = ['claude', 'codex', 'opencode'] as const;
export type SettingsProviderId = (typeof PROVIDER_IDS)[number];
export const POLICY_AREAS = ['chat', 'handoff', 'task', 'judge'] as const;
export type PolicyArea = (typeof POLICY_AREAS)[number];
/**
 * A quién puede pasar una sesión sin cuota. Claude es destino también (una sesión de OpenCode o Codex sigue en
 * Claude Code), pero el host actual (`host/session-relay.mjs`) solo releva sesiones de Claude y solo admite
 * `HOST_RELAY_TARGETS` en `quotaRelay.order`: lo que se envía al host se limita a esos.
 */
export const RELAY_TARGETS = ['claude', 'codex', 'opencode'] as const;
export type RelayTarget = (typeof RELAY_TARGETS)[number];
export const HOST_RELAY_TARGETS = ['codex', 'opencode'] as const satisfies readonly RelayTarget[];

/** Escalas de la interfaz (zoom de la ventana), en porcentaje. */
export const INTERFACE_SCALES = [90, 100, 115, 125, 150] as const;
export const DEFAULT_INTERFACE_SCALE = 100;

export type DoNotDisturbUntil = 'hour' | 'tomorrow' | 'manual';

/** Preferencias del perfil de Electron: un archivo JSON en `userData`, propiedad del main. */
export interface DesktopPreferences {
  version: 1;
  interfaceScale: number;
  /** Atajos reasignados: id del comando → combinación («Ctrl K», «G, N»). El resto, los del registro. */
  shortcuts: Record<string, string>;
  notices: {
    /** Sonido cuando algo interrumpe y la ventana no tiene foco. */
    sound: boolean;
    /** Aviso del sistema cuando algo interrumpe y la ventana no tiene foco. */
    systemNotice: boolean;
    /** No molestar. `expiresAt` nulo: hasta que se quite a mano. */
    doNotDisturb: { until: DoNotDisturbUntil; expiresAt: string | null } | null;
    /** Sesiones que no se vigilan: no avisan de nada. */
    muted: { id: string; title: string }[];
  };
  voice: {
    /** Idioma del dictado (etiqueta BCP 47). Nulo: `PHANTOM_VOICE_LANG` o español. */
    language: string | null;
    /** Palabras que el motor debe reconocer: van como contexto inicial de cada pase. */
    vocabulary: string[];
  };
  /** Última exportación guardada (ISO), o nulo. */
  lastExport: string | null;
  /** Modelos de la propia app (configurador «Modelos»). Nulo: el predeterminado (`main/models-config.ts`). */
  models: {
    coordinator: { provider: 'claude' | 'opencode'; model: string } | null;
    /** Modelo ligero de OpenRouter para titular sesiones con OpenCode. */
    titleModel: string | null;
  };
}

export type PreferencesPatch = {
  interfaceScale?: number;
  shortcuts?: Record<string, string>;
  notices?: { sound?: boolean; systemNotice?: boolean; doNotDisturb?: { until: DoNotDisturbUntil } | null; muted?: { id: string; title: string }[] };
  voice?: { language?: string | null; vocabulary?: string[] };
  models?: { coordinator?: { provider: 'claude' | 'opencode'; model: string } | null; titleModel?: string | null };
};

/** Lo que consulta quien emite avisos: la preferencia ya resuelta (un «no molestar» caducado cuenta como apagado). */
export interface NoticePreferences {
  sound: boolean;
  systemNotice: boolean;
  doNotDisturb: boolean;
  /** Ids de sesión que no se vigilan. */
  muted: string[];
}

/** Una parte que depende del host: el valor, o por qué no se pudo leer. */
export type HostPart<T> = { ok: true; value: T } | { ok: false; reason: string };

export interface HostPolicy {
  providers: Record<SettingsProviderId, { enabled: boolean }>;
  /** Motor por área. `model` nulo: el predeterminado de la CLI del agente (solo chats y encargos). */
  defaults: Record<PolicyArea, { client: SettingsProviderId; model: string | null }>;
}

export interface HostSettings {
  shell: string;
  policy: HostPolicy;
  relay: { auto: boolean; order: RelayTarget[] };
  /** Carpeta de datos del host. */
  dataDir: string;
  info: { platform: string; node: string; pid: number };
}

/** Integración del proyecto abierto (`merge.status` del host). */
export interface ProjectIntegration {
  /** Integrar sola al terminar. */
  enabled: boolean;
  /** Comando de pruebas guardado; vacío si se detecta del proyecto. */
  checks: string;
  /** El que detecta el host cuando no hay uno guardado (puede faltar). */
  detected: string;
}

export interface SettingsSnapshot {
  preferences: DesktopPreferences;
  /** Si el archivo del perfil estaba dañado al arrancar, qué pasó. */
  preferencesProblem: string | null;
  preferencesFile: string;
  /** Idioma con el que se dicta ahora mismo (preferencia, variable de entorno o español). */
  voiceLanguage: string;
  host: HostPart<HostSettings>;
  project: { id: string; name: string } | null;
  /** Nulo sin proyecto abierto. */
  integration: HostPart<ProjectIntegration> | null;
  voice: VoiceStatus;
  versions: { app: string; electron: string; chrome: string; node: string; harness: string | null };
  /** Conexión con el harness, en palabras. */
  harness: { connected: boolean; label: string };
}

export interface DetectedProvider {
  id: SettingsProviderId;
  label: string;
  /** `available`: binario encontrado. Si no, `reason` dice qué observó el host. */
  status: 'available' | 'unavailable' | 'error';
  path: string | null;
  version: string | null;
  reason: string | null;
  plan: string | null;
  /** Sesión iniciada en el proveedor, si el host lo sabe. */
  session: { available: boolean; reason: string | null } | null;
}

/** Detección de proveedores y catálogos: tarda (lanza las CLI), por eso va aparte de la foto. */
export interface ProvidersSnapshot {
  observedAt: string;
  providers: DetectedProvider[];
  /** Modelos por proveedor habilitado. Sin entrada: el host no pudo listarlos (`problems` dice por qué). */
  models: Partial<Record<SettingsProviderId, string[]>>;
  problems: Partial<Record<SettingsProviderId, string>>;
}

/** Un guardado: solo lo que cambió. Cada parte se aplica por separado y lo que falle se informa. */
export interface SettingsChange {
  preferences?: PreferencesPatch;
  policy?: {
    providers?: Partial<Record<SettingsProviderId, { enabled: boolean }>>;
    defaults?: Partial<Record<PolicyArea, { client: SettingsProviderId; model: string | null }>>;
  };
  relay?: { auto: boolean };
  shell?: string;
  integration?: { enabled?: boolean; checks?: string };
}

export interface SettingsSaveResult {
  snapshot: SettingsSnapshot;
  /** Lo que no se pudo guardar, en palabras. Vacío: todo quedó guardado. */
  errors: string[];
}

export type SettingsFolder = 'data' | 'profile';

export type ExportResult = { saved: true; path: string } | { saved: false };
export type ImportResult = { imported: true; path: string } | { imported: false };
