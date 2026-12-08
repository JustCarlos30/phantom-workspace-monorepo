import { useEffect, useMemo, useState } from 'react';
import { ContextSheet } from '@ds/patterns/context';
import type { ContextDocument, MemoryHistoryDocument } from '../../shared/context';
import { toContextView } from '../data/context';
import type { MesaSource } from '../data';

/**
 * La hoja «Contexto». Con el host, enseña lo que el harness tiene del proyecto abierto: se lee al abrirla, es de
 * solo lectura y el historial de una memoria se pide al desplegarla. Sin esa fuente (la demo), los datos de demo.
 */
export function ContextInspector({ source, isOpen, onClose, onOpenAgentSettings, fail }: {
  source: MesaSource; isOpen: boolean; onClose(): void; onOpenAgentSettings(): void; fail(error: unknown): void;
}) {
  const live = source.liveContext;
  const [document, setDocument] = useState<ContextDocument>();
  const [histories, setHistories] = useState<Record<string, MemoryHistoryDocument>>({});
  useEffect(() => {
    if (!isOpen || !live) return;
    let on = true;
    setDocument(undefined); setHistories({});
    void live.read().then(value => { if (on) setDocument(value); }).catch(error => { if (on) { fail(error); onClose(); } });
    return () => { on = false; };
  }, [isOpen, live, onClose, fail]);
  const view = useMemo(() => document ? toContextView(document, histories) : undefined, [document, histories]);

  if (!live) return <ContextSheet data={source.context} isOpen={isOpen} onClose={onClose} onOpenAgentSettings={onOpenAgentSettings} />;
  if (!isOpen) return null;
  if (!view || !document) return <span role="status">Leyendo el contexto del proyecto…</span>;
  // Sin `onResolveProposal`, `onProposeDocument` ni ajustes de agentes: el harness no guarda propuestas y esos
  // controles aún no tienen a quién llamar. La hoja no los ofrece si no hay datos que los pidan.
  return <ContextSheet key={document.readAt} data={view.data} problems={view.problems} defaultProject={view.data.projects[0]?.id} isOpen onClose={onClose}
    onOpenMemory={record => {
      if (histories[record.id]) return;
      void live.history(record.id).then(value => setHistories(all => ({ ...all, [value.id]: value }))).catch(fail);
    }}
  />;
}
