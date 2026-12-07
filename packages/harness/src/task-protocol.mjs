// Contrato de lectura compartido por MCP y desktop. Puro: no abre SQLite, archivos ni procesos.
// Los tipos de consumidores se infieren de estos esquemas, no de interfaces paralelas.
import { z } from 'zod';
import { TASK_STATUSES, TASK_LANES, BLOCK_CAUSES, RUN_STATUSES } from './task-vocabulary.mjs';
export { TASK_STATUSES, TASK_LANES, BLOCK_CAUSES, RUN_STATUSES, taskTokens } from './task-vocabulary.mjs';
export const TASK_READ_VERSION = 1;

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const text = z.string().min(1);
export const controllerSchema = z.enum(['alive', 'gone', 'reused', 'foreign', 'unknown']);
export const taskWaitingSchema = z.object({
  kind: z.enum(['5-hour', 'weekly', 'session', 'other']), resetsText: z.string().nullable(), resetsAt: z.string().nullable(), since: text,
});
export const taskDocumentSchema = z.object({
  readVersion: z.literal(TASK_READ_VERSION),
  id: text, kind: z.enum(['task', 'card']), status: z.enum(TASK_STATUSES), updatedAt: text,
  parentTaskId: text.optional(), reason: z.string().nullable().optional(), cause: z.enum(BLOCK_CAUSES).optional(),
  next: z.string().optional(), waiting: taskWaitingSchema.optional(), supersedes: text.optional(),
  contract: z.object({
    goal: text, lane: z.enum(TASK_LANES), model: text.optional(), scope: z.array(text), dependencies: z.array(text),
    checks: z.array(z.object({ name: text }).passthrough()),
    budget: z.object({ maxTokens: count.positive().optional() }).passthrough(),
  }).passthrough(),
  run: z.object({
    id: text, status: z.enum(RUN_STATUSES), tokensSpent: count.nullable().optional(),
    childTokens: z.record(z.string(), count.nullable()).optional(),
    evidence: z.array(z.object({ checks: z.array(z.object({ name: text, passed: z.boolean() }).passthrough()) }).passthrough()),
  }).passthrough().nullable(),
  controller: controllerSchema.nullable().optional(),
}).passthrough();

export const taskPageSchema = z.object({
  tasks: z.array(z.object({ id: text })), total: count, offset: count, truncated: z.boolean(),
});
export const taskPollSchema = z.object({
  events: z.array(z.object({ data: z.object({ taskId: text }) })), cursor: text,
  hasMore: z.boolean(), truncated: z.boolean(), nextPollMs: count,
});

/** @typedef {import('zod').infer<typeof taskDocumentSchema>} HarnessTaskDocument */
/** @typedef {typeof TASK_STATUSES[number]} TaskStatus */
/** @typedef {typeof TASK_LANES[number]} TaskLane */
/** @typedef {typeof BLOCK_CAUSES[number]} BlockCause */
/** @typedef {typeof RUN_STATUSES[number]} RunStatus */
/** @typedef {import('zod').infer<typeof taskWaitingSchema>} TaskWaiting */
/** @typedef {import('zod').infer<typeof controllerSchema>} TaskController */
