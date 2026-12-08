import { useCallback, useEffect, useMemo, useState } from 'react';
import { ContextSheet } from '@ds/patterns/context';
import type { ContextDocument, MemoryHistoryDocument, MemoryWriteResult } from '../../shared/context';
import { conflictNotice, toContextView } from '../data/context';
import type { MesaSource } from '../data';

/**
 * La hoja «Contexto». Con el host, enseña lo que el harness tiene del proyecto abierto: se lee al abrirla y el
 * historial de una memoria se pide al desplegarla. Una memoria vigente se puede corregir o retirar: la escritura
 * va con la revisión que se ve y, si otra sesión la cambió antes, se dice y se vuelve a leer. Sin esa fuente (la
 * demo), los datos de demo.
 */
export function ContextInspector({ source, isOpen, onClose, onOpenAgentSettings, fail }: {
  source: MesaSource; isOpen: boolean; onClose(): void; onOpenAgentSettings(): void; fail(error: unknown): void;
}) {
  const live = source.liveContext;
  const [document, setDocument] = useState<ContextDocument>();
  const [histories, setHistories] = useState<Record<string, MemoryHistoryDocument>>({});
  const [conflict, setConflict] = useState<{ title: string; text: string }>();
  useEffect(() => {
    if (!isOpen || !live) return;
    let on = true;
    setDocument(undefined); setHistories({}); setConflict(undefined);
    void live.read().then(value => { if (on) setDocument(value); }).catch(error => { if (on) { fail(error); onClose(); } });
    return () => { on = false; };
  }, [isOpen, live, onClose, fail]);
  const view = useMemo(() => document ? toContextView(document, histories) : undefined, [document, histories]);
  /** Tras escribir (o chocar), la lista se vuelve a leer: la hoja se monta de nuevo con lo que hay ahora. */
  const settle = useCallback(async (title: string, result: MemoryWriteResult) => {
    if (!live) return;
    const next = await live.read();
    setHistories({}); setConflict(result.ok ? undefined : conflictNotice(title, result.message)); setDocument(next);
  }, [live]);

  if (!live) return <ContextSheet data={source.context} isOpen={isOpen} onClose={onClose} onOpenAgentSettings={onOpenAgentSettings} />;
  if (!isOpen) return null;
  if (!view || !document) return <span role="status">Leyendo el contexto del proyecto…</span>;
  const problems = conflict ? { ...view.problems, memory: conflict } : view.problems;
  // Sin `onResolveProposal`, `onProposeDocument` ni ajustes de agentes: el harness no guarda propuestas y esos
  // controles aún no tienen a quién llamar. La hoja no los ofrece si no hay datos que los pidan.
  return <ContextSheet key={document.readAt} data={view.data} problems={problems} defaultProject={view.data.projects[0]?.id} isOpen onClose={onClose}
    onOpenMemory={record => {
      if (histories[record.id]) return;
      void live.history(record.id).then(value => setHistories(all => ({ ...all, [value.id]: value }))).catch(fail);
    }}
    {...(live.editMemory ? { onEditMemory: async (record, _project, change) => settle(record.title, await live.editMemory!({ id: record.id, revision: record.revision, ...change })) } : {})}
    {...(live.retireMemory ? { onRetireMemory: async (record, _project, reason) => settle(record.title, await live.retireMemory!({ id: record.id, revision: record.revision, reason })) } : {})}
  />;
}
