import { useEffect, useState } from 'react';
import { Button } from '@ds/components/Button';
import { ConfirmDialog, Dialog } from '@ds/components/Dialog';
import { IconButton } from '@ds/components/IconButton';
import { TextField } from '@ds/components/TextField';
import { Tooltip } from '@ds/components/Tooltip';
import { TaskSheet, type TaskRecord } from '@ds/patterns/task';
import type { CanvasTask } from '@ds/patterns/canvas';
import type { Review } from '@ds/patterns/review';
import type { MesaSource } from '../data';
import { amendReasonProblem, type TaskActionChoice, type TaskActionOffer } from '../../shared/task-actions';

/** Cuánto espera un botón el cambio de estado antes de volver a ofrecerse. */
const PENDING_MS = 20_000;

/**
 * La ficha de una tarea o card del harness y lo que puede pedirse sobre ella. Las acciones las decide el main con
 * el documento completo (`shared/task-actions.ts`); aquí se pintan, se confirman las destructivas y se envían. El
 * estado nuevo no se deduce de la respuesta: llega por el feed de tareas y la ficha se relee.
 */
export function TaskInspector({ task, source, close, review, fail }: {
  task: CanvasTask; source: MesaSource; close(): void; review(value: Review): void; fail(error: unknown): void;
}) {
  const [record, setRecord] = useState<TaskRecord>();
  const [offer, setOffer] = useState<TaskActionOffer>();
  const [pending, setPending] = useState<TaskActionChoice['action']>();
  const [asking, setAsking] = useState<TaskActionChoice>();
  const [reason, setReason] = useState('');
  useEffect(() => {
    let live = true;
    void source.task?.(task.id).then(value => { if (live) setRecord(value); }).catch(error => { if (live) { fail(error); close(); } });
    // Sin acciones no hay ficha rota: se pinta la lectura y se dice el fallo.
    void (source.taskActions?.(task.id) ?? Promise.resolve<TaskActionOffer>({ choices: [] })).then(value => { if (live) setOffer(value); }).catch(error => { if (live) { setOffer({ choices: [] }); fail(error); } });
    setPending(undefined);
    return () => { live = false; };
  }, [task, source, close, fail]);
  if (!record || record.id !== task.id) return <span role="status">Cargando ficha de tarea…</span>;

  const send = async (choice: TaskActionChoice, why?: string) => {
    setPending(choice.action);
    try {
      await source.taskAction?.(task.id, choice.action, why);
      // El host aceptó la orden; el estado nuevo llega por el feed y suelta el botón. Si el controlador no cambia
      // nada (ya estaba recuperada, falló al arrancar), el botón no se queda esperando para siempre.
      setTimeout(() => setPending(current => current === choice.action ? undefined : current), PENDING_MS);
    } catch (error) { setPending(undefined); fail(error); }
  };
  const press = (choice: TaskActionChoice) => {
    if (choice.confirm || choice.needsReason) { setReason(''); setAsking(choice); }
    else void send(choice);
  };
  const choices = source.taskAction ? offer?.choices ?? [] : [];
  const problem = asking?.needsReason ? amendReasonProblem(reason) : undefined;
  const actions = choices.length || offer?.note ? <>
    {offer?.note ? <Tooltip content={offer.note}><IconButton icon="info" size="sm" aria-label={offer.note} /></Tooltip> : null}
    {/* La que pide el `next` va al final, junto a Exportar; las demás, antes y discretas. */}
    {[...choices].sort((a, b) => Number(a.primary) - Number(b.primary)).map(choice => (
      <Tooltip key={choice.action} content={choice.why}>
        <Button size="sm" variant={choice.primary ? 'secondary' : 'ghost'} isDisabled={pending !== undefined} aria-description={choice.why} onPress={() => press(choice)}>
          {pending === choice.action ? 'Esperando al controlador…' : choice.label}
        </Button>
      </Tooltip>
    ))}
  </> : undefined;

  return <>
    <TaskSheet task={record} isOpen onClose={close} actions={actions}
      onOpenReview={record.run?.evidence.length && source.reviewTask ? () => {
        void source.reviewTask!(task.id).then(value => { close(); review(value); }).catch(fail);
      } : undefined}
    />
    {asking?.confirm ? <ConfirmDialog isOpen tone="danger" title={`${asking.label}: ${record.contract.goal}`} description={asking.confirm}
      confirmLabel={asking.label} cancelLabel="Volver" onOpenChange={open => { if (!open) setAsking(undefined); }}
      onConfirm={() => { void send(asking); }} /> : null}
    {asking?.needsReason ? <Dialog isOpen size="sm" title={asking.label} description={asking.why} onOpenChange={open => { if (!open) setAsking(undefined); }}
      actions={dismiss => <>
        <Button variant="ghost" onPress={dismiss}>Volver</Button>
        <Button variant="primary" isDisabled={Boolean(problem)} onPress={() => { void send(asking, reason.trim()); dismiss(); }}>{asking.label}</Button>
      </>}>
      <TextField label="Motivo" description={problem ?? 'Queda en el historial del presupuesto de la tarea.'} value={reason} onChange={setReason} autoFocus maxLength={300} />
    </Dialog> : null}
  </>;
}
