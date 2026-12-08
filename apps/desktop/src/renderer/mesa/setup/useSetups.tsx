/**
 * La banda de preparación de la copia de trabajo, fuera de `Mesa.tsx`: qué nodo la lleva y qué hace su
 * «Reintentar». Sin fuente (la demo, un preload anterior) no pinta nada.
 */
import { SetupBand } from '@ds/patterns/session';
import { useCallback, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { SetupSource } from '../../data/worktree-setup';
import type { WorktreeSetupDocument } from '../../../shared/worktree-setup';

const NONE: readonly WorktreeSetupDocument[] = [];
const noSubscription = () => () => {};

export interface SetupsView {
  /** La banda del nodo `id` (sesión o terminal), o `undefined` si su copia está lista. */
  band(id: string): ReactNode;
}

export function useSetups({ source, fail }: { source: SetupSource | undefined; fail(error: unknown): void }): SetupsView {
  const docs = useSyncExternalStore(source?.subscribe ?? noSubscription, source?.documents ?? (() => NONE));
  const [retrying, setRetrying] = useState<ReadonlySet<string>>(new Set());
  const retry = useCallback(
    (id: string) => {
      if (!source) return;
      setRetrying((current) => new Set(current).add(id));
      void source.retry(id).catch(fail).finally(() => setRetrying((current) => { const next = new Set(current); next.delete(id); return next; }));
    },
    [source, fail],
  );
  const band = useCallback(
    (id: string): ReactNode => {
      const doc = docs.find((item) => item.id === id);
      if (!doc) return undefined;
      return <SetupBand state={doc.state} stage={doc.stage} detail={doc.state === 'failed' ? doc.error : doc.output} onRetry={() => retry(id)} retrying={retrying.has(id)} />;
    },
    [docs, retry, retrying],
  );
  return { band };
}
