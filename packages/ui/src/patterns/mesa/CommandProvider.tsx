import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  chordOf,
  commandIds,
  commandOf,
  hasModifier,
  parseShortcut,
  sameChord,
  setShortcutOverrides,
  type Chord,
  type CommandContext,
  type CommandId,
} from './commands';

/** Lo que hace cada comando. Lo pone quien monta la mesa; un comando sin manejador no se ofrece. */
export type CommandHandlers = Partial<Record<CommandId, (ctx: CommandContext) => void>>;

interface CommandsValue {
  /** ¿Se puede ejecutar ahora? Tiene manejador y su `when` vale. */
  can: (id: CommandId, ctx?: CommandContext) => boolean;
  run: (id: CommandId, ctx?: CommandContext) => void;
}

const Commands = createContext<CommandsValue | null>(null);

/** Tiempo para el segundo paso de una secuencia («G, N»). */
const SEQUENCE_WINDOW = 1000;

/** Atajos vigentes: los del registro con los reasignados encima. */
const bind = () =>
  commandIds
    .map((id) => ({ id, steps: parseShortcut(commandOf(id).shortcut ?? '') }))
    .filter((entry) => entry.steps[0]?.key);

const NO_OVERRIDES: Partial<Record<CommandId, string>> = {};

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select, [role="textbox"], [role="combobox"]'));

/** El teclado es de quien lo pide (la terminal, la hoja de revisión): dentro de su raíz, la mesa no escucha nada. */
const ownsKeys = (target: EventTarget | null) => target instanceof Element && target.closest('[data-keys]') !== null;

const usable = (handlers: CommandHandlers, id: CommandId, ctx: CommandContext) =>
  handlers[id] != null && (commandOf(id).when?.(ctx) ?? true);

export interface CommandProviderProps {
  handlers: CommandHandlers;
  /**
   * Atajos reasignados (Ajustes → Atajos): id del comando → combinación. Sustituyen al del registro en el
   * teclado y en lo que pintan los instrumentos (`commandOf(id).shortcut`). Quien los pasa responde de que
   * no choquen (`validShortcutOverrides`); si dos coinciden, gana el primero del registro.
   */
  shortcuts?: Partial<Record<CommandId, string>>;
  children: ReactNode;
}

/**
 * Monta el registro de comandos en la mesa: une cada id con lo que hace y escucha sus atajos en un solo
 * sitio. Dentro de una raíz con `data-keys` (la terminal, la hoja de revisión) no escucha nada, y los atajos
 * sin modificador no valen escribiendo en un campo.
 */
export function CommandProvider({ handlers, shortcuts = NO_OVERRIDES, children }: CommandProviderProps) {
  const latest = useRef(handlers);
  latest.current = handlers;

  /* Antes de pintar a los hijos: así `commandOf` ya devuelve el atajo vigente en este mismo render. */
  setShortcutOverrides(shortcuts);
  const bound = useMemo(bind, [shortcuts]);
  const boundRef = useRef(bound);
  boundRef.current = bound;

  /*
   * El valor cambia con los atajos (quien pinta uno se vuelve a pintar) y con qué comandos tienen manejador (lo
   * que decide `can`), no con cada objeto `handlers` nuevo: los manejadores se leen al momento. Este contexto
   * envuelve la mesa entera y cada cambio suyo obliga a React a recorrer todo el árbol buscando quién lo lee.
   */
  const available = Object.keys(handlers).filter((id) => handlers[id as CommandId] != null).sort().join(' ');
  const value = useMemo<CommandsValue>(
    () => ({
      can: (id, ctx = {}) => usable(latest.current, id, ctx),
      run: (id, ctx = {}) => {
        if (usable(latest.current, id, ctx)) latest.current[id]!(ctx);
      },
    }),
    [available, bound],
  );

  useEffect(() => {
    let pending: { first: Chord; at: number } | null = null;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || ownsKeys(event.target)) return;
      const chord = chordOf(event);
      const h = latest.current;
      const BOUND = boundRef.current;
      const fire = (id: CommandId) => {
        event.preventDefault();
        h[id]!({});
      };

      /* Segundo paso de una secuencia. */
      const first = pending && Date.now() - pending.at < SEQUENCE_WINDOW ? pending.first : null;
      pending = null;
      if (first) {
        const hit = BOUND.find(
          (b) => b.steps.length === 2 && sameChord(b.steps[0]!, first) && sameChord(b.steps[1]!, chord) && usable(h, b.id, {}),
        );
        if (hit) return fire(hit.id);
      }

      if (!hasModifier(chord) && typing(event.target)) return;
      const hit = BOUND.find((b) => sameChord(b.steps[0]!, chord) && usable(h, b.id, {}));
      if (!hit) return;
      if (hit.steps.length === 1) return fire(hit.id);
      pending = { first: chord, at: Date.now() };
      event.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return <Commands.Provider value={value}>{children}</Commands.Provider>;
}

/** El registro montado, o `null` fuera de un `CommandProvider` (Storybook de una pieza suelta). */
export function useCommands() {
  return useContext(Commands);
}

/**
 * Cómo ejecuta un instrumento sus comandos: con su callback si lo tiene; si no, en el registro montado.
 * Devuelve `undefined` cuando no hay ninguno de los dos.
 */
export function useRunCommand(onCommand?: (id: CommandId) => void) {
  const commands = useCommands();
  if (onCommand) return onCommand;
  return commands ? (id: CommandId) => commands.run(id) : undefined;
}
