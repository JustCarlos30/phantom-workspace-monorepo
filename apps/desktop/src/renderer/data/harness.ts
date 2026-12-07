/**
 * La fuente con harness, paso uno: las tareas del lienzo salen del harness real (por el main, ver
 * `../../main/harness.ts`) y se actualizan en vivo. Sesiones, revisión, Phantom y ajustes siguen en la demo
 * hasta que tengan su propio origen: el harness no los conoce (ver `./source.ts`).
 */
import type { CanvasCheck, CanvasTask } from '@ds/patterns/canvas';
import { BLOCK_CAUSES, TASK_STATUSES, type BlockCause, type TaskLane, type TaskStatus, type TaskWaiting } from '@ds/patterns/task';
import type { HarnessStatus, HarnessTaskDocument } from '../../preload/index';
import { createDemoSource } from './demo';
import type { MesaSource } from './source';

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {});
const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
const number = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

const LANES: readonly TaskLane[] = ['inspect', 'direct', 'coordinated', 'live'];
/** Un controlador que ya no existe: la tarea sigue `running` en el registro hasta `phantom recover`. */
const LOST_CONTROLLER = new Set(['gone', 'reused']);

/** `tasks show detail:full` → tarea del lienzo. Mismos nombres que el harness; lo que falta queda vacío. */
export function toCanvasTask(document: HarnessTaskDocument): CanvasTask {
  const contract = object(document['contract']);
  const run = object(document['run']);
  const status = TASK_STATUSES.includes(document['status'] as TaskStatus) ? (document['status'] as TaskStatus) : 'blocked';
  const lane = LANES.includes(contract['lane'] as TaskLane) ? (contract['lane'] as TaskLane) : 'direct';
  const evidence = Array.isArray(run['evidence']) ? run['evidence'] : [];
  const verified = new Map(
    (Array.isArray(object(evidence.at(-1))['checks']) ? (object(evidence.at(-1))['checks'] as unknown[]) : [])
      .map(object)
      .filter((check) => typeof check['name'] === 'string')
      .map((check) => [check['name'] as string, check['passed'] === true] as const),
  );
  const checks: CanvasCheck[] = (Array.isArray(contract['checks']) ? contract['checks'] : [])
    .map(object)
    .filter((check) => typeof check['name'] === 'string')
    .map((check) => {
      const name = check['name'] as string;
      return verified.has(name) ? { name, passed: verified.get(name) } : { name };
    });
  const childTokens = Object.values(object(run['childTokens'])).reduce<number>((sum, value) => sum + (number(value) ?? 0), 0);
  const tokensSpent = number(run['tokensSpent']) ?? childTokens;
  const cause = BLOCK_CAUSES.includes(document['cause'] as BlockCause) ? (document['cause'] as BlockCause) : undefined;
  const lost = LOST_CONTROLLER.has(String(document['controller']));
  const reason = lost ? 'Su controlador ya no existe: recupérala con `phantom recover`.' : text(document['reason']);
  const waiting = document['waiting'] && typeof document['waiting'] === 'object' ? (document['waiting'] as TaskWaiting) : undefined;
  return {
    id: document.id,
    goal: text(contract['goal']) ?? document.id,
    kind: document['kind'] === 'card' ? 'card' : 'task',
    ...(text(document['parentTaskId']) ? { parentTaskId: text(document['parentTaskId']) } : {}),
    lane,
    status,
    model: text(contract['model']) ?? '',
    scope: strings(contract['scope']),
    checks,
    budget: { tokensSpent, maxTokens: number(object(contract['budget'])['maxTokens']) ?? 0 },
    dependencies: strings(contract['dependencies']),
    ...(reason ? { reason } : {}),
    ...(cause ? { cause } : {}),
    ...(text(document['next']) ? { next: text(document['next']) } : {}),
    ...(waiting ? { waiting } : {}),
    ...(text(document['supersedes']) ? { supersedes: text(document['supersedes']) } : {}),
    updatedAt: text(document['updatedAt']) ?? new Date(0).toISOString(),
  };
}

/** Texto corto del estado de la conexión, para el pie de Phantom. */
export const harnessLine = (status: HarnessStatus): string =>
  status.state === 'connected' ? `Harness ${status.version}` : status.state === 'off' ? 'Harness apagado' : 'Conectando con el harness…';

export function createHarnessSource(bridge: NonNullable<Window['phantom']>['harness']): MesaSource {
  const demo = createDemoSource();
  return {
    ...demo,
    workspace: { ...demo.workspace, tasks: [] },
    harness: { state: 'connecting' },
    connect(sink) {
      const leaveDemo = demo.connect(sink);
      const tasks = new Map<string, CanvasTask>();
      const publish = () => sink.tasks([...tasks.values()]);
      let live = true;
      const offStatus = bridge.onStatus((status) => sink.harness(status));
      const offTask = bridge.onTask((document) => {
        tasks.set(document.id, toCanvasTask(document));
        publish();
      });
      void bridge.snapshot().then((snapshot) => {
        if (!live || !snapshot) return;
        for (const document of snapshot.tasks) if (!tasks.has(document.id)) tasks.set(document.id, toCanvasTask(document));
        publish();
        sink.harness(snapshot.status);
      });
      return () => {
        live = false;
        offStatus();
        offTask();
        leaveDemo();
      };
    },
  };
}
