/**
 * Registro de comandos de la mesa: la única fuente de lo que se puede hacer. Cada comando se define una vez
 * (nombre, icono, atajo, dónde aparece y cuándo vale) y de aquí leen el dock, la paleta (Ctrl K), el menú de
 * las filas y los tooltips. Lo que hace cada comando lo pone quien monta la mesa (`CommandProvider`), no el
 * registro: así el registro es puro y los patrones solo emiten ids. Ver ADR 0007. Estado: alpha.
 *
 * Solo importa tipos: se puede leer y probar sin React ni DOM.
 */
import type { IconName } from '../../components/Icon/icons';
import type { MenuItemTone } from '../../components/Menu/Menu';
import type { StatusKey } from '../../components/Status/Status';

/** Dónde puede aparecer un comando. La paleta los lista todos los que valen; las demás, los suyos. */
export type CommandSurface = 'dock' | 'palette' | 'row-menu';

/** Agrupación en la paleta y en los menús. */
export type CommandGroup = 'crear' | 'ir' | 'sesion' | 'vista';

export const COMMAND_GROUP_LABEL: Record<CommandGroup, string> = {
  crear: 'Crear',
  ir: 'Ir a',
  sesion: 'Sesión',
  vista: 'Vista',
};

/** Lo que el comando necesita saber del momento para decidir si vale. */
export interface CommandContext {
  /** Sesión sobre la que se actúa (fila del menú, selección del lienzo). */
  session?: { id: string; status: StatusKey };
  /** Sesiones que te necesitan ahora. */
  pending?: number;
}

export interface CommandSpec {
  label: string;
  icon?: IconName;
  /**
   * Atajo en el formato de `Kbd`: teclas separadas por espacio dentro de una combinación («Ctrl K») y por
   * coma entre pasos de una secuencia («G, N»). Sin modificador, solo vale con el foco fuera de campos y
   * terminales.
   */
  shortcut?: string;
  group: CommandGroup;
  surfaces: readonly CommandSurface[];
  tone?: MenuItemTone;
  /** Sin él, vale siempre. */
  when?: (ctx: CommandContext) => boolean;
}

const running = (ctx: CommandContext) => ctx.session?.status === 'working' || ctx.session?.status === 'attention';
const hasSession = (ctx: CommandContext) => ctx.session != null;

/**
 * Los comandos. El orden aquí es el orden en la paleta y en los menús. Las herramientas de crear salen hoy
 * solo en la paleta; pasan al dock con la fase de herramientas.
 */
export const COMMANDS = {
  'palette.open': { label: 'Buscar', icon: 'search', shortcut: 'Ctrl K', group: 'ir', surfaces: ['dock'] },
  'inbox.next': {
    label: 'Ir a lo que te necesita',
    icon: 'inbox',
    shortcut: 'G, N',
    group: 'ir',
    surfaces: ['dock', 'palette'],
  },

  'session.new': { label: 'Nueva sesión', icon: 'plus', shortcut: 'A', group: 'crear', surfaces: ['dock', 'palette'] },
  'canvas.terminal': { label: 'Nueva terminal', icon: 'terminal', shortcut: 'T', group: 'crear', surfaces: ['palette'] },
  'canvas.browser': { label: 'Nuevo navegador', icon: 'browser', shortcut: 'B', group: 'crear', surfaces: ['palette'] },
  'canvas.note': { label: 'Nueva nota', icon: 'note', shortcut: 'N', group: 'crear', surfaces: ['palette'] },

  'session.open': { label: 'Abrir', icon: 'external', group: 'sesion', surfaces: ['row-menu'], when: hasSession },
  'session.stop': {
    label: 'Detener',
    icon: 'stop',
    group: 'sesion',
    surfaces: ['row-menu', 'palette'],
    when: (ctx) => running(ctx),
  },
  'session.resume': {
    label: 'Reanudar',
    icon: 'play',
    group: 'sesion',
    surfaces: ['row-menu', 'palette'],
    when: (ctx) => hasSession(ctx) && !running(ctx),
  },
  'session.rename': { label: 'Renombrar', icon: 'edit', group: 'sesion', surfaces: ['row-menu', 'palette'], when: hasSession },
  'session.archive': {
    label: 'Archivar',
    icon: 'trash',
    group: 'sesion',
    surfaces: ['row-menu', 'palette'],
    tone: 'danger',
    when: hasSession,
  },

  'view.zoom-in': { label: 'Acercar', icon: 'plus', shortcut: 'Ctrl =', group: 'vista', surfaces: ['palette'] },
  'view.zoom-out': { label: 'Alejar', icon: 'minus', shortcut: 'Ctrl -', group: 'vista', surfaces: ['palette'] },
  'view.fit': { label: 'Ajustar a la vista', shortcut: 'Shift 1', group: 'vista', surfaces: ['palette'] },
} as const satisfies Record<string, CommandSpec>;

export type CommandId = keyof typeof COMMANDS;

export interface Command extends CommandSpec {
  id: CommandId;
}

export const commandIds = Object.keys(COMMANDS) as CommandId[];

export const commandOf = (id: CommandId): Command => ({ id, ...(COMMANDS[id] as CommandSpec) });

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

/** «Ctrl K» → [{ key: 'k', ctrl }]; «G, N» → dos pasos. */
export function parseShortcut(shortcut: string): Chord[] {
  return shortcut.split(',').map((step) => {
    const parts = step.trim().split(/\s+/).map((part) => part.toLowerCase());
    const key = parts.filter((part) => !MODIFIERS.has(part)).at(-1) ?? '';
    return {
      key,
      ctrl: parts.includes('ctrl'),
      shift: parts.includes('shift'),
      alt: parts.includes('alt'),
      meta: parts.includes('meta') || parts.includes('cmd'),
    };
  });
}

/** Lo mínimo de un evento de teclado que hace falta para comparar. */
export interface KeyLike {
  key: string;
  code?: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/** Tecla del evento comparable con un `Chord`. Con Shift, «1» llega como «!»: se usa el código físico. */
function keyOf(event: KeyLike): string {
  const digit = event.code?.match(/^Digit(\d)$/)?.[1];
  if (digit) return digit;
  return event.key.toLowerCase();
}

export function matchesChord(event: KeyLike, chord: Chord): boolean {
  return (
    keyOf(event) === chord.key &&
    event.ctrlKey === chord.ctrl &&
    event.shiftKey === chord.shift &&
    event.altKey === chord.alt &&
    event.metaKey === chord.meta
  );
}

export const hasModifier = (chord: Chord) => chord.ctrl || chord.alt || chord.meta;

/** Pares de comandos con el mismo atajo que pueden valer a la vez. Debe quedar vacío. */
export function findShortcutConflicts(commands: readonly Command[] = commandIds.map(commandOf)): [CommandId, CommandId][] {
  const conflicts: [CommandId, CommandId][] = [];
  const withShortcut = commands.filter((command) => command.shortcut);
  const norm = (shortcut: string) =>
    parseShortcut(shortcut)
      .map((c) => `${c.ctrl ? 'c' : ''}${c.shift ? 's' : ''}${c.alt ? 'a' : ''}${c.meta ? 'm' : ''}+${c.key}`)
      .join(',');
  for (const [i, a] of withShortcut.entries()) {
    for (const b of withShortcut.slice(i + 1)) {
      const na = norm(a.shortcut!);
      const nb = norm(b.shortcut!);
      /* Igual, o uno es el comienzo de la secuencia del otro (el corto taparía al largo). */
      if (na === nb || nb.startsWith(`${na},`) || na.startsWith(`${nb},`)) conflicts.push([a.id, b.id]);
    }
  }
  return conflicts;
}
