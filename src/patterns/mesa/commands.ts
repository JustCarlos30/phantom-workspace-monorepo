/**
 * Registro de comandos de la mesa: la única fuente de lo que se puede hacer. Cada comando se define una vez
 * (nombre, icono, atajo, dónde aparece y cuándo vale) y de aquí leen los instrumentos, sus tooltips y los
 * menús. Lo que hace cada comando lo pone quien monta la mesa (`CommandProvider`): el registro es puro y los
 * instrumentos solo emiten ids. Ver ADR 0007. Estado: alpha.
 *
 * Solo importa tipos: se lee sin React ni DOM.
 */
import type { IconName } from '../../components/Icon/icons';
import type { MenuItemTone } from '../../components/Menu/Menu';
import type { StatusKey } from '../../components/Status/Status';

/**
 * Dónde aparece un comando además de su atajo. `dock`: las herramientas de crear. `composer`: la lista de `/`
 * del campo de Phantom, que es también
 * lo que Phantom puede hacer en la mesa (sus pasos son estos mismos ids).
 */
export type CommandSurface = 'dock' | 'row-menu' | 'composer';

/** Lo que el comando necesita saber del momento para decidir si vale. */
export interface CommandContext {
  /** Sesión sobre la que se actúa (fila del menú). */
  session?: { id: string; status: StatusKey };
}

/**
 * Cuánto hace Titi por su cuenta con un comando (ADR 0008). `view`: solo lo enseña. `suggest`: lo propone
 * con vista previa (`--dry-run`) y aplicarlo pide tu sí. `ask`: lo prepara y espera tu sí, porque gasta,
 * corta o destruye. `auto`: lo hace sola y lo cuenta en el resumen. Lo pulsas tú: siempre se ejecuta.
 */
export type CommandAutonomy = 'view' | 'suggest' | 'ask' | 'auto';

/** Los cuatro niveles en la interfaz, de menos a más autonomía. */
export const AUTONOMY_LABEL: Record<CommandAutonomy, string> = {
  view: 'Ver',
  suggest: 'Sugerir',
  ask: 'Con tu sí',
  auto: 'Sola',
};

export interface CommandSpec {
  label: string;
  icon?: IconName;
  /**
   * Atajo en el formato de `Kbd`: teclas separadas por espacio dentro de una combinación («Ctrl K») y por
   * coma entre pasos de una secuencia («G, N»). Sin modificador, no vale escribiendo en un campo.
   */
  shortcut?: string;
  surfaces: readonly CommandSurface[];
  tone?: MenuItemTone;
  /** Sin él, vale siempre. */
  when?: (ctx: CommandContext) => boolean;
  /** Qué hace Titi sin preguntarte. Sin él, `auto`. Generaliza el antiguo `confirm: true` (= `ask`). */
  autonomy?: CommandAutonomy;
  /** La herramienta real que lo ejecuta («canvas arrange --zones»): para el ADR y la ayuda, no para la vista. */
  tool?: string;
}

const running = (ctx: CommandContext) => ctx.session?.status === 'working' || ctx.session?.status === 'attention';
const hasSession = (ctx: CommandContext) => ctx.session != null;

/**
 * Los comandos. El orden aquí es el orden en los menús. La vista del lienzo no está: sus teclas son del
 * lienzo con foco y la barra superior solo las enseña.
 */
export const COMMANDS = {
  'inbox.next': { label: 'Ir a lo que te necesita', icon: 'inbox', shortcut: 'G, N', surfaces: ['composer'] },
  'palette.open': { label: 'Pide o busca', icon: 'search', shortcut: 'Ctrl K', surfaces: [] },
  /* La única entrada a los ajustes (Patterns/Settings): el atajo, «/ajustes» en Phantom y nada más. */
  'settings.open': { label: 'Ajustes', icon: 'settings', shortcut: 'G, A', surfaces: ['composer'] },
  /* Crear en el lienzo: las herramientas del dock, en este orden; «Nueva sesión» es la acción principal. */
  'canvas.terminal': { label: 'Terminal', icon: 'terminal', shortcut: 'T', surfaces: ['dock', 'composer'] },
  'canvas.browser': { label: 'Navegador', icon: 'browser', shortcut: 'B', surfaces: ['dock', 'composer'] },
  'canvas.note': { label: 'Nota', icon: 'note', shortcut: 'N', surfaces: ['dock', 'composer'] },
  'session.new': { label: 'Nueva sesión', icon: 'plus', shortcut: 'A', surfaces: ['dock', 'composer'] },

  'voice.toggle': { label: 'Hablar con Phantom', shortcut: 'V', surfaces: [] },

  'session.open': { label: 'Abrir', icon: 'external', surfaces: ['row-menu'], when: hasSession },
  'session.stop': { label: 'Detener', icon: 'stop', surfaces: ['row-menu'], when: running, autonomy: 'ask', tool: 'session.stop' },
  'session.resume': {
    label: 'Reanudar',
    icon: 'play',
    surfaces: ['row-menu'],
    when: (ctx) => hasSession(ctx) && !running(ctx),
  },
  'session.rename': { label: 'Renombrar', icon: 'edit', surfaces: ['row-menu'], when: hasSession },
  'session.archive': { label: 'Archivar', icon: 'trash', surfaces: ['row-menu'], tone: 'danger', when: hasSession, autonomy: 'ask', tool: 'session.archive' },

  /* Organizar: los verbos de Titi (ADR 0008). Sin superficie: los pinta Phantom como pasos, con su nivel. */
  'canvas.arrange': { label: 'Agrupar', icon: 'layers', surfaces: [], autonomy: 'suggest', tool: 'canvas arrange --zones' },
  'canvas.zone': { label: 'Marcar zona', icon: 'layers', surfaces: [], autonomy: 'auto', tool: 'canvas zone' },
  'canvas.hide': { label: 'Ocultar', icon: 'eye', surfaces: [], autonomy: 'auto', tool: 'canvas hide / show' },
  'comment.resolve': { label: 'Cerrar comentario', icon: 'check', surfaces: [], autonomy: 'auto', tool: 'canvas reply / resolve' },
  'comment.assign': { label: 'Encargar arreglo', icon: 'edit', surfaces: [], autonomy: 'ask', tool: 'canvas review' },
  'task.handoff': { label: 'Encargar', icon: 'external', surfaces: [], autonomy: 'ask', tool: 'agent handoff · phantom create / run' },
  'process.stop': { label: 'Cerrar', icon: 'stop', surfaces: [], autonomy: 'ask', tool: 'agent stop' },
  'branch.clean': { label: 'Quitar ramas integradas', icon: 'trash', surfaces: [], autonomy: 'auto', tool: 'branches clean' },
  'branch.integrate': { label: 'Integrar', icon: 'check', surfaces: [], autonomy: 'ask', tool: 'agent merge · branches integrate' },
} as const satisfies Record<string, CommandSpec>;

export type CommandId = keyof typeof COMMANDS;

export interface Command extends CommandSpec {
  id: CommandId;
}

/* Atajos sin conflicto, comprobado por el typecheck: dos comandos no comparten atajo y ningún atajo es el
   primer paso de una secuencia de otro (lo taparía). Si falla, el error nombra el comando en conflicto. */
type ShortcutOf<K extends CommandId> = (typeof COMMANDS)[K] extends { shortcut: infer S extends string } ? S : never;
type ClashesWith<K extends CommandId> = {
  [J in Exclude<CommandId, K>]: [ShortcutOf<K>] extends [never]
    ? never
    : [ShortcutOf<J>] extends [never]
      ? never
      : [ShortcutOf<J>] extends [ShortcutOf<K> | `${ShortcutOf<K>}, ${string}`]
      ? J
      : never;
}[Exclude<CommandId, K>];
type ShortcutClash = { [K in CommandId]: ClashesWith<K> }[CommandId];
const shortcutsAreUnique: [ShortcutClash] extends [never] ? true : { conflicto: ShortcutClash } = true;
void shortcutsAreUnique;

export const commandIds = Object.keys(COMMANDS) as CommandId[];

export const commandOf = (id: CommandId): Command => ({ id, ...(COMMANDS[id] as CommandSpec) });

/** El nivel de un comando: lo que Titi hace sin ti. */
export const autonomyOf = (id: CommandId): CommandAutonomy => (COMMANDS[id] as CommandSpec).autonomy ?? 'auto';

/** Titi no lo ejecuta sin tu sí (aplicar lo que sugiere, también). */
export const needsApproval = (id: CommandId) => autonomyOf(id) !== 'auto';

/** Los comandos de una superficie que valen en este momento, en el orden del registro. */
export function commandsFor(surface: CommandSurface, ctx: CommandContext = {}): Command[] {
  return commandIds.map(commandOf).filter((command) => command.surfaces.includes(surface) && (command.when?.(ctx) ?? true));
}

/* ---------- Atajos ---------- */

/** Una combinación: tecla en minúscula y modificadores. */
export interface Chord {
  key: string;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
}

const MODIFIERS = new Set(['ctrl', 'shift', 'alt', 'meta', 'cmd']);

/** Un signo («+», «?») ya dice si lleva Shift según el teclado: para él, Shift no cuenta. */
const isSymbol = (key: string) => key.length === 1 && !/[\p{L}\p{N}]/u.test(key);

/** «Ctrl K» → [{ key: 'k', ctrl }]; «G, N» → dos pasos. */
export function parseShortcut(shortcut: string): Chord[] {
  return shortcut.split(',').map((step) => {
    const parts = step.trim().split(/\s+/).map((part) => part.toLowerCase());
    const key = parts.filter((part) => !MODIFIERS.has(part)).at(-1) ?? '';
    return {
      key,
      ctrl: parts.includes('ctrl'),
      shift: parts.includes('shift') && !isSymbol(key),
      alt: parts.includes('alt'),
      meta: parts.includes('meta') || parts.includes('cmd'),
    };
  });
}

export const sameChord = (a: Chord, b: Chord) =>
  a.key === b.key && a.ctrl === b.ctrl && a.shift === b.shift && a.alt === b.alt && a.meta === b.meta;

/** Combinación de un evento de teclado. */
export function chordOf(event: KeyboardEvent): Chord {
  const key = event.key.toLowerCase();
  return {
    key,
    ctrl: event.ctrlKey,
    shift: event.shiftKey && !isSymbol(key),
    alt: event.altKey,
    meta: event.metaKey,
  };
}

export const hasModifier = (chord: Chord) => chord.ctrl || chord.alt || chord.meta;
