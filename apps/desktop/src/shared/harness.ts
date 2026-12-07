import type { Provider } from '@ds/patterns/mesa';
import type { HarnessTaskDocument } from 'phantom-harness/task-protocol';

export type { HarnessTaskDocument };

/** Uso de proveedores (Codex: porcentaje de su ventana; Claude: avisos de límite observados). Sin dato, el campo falta. */
export type HarnessProviders = Provider[];
export type HarnessStatus =
  | { state: 'connecting' }
  | { state: 'connected'; version: string; workspace: string }
  | { state: 'off'; message: string };

/** Revisión de la réplica del main, no de SQLite. Cada mensaje cubre un lote atómico. */
export interface HarnessUpdate {
  protocol: 1;
  revision: number;
  status: HarnessStatus;
  tasks: HarnessTaskDocument[];
  replace: boolean;
}

/** Una sola réplica por proceso main. No contiene transporte ni datos de demostración. */
export function createHarnessState() {
  let revision = 0;
  let status: HarnessStatus = { state: 'connecting' };
  const tasks = new Map<string, HarnessTaskDocument>();
  const snapshot = (): HarnessUpdate => ({ protocol: 1, revision, status, tasks: [...tasks.values()], replace: true });
  return {
    snapshot,
    update(change: { status?: HarnessStatus; tasks?: HarnessTaskDocument[]; replace?: boolean }): HarnessUpdate {
      if (change.replace) tasks.clear();
      for (const task of change.tasks ?? []) tasks.set(task.id, task);
      status = change.status ?? status;
      return { protocol: 1, revision: ++revision, status, tasks: change.tasks ?? [], replace: change.replace ?? false };
    },
  };
}
