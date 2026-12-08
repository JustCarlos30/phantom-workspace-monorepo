/**
 * La hoja «Historial» con su lectura: pide el grafo al abrir, con «Actualizar» y al pedir más commits. El
 * detalle y el diff de cada commit los pide la hoja cuando se eligen. Solo lee.
 */
import { HistorySheet, type HistoryLoad, type SessionTitles } from '@ds/patterns/history';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { HistorySource } from '../../data';

interface HistoryPanelProps {
  source: HistorySource;
  isOpen: boolean;
  onClose: () => void;
  project: { id: string; name: string };
  /** Títulos de las sesiones abiertas, por id: nombran sus ramas. */
  sessions: SessionTitles;
  fail: (error: unknown) => void;
}

const STEP = 400;
/** Lo más que da el host en una lectura. */
const MOST = 2000;
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function HistoryPanel({ source, isOpen, onClose, project, sessions, fail }: HistoryPanelProps) {
  const [load, setLoad] = useState<HistoryLoad>({ state: 'loading' });
  const [limit, setLimit] = useState(STEP);
  const turn = useRef(0);

  const read = useCallback(async (count: number) => {
    const mine = ++turn.current;
    setLoad((now) => (now.state === 'ready' ? { ...now, refreshing: true } : { state: 'loading' }));
    try {
      const graph = await source.graph(count);
      if (mine === turn.current) setLoad({ state: 'ready', graph });
    } catch (error) {
      if (mine === turn.current) setLoad({ state: 'error', message: message(error) });
    }
  }, [source]);

  useEffect(() => {
    if (isOpen) void read(STEP);
    else turn.current++;
    setLimit(STEP);
    if (!isOpen) setLoad({ state: 'loading' });
  }, [isOpen, project.id, read]);

  if (!isOpen) return null;
  const openFile = source.openFile;
  return (
    <HistorySheet
      key={project.id}
      load={load}
      isOpen
      onClose={onClose}
      project={project}
      sessions={sessions}
      onRefresh={() => void read(limit)}
      onLoadMore={limit < MOST ? () => { const next = Math.min(MOST, limit + STEP); setLimit(next); void read(next); } : undefined}
      onCommit={source.commit}
      onDiff={source.diff}
      onOpenFile={openFile ? (path) => void openFile(path).catch(fail) : undefined}
    />
  );
}
