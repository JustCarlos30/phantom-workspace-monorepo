import { useEffect, useState } from 'react';
import { Button } from '@ds/components/Button';
import { TaskSheet, type TaskRecord } from '@ds/patterns/task';
import type { CanvasTask } from '@ds/patterns/canvas';
import type { Review } from '@ds/patterns/review';
import type { MesaSource } from '../data';

export function TaskInspector({ task, source, close, review, fail }: {
  task: CanvasTask; source: MesaSource; close(): void; review(value: Review): void; fail(error: unknown): void;
}) {
  const [record, setRecord] = useState<TaskRecord>();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let live = true;
    void source.task?.(task.id).then(value => { if (live) setRecord(value); }).catch(error => { if (live) { fail(error); close(); } });
    setPending(false);
    return () => { live = false; };
  }, [task, source, close, fail]);
  if (!record || record.id !== task.id) return <span role="status">Cargando ficha de tarea…</span>;
  const run = async () => {
    setPending(true);
    try { await source.runTask?.(task.id); }
    catch (error) { setPending(false); fail(error); }
  };
  return <TaskSheet task={record} isOpen onClose={close}
    actions={source.runTask && ['ready', 'blocked'].includes(record.status) && record.contract.lane !== 'live' ?
      <Button size="sm" isDisabled={pending} onPress={() => { void run(); }}>{pending ? 'Esperando al controlador…' : 'Ejecutar tarea'}</Button> : undefined}
    onOpenReview={record.run?.evidence.length && source.reviewTask ? () => {
      void source.reviewTask!(task.id).then(value => { close(); review(value); }).catch(fail);
    } : undefined}
  />;
}
