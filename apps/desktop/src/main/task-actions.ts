import { z } from 'zod';
import type { HarnessTaskDocument } from '../shared/harness';
import { TASK_ACTIONS, amendReasonProblem, offerTaskActions, type TaskAction } from '../shared/task-actions';

/** Lo que el renderer puede pedir: una acción conocida y, solo para ampliar, su motivo. */
export const taskActionSchema = z.object({ action: z.enum(TASK_ACTIONS), reason: z.string().max(300).optional() }).strict();
export type TaskActionRequest = z.infer<typeof taskActionSchema>;

/**
 * La orden que va a `phantom.control` del host. Solo pasa una acción que la tarea ofrece ahora: el renderer no
 * elige el método ni añade campos, y el host y el harness conservan política, presupuesto y dueño del controlador.
 */
export function taskControlPayload(document: HarnessTaskDocument, input: unknown): { id: string; action: TaskAction; reason?: string } {
  const request = taskActionSchema.parse(input);
  const choice = offerTaskActions(document).choices.find(item => item.action === request.action);
  if (!choice) throw new Error('La tarea no admite esa acción en su estado actual');
  if (choice.needsReason) {
    const problem = amendReasonProblem(request.reason ?? '');
    if (problem) throw new Error(problem);
    return { id: document.id, action: request.action, reason: request.reason!.trim() };
  }
  if (request.reason !== undefined) throw new Error('Esa acción no lleva motivo');
  return { id: document.id, action: request.action };
}
