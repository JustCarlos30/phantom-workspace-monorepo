/** Tareas reales por el puente del main. El resto conserva su origen demo hasta conectar el host. */
import { taskTokens } from 'phantom-harness/task-vocabulary';
import type { CanvasTask } from '@ds/patterns/canvas';
import type { HarnessStatus, HarnessTaskDocument, HarnessUpdate } from '../../shared/harness';
import { createDemoSource } from './demo';
import type { MesaSource } from './source';

/** Documento validado en la frontera MCP → modelo de presentación, sin inventar estados ni mediciones. */
export function toCanvasTask(document: HarnessTaskDocument): CanvasTask {
  const { contract, run } = document;
  const verified = new Map(run?.evidence.at(-1)?.checks.map((check) => [check.name, check.passed]) ?? []);
  const lost = document.controller === 'gone' || document.controller === 'reused';
  const reason = lost ? 'Su controlador ya no existe: recupérala con `phantom recover`.' : document.reason;
  return {
    id: document.id, goal: contract.goal, kind: document.kind, lane: contract.lane, status: document.status,
    controller: document.controller,
    ...(document.parentTaskId ? { parentTaskId: document.parentTaskId } : {}),
    model: contract.model ?? '', scope: contract.scope, dependencies: contract.dependencies,
    checks: contract.checks.map(({ name }) => verified.has(name) ? { name, passed: verified.get(name) } : { name }),
    budget: { tokensSpent: taskTokens(run), maxTokens: contract.budget.maxTokens ?? null },
    ...(reason ? { reason } : {}), ...(document.cause ? { cause: document.cause } : {}),
    ...(document.next ? { next: document.next } : {}), ...(document.waiting ? { waiting: document.waiting } : {}),
    ...(document.supersedes ? { supersedes: document.supersedes } : {}), updatedAt: document.updatedAt,
  };
}

export const harnessLine = (status: HarnessStatus): string =>
  status.state === 'connected' ? `Harness ${status.version}` : status.state === 'off' ? 'Harness sin conexión' : 'Conectando con el harness…';

/** Réplica ordenada por la revisión del main: una foto reemplaza; un lote posterior actualiza. */
export function createTaskReplica() {
  let revision = -1;
  let status: HarnessStatus = { state: 'connecting' };
  const tasks = new Map<string, CanvasTask>();
  return {
    apply(update: HarnessUpdate): boolean {
      if (update.protocol !== 1) throw new Error('Versión IPC de tareas no soportada');
      if (update.revision <= revision) return false;
      if (!update.replace && update.revision !== revision + 1) throw new Error('Falta un lote de tareas del main');
      const translated = update.tasks.map(toCanvasTask); // Valida todo antes de mutar la colección.
      if (update.replace) tasks.clear();
      for (const task of translated) tasks.set(task.id, task);
      revision = update.revision; status = update.status;
      return true;
    },
    snapshot: () => ({ tasks: [...tasks.values()], status }),
  };
}

export function createHarnessSource(bridge: NonNullable<Window['phantom']>['harness'], options: { demoEvents?: boolean } = {}): MesaSource {
  const demo = createDemoSource();
  return {
    ...demo,
    workspace: { ...demo.workspace, tasks: [] },
    harness: { state: 'connecting' },
    connect(sink) {
      const leaveDemo = options.demoEvents === false ? () => {} : demo.connect(sink), replica = createTaskReplica();
      const pending: HarnessUpdate[] = [];
      let live = true, ready = false;
      const publish = () => {
        const snapshot = replica.snapshot();
        sink.tasks(snapshot.tasks); sink.harness(snapshot.status);
      };
      const fail = (error: unknown) => {
        if (live) sink.harness({ state: 'off', message: error instanceof Error ? error.message : String(error) });
      };
      const off = bridge.onUpdate((update) => {
        if (!live) return;
        if (!ready) { pending.push(update); return; }
        try { if (replica.apply(update)) publish(); } catch (error) { fail(error); }
      });
      void bridge.snapshot().then((snapshot) => {
        if (!live) return;
        if (!snapshot || !snapshot.replace) throw new Error('El main no devolvió una foto de tareas');
        replica.apply(snapshot);
        for (const update of pending) replica.apply(update);
        pending.length = 0; ready = true; publish();
      }).catch(fail);
      return () => { live = false; off(); leaveDemo(); };
    },
  };
}
