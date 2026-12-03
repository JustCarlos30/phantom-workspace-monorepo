import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  commandIds,
  commandOf,
  hasModifier,
  matchesChord,
  parseShortcut,
  type Chord,
  type CommandContext,
  type CommandId,
} from './commands';

/** Lo que hace cada comando. Lo pone quien monta la mesa; un comando sin manejador no se ofrece. */
export type CommandHandlers = Partial<Record<CommandId, (ctx: CommandContext) => void>>;

interface CommandsValue {
  /** Contexto vigente (lo que está seleccionado, cuántos te necesitan). */
  context: CommandContext;
  /** ¿Se puede ejecutar ahora? Tiene manejador y su `when` vale. */
  can: (id: CommandId, ctx?: CommandContext) => boolean;
  run: (id: CommandId, ctx?: CommandContext) => void;
}

const Commands = createContext<CommandsValue | null>(null);

/** Marca del subárbol que se queda con todo el teclado: la terminal. Dentro, la mesa no escucha atajos. */
export const KEYS_OWNER_ATTR = 'data-keys';

/** Tiempo para el segundo paso de una secuencia («G, N»). */
const SEQUENCE_WINDOW = 1000;

const sameChord = (a: Chord, b: Chord) =>
  a.key === b.key && a.ctrl === b.ctrl && a.shift === b.shift && a.alt === b.alt && a.meta === b.meta;

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select, [role="textbox"], [role="combobox"]'));

const ownedByOther = (target: EventTarget | null) =>
  target instanceof Element && target.closest(`[${KEYS_OWNER_ATTR}="terminal"]`) !== null;

export interface CommandProviderProps {
  handlers: CommandHandlers;
  context?: CommandContext;
  /** Escucha los atajos del registro. Apagado, los comandos solo se ejecutan desde la interfaz. */
  shortcuts?: boolean;
  children: ReactNode;
}

/**
 * Monta el registro de comandos en la mesa: une cada id con lo que hace y escucha sus atajos en un solo
 * sitio. Respeta la regla de que el teclado es de la terminal: dentro de `[data-keys="terminal"]` no
 * escucha nada, y los atajos sin modificador tampoco valen escribiendo en un campo.
 */
export function CommandProvider({ handlers, context = {}, shortcuts = true, children }: CommandProviderProps) {
  const latest = useRef({ handlers, context });
  latest.current = { handlers, context };

  const value = useMemo<CommandsValue>(() => {
    const can = (id: CommandId, ctx = context) => handlers[id] != null && (commandOf(id).when?.(ctx) ?? true);
    return {
      context,
      can,
      run: (id, ctx = context) => {
        if (can(id, ctx)) handlers[id]!(ctx);
      },
    };
  }, [handlers, context]);

  useEffect(() => {
    if (!shortcuts) return;
    const bound = commandIds
      .map((id) => ({ id, steps: commandOf(id).shortcut ? parseShortcut(commandOf(id).shortcut!) : [] }))
      .filter((entry) => entry.steps.length > 0);
    let pending: { first: Chord; at: number } | null = null;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat) return;
      if (ownedByOther(event.target)) return;
      const { handlers: h, context: ctx } = latest.current;
      const usable = (id: CommandId) => h[id] != null && (commandOf(id).when?.(ctx) ?? true);
      const inField = typing(event.target);
      const allowed = (chord: Chord) => hasModifier(chord) || !inField;

      const fire = (id: CommandId) => {
        event.preventDefault();
        pending = null;
        h[id]!(ctx);
      };

      /* Segundo paso de una secuencia. */
      if (pending && Date.now() - pending.at < SEQUENCE_WINDOW) {
        const first = pending.first;
        const hit = bound.find(
          (b) => b.steps.length === 2 && sameChord(b.steps[0]!, first) && matchesChord(event, b.steps[1]!) && usable(b.id),
        );
        pending = null;
        if (hit) return fire(hit.id);
      }
      pending = null;

      for (const b of bound) {
        const [first] = b.steps;
        if (!first || !allowed(first) || !matchesChord(event, first) || !usable(b.id)) continue;
        if (b.steps.length === 1) return fire(b.id);
        pending = { first, at: Date.now() };
        event.preventDefault();
        return;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcuts]);

  return <Commands.Provider value={value}>{children}</Commands.Provider>;
}

/** El registro montado, o `null` fuera de un `CommandProvider` (Storybook de una pieza suelta). */
export function useCommands() {
  return useContext(Commands);
}
