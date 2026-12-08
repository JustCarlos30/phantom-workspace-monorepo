/**
 * La preparación de la copia de trabajo de cada nodo (sesión o terminal), vista desde el renderer: qué nodos
 * están reservando su worktree o instalando dependencias, cuáles fallaron y cómo reintentar. Solo existe con el
 * host; la demo no tiene copias de trabajo.
 */
import type { SetupBridge } from '../../preload/worktree-setup';
import type { WorktreeSetupDocument, WorktreeSetupSnapshot } from '../../shared/worktree-setup';
import { plainError } from './layout';

export interface SetupSource {
  /** Los nodos con algo que enseñar. La misma lista mientras nada cambie (sirve a `useSyncExternalStore`). */
  documents(): readonly WorktreeSetupDocument[];
  subscribe(listener: () => void): () => void;
  retry(id: string): Promise<void>;
}

/** La fuente real, o `undefined` si el puente es anterior (no se simula nada). */
export function createSetupSource(bridge: SetupBridge | undefined): SetupSource | undefined {
  if (!bridge) return undefined;
  let docs: readonly WorktreeSetupDocument[] = [], revision = -1, off: (() => void) | undefined;
  const listeners = new Set<() => void>();
  const accept = (snapshot: WorktreeSetupSnapshot | null) => {
    if (!snapshot || snapshot.revision <= revision) return;
    revision = snapshot.revision; docs = snapshot.setups;
    for (const listener of listeners) listener();
  };
  return {
    documents: () => docs,
    subscribe(listener) {
      listeners.add(listener);
      // Se escucha al main solo mientras alguien mira; al volver, la foto pone al día lo que pasó entretanto.
      if (!off) { off = bridge.onUpdate(accept); void bridge.snapshot().then(accept).catch(() => {}); }
      return () => { listeners.delete(listener); if (listeners.size === 0) { off?.(); off = undefined; } };
    },
    retry: id => bridge.retry(id).catch((error: unknown) => Promise.reject(plainError(error))),
  };
}
