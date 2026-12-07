import { z } from 'zod';
import { taskDocumentSchema, RUN_STATUSES } from 'phantom-harness/task-protocol';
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
const record = taskDocumentSchema.extend({
  contractRevision: count, createdAt: z.string(), reason: maybeText,
  contract: taskDocumentSchema.shape.contract.extend({ model: z.string().optional().transform(value => value ?? 'No declarado'), checks: z.array(check), budget }).strip(),
  run: z.object({
    id: z.string(), status: z.enum(RUN_STATUSES), startedAt: z.string(), endedAt: maybeText, turns: count, tools: count,
    tokensSpent: count.nullable().optional(), childTokens: z.record(z.string(), count.nullable()).optional(), reason: maybeText,
    evidence: z.array(z.object({ stage: z.string().optional(), passed: z.boolean(), checks: z.array(result) })),
    judge: judge.optional(), result: z.object({ changed: z.array(z.string()).optional(), summary: z.string().optional() }).optional(),
  }).nullable(),
}).strip();

/** Proyección de lectura de la ficha, validada sin casts desde unknown ni contadores inventados. */
export function toTaskRecord(document: HarnessTaskDocument): TaskRecord {
  if (document.kind === 'card') throw new Error('La ficha de una card necesita cargar sus entregas hijas; este recorrido conecta tareas directas');
  const projected = record.parse(document);
  if (projected.run?.judge && !projected.run.judge.items.length) {
    projected.run.judge.items = projected.run.judge.verdicts.map(verdict => ({ id: verdict.id, text: verdict.id === 'goal' ? document.contract.goal : verdict.id }));
  }
  return projected;
}
