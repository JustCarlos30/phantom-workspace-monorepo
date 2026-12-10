/**
 * Modelo de la ventana de ajustes: secciones, valores y borrador. Puro, sin React. Estado: alpha.
 *
 * Una sola entrada (`settings.open`, ADR 0007) y un solo borrador: lo que cambias queda pendiente hasta
 * «Guardar», salvo la apariencia, que se ve al momento y vuelve atrás con «Descartar».
 */
import type { IconName } from '../../components/Icon/icons';
import type { ProjectMarkTone } from '../../components/ProjectMark/ProjectMark';
import {
  AUTONOMY_LABEL,
  COMMANDS,
  commandIds,
  type CommandAutonomy,
  type CommandId,
  type CommandSpec,
} from '../mesa/commands';
import type { ProviderUsage } from '../mesa/model';
import type { ModelsValues } from './models';

/* ---------- Secciones ---------- */

export type SettingsSectionId =
  | 'agents'
  | 'models'
  | 'git'
  | 'appearance'
  | 'notices'
  | 'shortcuts'
  | 'voice'
  | 'phone'
  | 'connections'
  | 'data'
  | 'advanced';

export interface SettingsSection {
  id: SettingsSectionId;
  label: string;
  icon: IconName;
  /** Una línea bajo el título: qué decides aquí. */
  summary: string;
  /** Palabras que la búsqueda encuentra aunque no estén en el nombre. */
  keywords: readonly string[];
}

/**
 * Las once secciones, en dos bloques: lo que usas cada día (cómo trabajan los agentes y cómo te hablan) y
 * lo que tocas una vez (dispositivos, datos y lo interno). Plugins queda fuera (INVENTARIO §7, 2026-12-03).
 */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: 'agents', label: 'Agentes', icon: 'bot', summary: 'Proveedores, qué motor lleva cada cosa y qué pasa cuando se acaba la cuota.', keywords: ['claude', 'codex', 'opencode', 'modelo', 'motor', 'cuota', 'relevo', 'shell', 'skills', 'juez', 'harness'] },
  { id: 'models', label: 'Modelos', icon: 'sparkles', summary: 'Qué modelo trabaja en cada carril, quién juzga y con qué tope de contexto.', keywords: ['phantom.models.json', 'openrouter', 'escalera', 'peldaño', 'judge', 'juez', 'cascada', 'planificador', 'tier', 'contexto', 'coordinador', 'título', 'variante'] },
  { id: 'git', label: 'Git e integración', icon: 'branch', summary: 'Cómo llega a main lo que terminan las sesiones.', keywords: ['rama', 'merge', 'cola', 'checks', 'worktree', 'integrar', 'commit'] },
  { id: 'appearance', label: 'Apariencia', icon: 'palette', summary: 'Tema, color de cada proyecto y densidad.', keywords: ['tema', 'oscuro', 'claro', 'color', 'densidad', 'compacta', 'texto', 'tamaño'] },
  { id: 'notices', label: 'Avisos', icon: 'bell', summary: 'Qué te interrumpe, qué espera y qué te cuenta Titi al volver.', keywords: ['notificaciones', 'no molestar', 'resumen', 'historial', 'sonido', 'silenciar', 'pausa'] },
  { id: 'shortcuts', label: 'Atajos', icon: 'keyboard', summary: 'Las teclas del registro de comandos y lo que Titi hace sin preguntarte.', keywords: ['teclado', 'tecla', 'comandos', 'autonomía', 'titi', 'nivel'] },
  { id: 'voice', label: 'Voz', icon: 'mic', summary: 'Cómo te escucha Titi.', keywords: ['micrófono', 'idioma', 'vocabulario', 'dictado', 'whisper', 'vad', 'pausas'] },
  { id: 'phone', label: 'Teléfono', icon: 'phone', summary: 'Un emparejamiento para el teléfono y el navegador.', keywords: ['android', 'móvil', 'qr', 'emparejar', 'dispositivo', 'permisos'] },
  { id: 'connections', label: 'Conexiones', icon: 'plug', summary: 'Servicios que Phantom lee o escribe por ti.', keywords: ['bitácora', 'video', 'convenciones', 'integraciones'] },
  { id: 'data', label: 'Datos y respaldo', icon: 'database', summary: 'Exportar, importar y dónde vive todo.', keywords: ['exportar', 'importar', 'respaldo', 'backup', 'carpeta', 'historial'] },
  { id: 'advanced', label: 'Avanzado', icon: 'settings', summary: 'Lo que casi nunca se toca: cierre, recursos y el archivo crudo.', keywords: ['json', 'gpu', 'docker', 'versión', 'salir', 'ruteo', 'tiempo límite'] },
];

/** Dónde empieza el segundo bloque de la barra. */
export const SETTINGS_SECOND_BLOCK: SettingsSectionId = 'voice';

export const sectionOf = (id: SettingsSectionId) => SETTINGS_SECTIONS.find((section) => section.id === id)!;

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Secciones cuyo nombre, resumen o palabras contienen la búsqueda (sin tildes ni mayúsculas). */
export function searchSections(query: string): SettingsSection[] {
  const q = fold(query.trim());
  if (!q) return [...SETTINGS_SECTIONS];
  return SETTINGS_SECTIONS.filter((section) =>
    [section.label, section.summary, ...section.keywords].some((text) => fold(text).includes(q)),
  );
}

/* ---------- Agentes ---------- */

export type ProviderId = 'claude' | 'codex' | 'opencode';

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  /** Lo que detectó el host: binario y versión, o por qué no. */
  detected: { ok: true; path: string; version: string } | { ok: false; reason: string };
  /** Plan de la cuenta, si lo dice el proveedor. */
  plan?: string;
  /** Uso con los nombres de `phantom board` (`limits`): Codex trae porcentaje; Claude, solo avisos. */
  usage?: ProviderUsage;
}

/** Las cuatro áreas que eligen motor (INVENTARIO §7). */
export type EngineArea = 'chats' | 'handoffs' | 'tasks' | 'judge';

export const ENGINE_AREAS: readonly { id: EngineArea; label: string; description: string }[] = [
  { id: 'chats', label: 'Chats', description: 'Las sesiones que abres tú.' },
  { id: 'handoffs', label: 'Encargos', description: 'Lo que una terminal manda a otra.' },
  { id: 'tasks', label: 'Tareas', description: 'Lo que corre el harness con contrato y checks.' },
  { id: 'judge', label: 'Juez', description: 'Quien lee el parche de una tarea antes de aceptarla.' },
];

export interface EngineOption {
  id: string;
  label: string;
  provider: ProviderId;
  /** Áreas donde no vale (Codex solo lleva chats y encargos). */
  onlyIn?: readonly EngineArea[];
}

/* ---------- Apariencia ---------- */

export type ThemeChoice = 'dark' | 'light' | 'system';
export type Density = 'comfortable' | 'compact';
export type TextSize = 'small' | 'default' | 'large';

export interface ProjectColor {
  id: string;
  name: string;
  branch: string;
  tone: ProjectMarkTone;
}

export const PROJECT_TONES: readonly { id: ProjectMarkTone; label: string }[] = [
  { id: 'blue', label: 'Azul' },
  { id: 'purple', label: 'Morado' },
  { id: 'pink', label: 'Rosa' },
  { id: 'red', label: 'Rojo' },
  { id: 'orange', label: 'Naranja' },
  { id: 'yellow', label: 'Amarillo' },
  { id: 'green', label: 'Verde' },
  { id: 'cyan', label: 'Cian' },
];

/** Escalas de la interfaz que se ofrecen, en porcentaje. */
export const INTERFACE_SCALES: readonly number[] = [90, 100, 115, 125, 150];

/* ---------- Git: integración por proyecto ---------- */

export interface ProjectIntegrationValues {
  /** Nombre del proyecto al que se aplica. */
  project: string;
  /** Integrar sola al terminar: el orquestador prueba cada rama lista y la sube a la base. */
  enabled: boolean;
  /** Comando de pruebas antes de integrar. Vacío: el que detecte el host. */
  checks: string;
  /** El comando detectado, para enseñarlo cuando no hay uno propio. */
  detected?: string;
}

/* ---------- Avisos (INVENTARIO §3, ADR 0008) ---------- */

export type DoNotDisturb = { on: false } | { on: true; until: 'hour' | 'tomorrow' | 'manual'; label: string };

export interface MutedSession {
  id: string;
  title: string;
  /** Hasta cuándo, ya formateado («hasta las 18:00», «hasta que termine»). */
  until: string;
}

export type HistoryKeep = '1d' | '7d' | '30d';

/* ---------- Voz ---------- */

export interface Correction {
  heard: string;
  meant: string;
}

/* ---------- Teléfono ---------- */

export type PhoneCapability = 'see' | 'answer' | 'talk' | 'terminal';

export const PHONE_CAPABILITIES: readonly { id: PhoneCapability; label: string; description: string }[] = [
  { id: 'see', label: 'Ver sesiones y avisos', description: 'Lo que ves en «Te esperan».' },
  { id: 'answer', label: 'Responder permisos y preguntas', description: 'Conceder o negar desde el aviso.' },
  { id: 'talk', label: 'Hablar con Titi', description: 'Pedir y dictar con el micrófono del teléfono.' },
  { id: 'terminal', label: 'Escribir en terminales', description: 'Teclear en una terminal abierta. Puede ejecutar cualquier cosa.' },
];

export interface PairedDevice {
  id: string;
  name: string;
  kind: 'android' | 'browser';
  /** Última vez visto, ya formateado. */
  seen: string;
  online: boolean;
  capabilities: readonly PhoneCapability[];
}

/* ---------- Conexiones ---------- */

export interface Connection {
  id: string;
  label: string;
  icon: IconName;
  description: string;
  state: 'connected' | 'available' | 'not-ready';
  /** Qué se ve cuando está conectada («3 videos esta semana»). */
  detail?: string;
}

/* ---------- Todo junto ---------- */

/** `host`: sin predeterminado del proyecto, decide el host. */
export type SessionDefaultPermission = 'host' | 'ask' | 'auto' | 'full';

export const SESSION_DEFAULT_PERMISSIONS: readonly { id: SessionDefaultPermission; label: string }[] = [
  { id: 'host', label: 'Lo decide el host' },
  /* La palabra exacta cambia con el proveedor (`permissionModeLabel`): aquí vale para todos. */
  { id: 'ask', label: 'Pregunta o solo lectura' },
  { id: 'auto', label: 'Autónomo: puede editar' },
  { id: 'full', label: 'Total' },
];

export interface SessionDefaultsValues {
  /** Nombre del proyecto al que pertenecen. */
  project: string;
  permissionMode: SessionDefaultPermission;
}

export interface SettingsValues {
  agents: {
    enabled: Record<ProviderId, boolean>;
    engines: Record<EngineArea, string>;
    /** Al agotarse la cuota de uno, seguir con el siguiente de la lista. */
    relay: boolean;
    relayOrder: readonly ProviderId[];
    shell: string;
    /** Tiempo límite de una tarea del harness, en minutos (antes clave sin interfaz). */
    harnessTimeout: number;
    /** Permisos con los que nacen las sesiones del proyecto abierto. Sin proyecto (o sin dato), falta. */
    sessionDefaults?: SessionDefaultsValues;
  };
  /** `phantom.models.json` del proyecto y los modelos de la propia app (sección «Modelos»). */
  models: ModelsValues;
  /** La cola, los checks tras el merge y el sí para integrar no son ajustes: protegen main (DESIGN.md). */
  git: {
    base: string;
    worktreeRoot: string;
    /** Integración del proyecto abierto. Sin proyecto (o sin dato), falta. */
    integration?: ProjectIntegrationValues;
  };
  appearance: {
    theme: ThemeChoice;
    density: Density;
    textSize: TextSize;
    /** Tamaño de la interfaz entera (zoom de la ventana), en porcentaje. */
    interfaceScale: number;
    projects: readonly ProjectColor[];
  };
  notices: {
    /** Segundos que un estado tiene que durar para avisar (tiempo de asiento). */
    settleSeconds: number;
    /** Un aviso por sesión: el nuevo sustituye al anterior. */
    onePerSession: boolean;
    /** Sonido solo cuando la ventana no tiene foco. */
    sound: boolean;
    /** Aviso del sistema solo cuando la ventana no tiene foco. */
    systemNotice: boolean;
    doNotDisturb: DoNotDisturb;
    muted: readonly MutedSession[];
    /** Minutos fuera tras los que Titi te cuenta lo que pasó. */
    digestAfter: number;
    /** Minutos que algo resuelto abajo puede seguir sin avanzar antes de subir (ESCALATE_MINUTES). */
    escalateAfter: number;
    historyKeep: HistoryKeep;
  };
  shortcuts: {
    /** Atajos cambiados por ti; el resto, los del registro. */
    overrides: Partial<Record<CommandId, string>>;
    /** Niveles cambiados por ti; el resto, los del registro. */
    autonomy: Partial<Record<CommandId, CommandAutonomy>>;
  };
  voice: {
    language: string;
    engine: string;
    vocabulary: readonly string[];
    corrections: readonly Correction[];
    /** Silencio que cierra una frase, en milisegundos. */
    pauseMs: number;
    /** Sensibilidad del detector de voz, 0–100. */
    sensitivity: number;
    nativeAudio: boolean;
    modelsPath: string;
  };
  phone: {
    devices: readonly PairedDevice[];
  };
  connections: readonly Connection[];
  data: {
    folder: string;
    includeHistory: boolean;
    lastExport?: string;
  };
  advanced: {
    onClose: 'background' | 'quit';
    gpu: boolean;
    dockerContext: string;
    routing: 'local' | 'proxy';
  };
}

/* ---------- Borrador ---------- */

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Las secciones que tienen cambios sin guardar. */
export function dirtySections(saved: SettingsValues, draft: SettingsValues): SettingsSectionId[] {
  const keys: Record<SettingsSectionId, keyof SettingsValues | null> = {
    agents: 'agents',
    models: 'models',
    git: 'git',
    appearance: 'appearance',
    notices: 'notices',
    shortcuts: 'shortcuts',
    voice: 'voice',
    phone: 'phone',
    connections: 'connections',
    data: 'data',
    advanced: 'advanced',
  };
  return SETTINGS_SECTIONS.map((section) => section.id).filter((id) => {
    const key = keys[id];
    return key != null && !same(saved[key], draft[key]);
  });
}

/* ---------- Atajos: lectura del registro ---------- */

export type ShortcutGroupId = 'go' | 'create' | 'phantom' | 'session';

export const SHORTCUT_GROUP_LABEL: Record<ShortcutGroupId, string> = {
  go: 'Ir',
  create: 'Crear en el lienzo',
  phantom: 'Phantom',
  session: 'Sesión',
};

const groupOfCommand = (id: CommandId): ShortcutGroupId =>
  id.startsWith('canvas.') || id === 'session.new'
    ? 'create'
    : id === 'voice.toggle' || id === 'palette.open'
      ? 'phantom'
      : id.startsWith('session.')
        ? 'session'
        : 'go';

export interface ShortcutEntry {
  id: CommandId;
  label: string;
  icon?: IconName;
  /** El del registro. */
  registry?: string;
  /** El vigente: el tuyo si lo cambiaste. */
  current?: string;
}

/** Los comandos con tecla, por grupo y en el orden del registro. Los que no tienen tecla no salen. */
export function shortcutGroups(overrides: SettingsValues['shortcuts']['overrides']) {
  const order: ShortcutGroupId[] = ['go', 'create', 'phantom', 'session'];
  const entries = commandIds
    .map((id) => ({ id, spec: COMMANDS[id] as CommandSpec }))
    .filter(({ spec }) => spec.shortcut != null)
    .map(({ id, spec }): ShortcutEntry & { group: ShortcutGroupId } => ({
      id,
      label: spec.label,
      icon: spec.icon,
      registry: spec.shortcut,
      current: overrides[id] ?? spec.shortcut,
      group: groupOfCommand(id),
    }));
  return order
    .map((group) => ({ id: group, label: SHORTCUT_GROUP_LABEL[group], entries: entries.filter((entry) => entry.group === group) }))
    .filter((group) => group.entries.length > 0);
}

/** Quién usa ya este atajo, o quién lo tapa con una secuencia que empieza igual. */
export function shortcutConflict(
  id: CommandId,
  shortcut: string,
  overrides: SettingsValues['shortcuts']['overrides'],
): { id: CommandId; label: string } | null {
  const norm = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
  const mine = norm(shortcut);
  for (const other of commandIds) {
    if (other === id) continue;
    const theirs = overrides[other] ?? (COMMANDS[other] as CommandSpec).shortcut;
    if (!theirs) continue;
    const t = norm(theirs);
    if (t === mine || t.startsWith(`${mine}, `) || mine.startsWith(`${t}, `)) {
      return { id: other, label: (COMMANDS[other] as CommandSpec).label };
    }
  }
  return null;
}

/** «Ctrl K» desde un evento de teclado. Solo la tecla si no lleva modificador. Null si es solo un modificador. */
export function shortcutFromEvent(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>): string | null {
  if (['Control', 'Alt', 'Meta', 'Shift', 'Tab', 'Escape', 'Dead', 'Unidentified', 'Process'].includes(event.key)) return null;
  if (event.key === ' ') return null; // el espacio separa las teclas de una combinación al escribirla
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
  if (key === ',') return null; // la coma separa pasos de una secuencia
  /* Como en `parseShortcut`: Shift cuenta salvo en un signo, que ya lo lleva («?»). */
  const shift = event.shiftKey && (event.key.length > 1 || /[\p{L}\p{N}]/u.test(event.key));
  return [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.metaKey && 'Meta', shift && 'Shift', key]
    .filter(Boolean)
    .join(' ');
}

/* ---------- Niveles de Titi: lectura del registro ---------- */

export interface AutonomyEntry {
  id: CommandId;
  label: string;
  icon?: IconName;
  tool?: string;
  registry: CommandAutonomy;
  current: CommandAutonomy;
  /** Niveles que no admite: integrar va siempre por el controlador y con tu sí. */
  locked?: readonly CommandAutonomy[];
  lockedReason?: string;
}

/** Los verbos de Titi: los comandos que declaran nivel en el registro (ADR 0008). */
export function autonomyEntries(overrides: SettingsValues['shortcuts']['autonomy']): AutonomyEntry[] {
  return commandIds
    .map((id) => ({ id, spec: COMMANDS[id] as CommandSpec }))
    .filter(({ spec }) => spec.autonomy != null)
    .map(({ id, spec }) => {
      const registry = spec.autonomy!;
      const isIntegrate = id === 'branch.integrate';
      return {
        id,
        label: spec.label,
        icon: spec.icon,
        tool: spec.tool,
        registry,
        current: overrides[id] ?? registry,
        locked: isIntegrate ? (['auto'] as const) : undefined,
        lockedReason: isIntegrate ? 'Integrar va siempre por el controlador y con tu sí.' : undefined,
      };
    });
}

export const AUTONOMY_ORDER: readonly CommandAutonomy[] = ['view', 'suggest', 'ask', 'auto'];
export { AUTONOMY_LABEL };

export const AUTONOMY_HINT: Record<CommandAutonomy, string> = {
  view: 'Lo enseña y nada más.',
  suggest: 'Lo propone con vista previa; aplicarlo pide tu sí.',
  ask: 'Lo prepara y espera tu sí.',
  auto: 'Lo hace y te lo cuenta en el resumen.',
};
