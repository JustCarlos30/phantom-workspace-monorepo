/**
 * Las terminales de la mesa, fuera de `Mesa.tsx`: el comando del dock (`canvas.terminal`) y quién pinta el nodo
 * de una sesión que es una terminal. Sin fuente de terminales (la demo, un preload anterior) no ofrece nada.
 */
import type { CanvasDetail } from '@ds/patterns/canvas';
import type { CommandHandlers } from '@ds/patterns/mesa';
import type { Session } from '@ds/patterns/session';
import { useCallback, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import type { TerminalSource } from '../../data/terminal';
import type { TerminalDocument } from '../../../shared/terminal';
import { TerminalNode } from './TerminalNode';

const NONE: readonly TerminalDocument[] = [];
const noSubscription = () => () => {};

export interface TerminalsView {
  /** `canvas.terminal`, solo si hay PTY detrás: el dock no ofrece lo que no puede hacer. */
  handlers: CommandHandlers;
  /** Pinta el nodo si la sesión es una terminal; `undefined` si no lo es. */
  render(session: Session, detail: CanvasDetail, onscreen: boolean, selected: boolean): ReactNode | undefined;
}

export interface TerminalsOptions {
  source: TerminalSource | undefined;
  /** La terminal recién creada: la mesa la añade, la selecciona y vuela a ella. */
  onCreated(session: Session): void;
  onSelect(id: string): void;
  onOpen(id: string): void;
  fail(error: unknown): void;
}

export function useTerminals({ source, onCreated, onSelect, onOpen, fail }: TerminalsOptions): TerminalsView {
  const docs = useSyncExternalStore(source?.subscribe ?? noSubscription, source?.documents ?? (() => NONE));
  const handlers = useMemo<CommandHandlers>(
    () => (source ? { 'canvas.terminal': () => void source.create().then(onCreated, fail) } : {}),
    [source, onCreated, fail],
  );
  const render = useCallback(
    (session: Session, detail: CanvasDetail, onscreen: boolean, selected: boolean) => {
      const doc = session.provider === 'terminal' ? docs.find((item) => item.id === session.id) : undefined;
      if (!source || !doc) return undefined;
      return <TerminalNode session={session} doc={doc} detail={detail} onscreen={onscreen} selected={selected} source={source} onSelect={onSelect} onOpen={onOpen} fail={fail} />;
    },
    [source, docs, onSelect, onOpen, fail],
  );
  return { handlers, render };
}
