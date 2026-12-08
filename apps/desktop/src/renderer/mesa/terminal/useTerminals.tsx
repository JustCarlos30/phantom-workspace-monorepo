/**
 * Las terminales de la mesa, fuera de `Mesa.tsx`: el comando del dock (`canvas.terminal`) y quién pinta el nodo
 * de una sesión que es una terminal. Sin fuente de terminales (la demo, un preload anterior) no ofrece nada.
 */
import type { CanvasDetail } from '@ds/patterns/canvas';
import type { CommandHandlers } from '@ds/patterns/mesa';
import type { Session } from '@ds/patterns/session';
import { useCallback, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import type { TerminalSource } from '../../data/terminal';
import type { SessionPlace } from '../../../shared/layout';
import { TERMINAL_BOX, type TerminalDocument } from '../../../shared/terminal';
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
  /** Hueco libre del espacio en pantalla para una caja de ese tamaño. Sin layout guardado, el host decide. */
  spot?(size: { width: number; height: number }): SessionPlace | undefined;
  /** La banda de preparación del worktree del nodo (`../setup`), si tiene algo que enseñar. */
  band?(id: string): ReactNode;
  /** La terminal recién creada: la mesa la añade, la selecciona y vuela a ella. */
  onCreated(session: Session): void;
  onSelect(id: string): void;
  onOpen(id: string): void;
  /** Quitar una terminal del lienzo: la mesa pregunta antes si deja copia y rama en disco. */
  onRemove?(id: string): void;
  fail(error: unknown): void;
}

export function useTerminals({ source, spot, band, onCreated, onSelect, onOpen, onRemove, fail }: TerminalsOptions): TerminalsView {
  const docs = useSyncExternalStore(source?.subscribe ?? noSubscription, source?.documents ?? (() => NONE));
  const handlers = useMemo<CommandHandlers>(
    () => (source ? { 'canvas.terminal': () => void source.create(undefined, spot?.(TERMINAL_BOX)).then(onCreated, fail) } : {}),
    [source, spot, onCreated, fail],
  );
  const render = useCallback(
    (session: Session, detail: CanvasDetail, onscreen: boolean, selected: boolean) => {
      const doc = session.provider === 'terminal' ? docs.find((item) => item.id === session.id) : undefined;
      if (!source || !doc) return undefined;
      return <TerminalNode session={session} doc={doc} band={band?.(session.id)} detail={detail} onscreen={onscreen} selected={selected} source={source} onSelect={onSelect} onOpen={onOpen} onRemove={onRemove} fail={fail} />;
    },
    [source, docs, band, onSelect, onOpen, onRemove, fail],
  );
  return { handlers, render };
}
