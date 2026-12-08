import { z } from 'zod';
import { taskDocumentSchema, RUN_STATUSES, TASK_STATUSES } from 'phantom-harness/task-protocol';
import type { HarnessTaskDocument } from '../shared/harness';
import type { TaskRecord } from '@ds/patterns/task';
const count = z.number().int().nonnegative();
const maybeText = z.string().nullable().optional().transform(value => value ?? undefined);
const check = z.object({ name: z.string(), kind: z.string(), argv: z.array(z.string()), timeoutMs: count, minPassedTests: count.optional(), minNewPassedTests: count.optional() });
const budget = z.object({ timeoutMs: count, maxTurns: count, maxTools: count, maxRepairs: count, maxTokens: count.optional() });
const result = z.object({
  name: z.string(), passed: z.boolean(), exitCode: z.number().nullable(), error: z.string().nullable(), durationMs: count,
  tests: z.object({ counts: z.object({ tests: count, passed: count, failed: count, cancelled: count, skipped: count, todo: count }).optional() }).nullable(),
});
const judge = z.object({ passed: z.boolean(), model: z.string(), summary: z.string().optional(),
  items: z.array(z.object({ id: z.string(), text: z.string() })).default([]),
  verdicts: z.array(z.object({ id: z.string(), status: z.enum(['met', 'unmet', 'unverifiable']), evidence: z.string() })),
});
const model = z.string().optional().transform(value => value ?? 'No declarado');
/** El plan de una card: el contrato de cada entrega hija, tal como se aprobó. */
const coordination = z.object({
  maxConcurrency: count,
  children: z.array(z.object({ key: z.string(), goal: z.string(), scope: z.array(z.string()), checks: z.array(check), dependencies: z.array(z.string()).default([]), model, budget })),
});
const phase = z.object({ name: z.string(), startMs: z.number().nonnegative(), endMs: z.number().nonnegative().optional(), durationMs: z.number().nonnegative().optional(), status: z.string() });
const childState = z.object({ key: z.string(), taskId: z.string().nullable(), status: z.enum([...TASK_STATUSES, 'pending', 'failed', 'skipped']), reason: z.string().nullable(), runId: z.string().nullable() });
const link = z.object({ key: z.string(), taskId: z.string(), runId: z.string() });
const record = taskDocumentSchema.extend({
  contractRevision: count, createdAt: z.string(), reason: maybeText, childKey: z.string().optional(),
  contract: taskDocumentSchema.shape.contract.extend({ model, checks: z.array(check), budget, coordination: coordination.optional() }).strip(),
  run: z.object({
    id: z.string(), status: z.enum(RUN_STATUSES), startedAt: z.string(), endedAt: maybeText, turns: count, tools: count,
    tokensSpent: count.nullable().optional(), childTokens: z.record(z.string(), count.nullable()).optional(), reason: maybeText,
    timings: z.object({ mode: z.string().optional(), phases: z.array(phase), totalMs: z.number().nonnegative() }).optional(),
    evidence: z.array(z.object({ stage: z.string().optional(), passed: z.boolean(), checks: z.array(result) })),
    judge: judge.optional(),
    result: z.object({ changed: z.array(z.string()).optional(), summary: z.string().optional(), childStates: z.array(childState).optional(), children: z.array(link).optional() }).optional(),
    children: z.array(link).optional(),
  }).nullable(),
}).strip();

function project(document: HarnessTaskDocument) {
  const projected = record.parse(document);
  if (projected.run?.judge && !projected.run.judge.items.length) {
    projected.run.judge.items = projected.run.judge.verdicts.map(verdict => ({ id: verdict.id, text: verdict.id === 'goal' ? document.contract.goal : verdict.id }));
  }
  return projected;
}

/**
 * Las entregas hijas de una card, en el orden de su plan. Mandan los vínculos del último intento de la card
 * (`run.children`); sin intento, las tareas que la nombran como padre. Un hijo que no está en la colección leída
 * no se inventa: la ficha enseña los que hay.
 */
export function cardChildren(card: HarnessTaskDocument, all: readonly HarnessTaskDocument[]): HarnessTaskDocument[] {
  const run = card.run as (HarnessTaskDocument['run'] & { children?: { taskId?: unknown }[] }) | null;
  const linked = Array.isArray(run?.children) ? new Set(run.children.map(item => item.taskId)) : null;
  const children = all.filter(task => task.parentTaskId === card.id && (!linked?.size || linked.has(task.id)));
  const plan = (card.contract as { coordination?: { children?: { key?: unknown }[] } }).coordination?.children?.map(child => child.key) ?? [];
  const at = (task: HarnessTaskDocument) => { const index = plan.indexOf((task as { childKey?: unknown }).childKey); return index < 0 ? plan.length : index; };
  return children.sort((a, b) => at(a) - at(b) || a.id.localeCompare(b.id));
}

/**
 * Proyección de lectura de la ficha, validada sin casts desde unknown ni contadores inventados. Una card lleva la
 * ficha de cada entrega hija, sacada de la misma colección que el lienzo (`all`).
 */
export function toTaskRecord(document: HarnessTaskDocument, all: readonly HarnessTaskDocument[] = []): TaskRecord {
  const projected = project(document);
  if (document.kind !== 'card') return projected;
  return { ...projected, children: cardChildren(document, all).map(project) };
}
