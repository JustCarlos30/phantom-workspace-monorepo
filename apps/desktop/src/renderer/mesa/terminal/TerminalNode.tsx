/**
 * El nodo de una terminal en el lienzo: el mismo `SessionNode` que una conversación (cabecera, estado y lo que
 * te pide en las tres bandas), con xterm en el cuerpo. xterm solo se monta cerca y a la vista; a media
 * distancia se enseñan las últimas líneas que guarda el host, y lejos, solo el estado.
 */
import { Button } from '@ds/components/Button';
import { IconButton } from '@ds/components/IconButton';
import { Menu } from '@ds/components/Menu';
import type { CanvasDetail } from '@ds/patterns/canvas';
import { SessionNode, type Session } from '@ds/patterns/session';
import { TerminalClosed } from '@ds/patterns/terminal';
import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { TerminalSource } from '../../data/terminal';
import type { TerminalDocument } from '../../../shared/terminal';
import { TerminalHost } from './TerminalHost';

const TAIL_LINES = 7;
const TAIL_EVERY_MS = 3000;

export interface TerminalNodeProps {
  session: Session;
  doc: TerminalDocument;
  detail: CanvasDetail;
  onscreen: boolean;
  selected: boolean;
  source: TerminalSource;
  /** Banda de preparación del worktree (instalación de dependencias), si la hay. */
  band?: ReactNode;
  onSelect(id: string): void;
  /** Vuela al nodo y lo selecciona. */
  onOpen(id: string): void;
  /** Quitar del lienzo pasando por la mesa, que pregunta si deja copia y rama en disco. Sin ella, directo al host. */
  onRemove?(id: string): void;
  fail(error: unknown): void;
}

/** Últimas líneas para la banda media: una lectura al entrar y otra cada pocos segundos mientras se ve. */
function useTail(source: TerminalSource, doc: TerminalDocument, watching: boolean): string[] {
  const [tail, setTail] = useState<string[]>([]);
  const readable = watching && doc.sessionId != null;
  const running = doc.process === 'running';
  useEffect(() => {
    if (!readable) return;
    let live = true;
    const read = () => void source.tail(doc.id, TAIL_LINES).then((lines) => { if (live) setTail(lines); }, () => {});
    read();
    const timer = running ? setInterval(read, TAIL_EVERY_MS) : undefined;
    return () => { live = false; clearInterval(timer); };
  }, [source, doc.id, doc.sessionId, readable, running, doc.screen]);
  return tail;
}

export const TerminalNode = memo(function TerminalNode({ session, doc, detail, onscreen, selected, source, band, onSelect, onOpen, onRemove, fail }: TerminalNodeProps) {
  const act = (work: Promise<unknown>) => void work.catch(fail);
  const tail = useTail(source, doc, detail === 'mid' && onscreen);
  const shown = useMemo<Session>(() => (session.terminal ? { ...session, terminal: { ...session.terminal, tail } } : session), [session, tail]);
  const running = doc.process === 'running';
  const near = detail === 'near';

  const items = [
    doc.viewClosed ? { id: 'show', label: 'Abrir la vista', icon: 'eye' as const } : { id: 'hide', label: 'Cerrar la vista (el proceso sigue)', icon: 'eye' as const },
    ...(running ? [{ id: 'stop', label: 'Terminar el proceso', icon: 'stop' as const }] : []),
    { id: 'remove', label: running ? 'Terminar y quitar del lienzo' : 'Quitar del lienzo', icon: 'trash' as const, tone: 'danger' as const },
  ];
  const onMenu = (key: string) => {
    if (key === 'show' || key === 'hide') act(source.configure(doc.id, { viewClosed: key === 'hide' }));
    else if (key === 'stop') act(source.stop(doc.id));
    else if (key === 'remove') onRemove ? onRemove(doc.id) : act(source.remove(doc.id));
  };

  /* xterm, solo cerca y a la vista. Con la vista cerrada no se monta nunca: el proceso sigue en el host. */
  const view = !near || !onscreen ? undefined : doc.viewClosed ? (
    <TerminalClosed
      text={running ? 'Vista cerrada. El proceso sigue en marcha en el host.' : 'Vista cerrada.'}
      action={
        <Button size="sm" variant="secondary" onPress={() => act(source.configure(doc.id, { viewClosed: false }))}>
          Abrir la vista
        </Button>
      }
    />
  ) : (
    <TerminalHost doc={doc} source={source} active={selected} fail={fail} />
  );

  return (
    <SessionNode
      session={shown}
      detail={detail}
      onscreen={onscreen}
      selected={selected}
      terminalView={view}
      band={band}
      data-terminal-node=""
      data-process={doc.process}
      onClick={() => onSelect(doc.id)}
      onPermission={(requestId, decision) => act(doc.permission?.id === requestId ? source.answerPermission(doc.id, requestId, decision) : Promise.reject(new Error('Ese permiso ya no está pendiente')))}
      onAction={(action) => {
        /* «Sí» y «No» contestan lo que la pantalla pregunta: confiar en la carpeta o un permiso del TUI. */
        if (action === 'allow') return act(source.answerScreen(doc.id, true));
        if (action === 'deny') return act(source.answerScreen(doc.id, false));
        if (action === 'retry') return act(source.restart(doc.id));
        onOpen(doc.id);
      }}
      actions={<Menu placement="bottom end" items={items} onAction={(key) => onMenu(String(key))} trigger={<IconButton icon="more" size="sm" aria-label={`Más acciones de ${doc.title}`} />} />}
    />
  );
});
