/**
 * Lectura del contexto del proyecto abierto por el MCP HTTP del harness: memoria (`memory_query`), documentos con
 * `sources:` (`docs`) y skills (`skills_resolve`). Las únicas escrituras son corregir y retirar una memoria
 * (`memory_edit`, `memory_retire`), siempre con la revisión que se leyó y un motivo. Cada respuesta se valida
 * antes de salir del main; el renderer no carga Zod ni conoce el token.
 */
import { z } from 'zod';
import type { ContextDocument, ContextSection, DocDriftDocument, MemoryDocument, MemoryEditRequest, MemoryHistoryDocument, MemoryRetireRequest, MemoryWriteResult, SkillDocument } from '../shared/context';
import type { ProjectDocument } from '../shared/workspace';
import { location } from './harness';
import { McpSession } from './mcp-session';

const text = z.string().min(1);
const count = z.number().int().nonnegative();
const memorySchema = z.object({
  id: text, key: text, kind: z.enum(['rule', 'decision', 'fact', 'hypothesis']), title: text, body: z.string(), scope: text,
  space: z.enum(['project', 'workspace']), revision: count.positive(), state: z.enum(['active', 'retired']),
  validity: z.object({ status: z.enum(['current', 'stale', 'retired']), changedEvidence: z.array(z.object({ path: text, reason: z.string() })).optional() }),
  evidence: z.array(z.object({ path: text, observedAt: z.string() })).default([]),
  origin: z.object({ kind: z.string(), declared: z.boolean() }),
  createdAt: text, updatedAt: text, expiresAt: z.string().nullable().default(null),
});
const memoryId = z.string().regex(/^[\w:-]{1,120}$/), revision = z.number().int().positive(), reason = z.string().trim().min(1).max(2000);
export const memoryEditSchema = z.object({ id: memoryId, revision, title: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(6000), reason }).strict();
export const memoryRetireSchema = z.object({ id: memoryId, revision, reason }).strict();
const writtenSchema = z.object({ id: text, revision: count.positive() }).passthrough();
const paging = { total: count, offset: count, truncated: z.boolean() };
const memoryPage = z.object({ memories: z.array(memorySchema), ...paging });
const historyPage = z.object({ history: z.array(z.object({ revision: count.positive(), reason: z.string(), at: text, record: z.object({ title: z.string() }) })), ...paging });
const docSchema = z.object({
  path: text, status: z.enum(['current', 'stale', 'missing_sources', 'invalid']), sources: z.array(text).default([]), missing: z.array(text).optional(),
  commits: z.array(z.object({ hash: text, date: z.string(), subject: z.string() })).optional(), commitCount: count.optional(),
  uncommitted: z.array(text).optional(), editing: z.boolean().optional(), lastUpdate: z.string().nullable().optional(), reason: z.string().optional(),
});
const docsSchema = z.object({ docs: z.array(docSchema) });
const skillSchema = z.object({
  ref: z.object({ scope: text, id: text, version: text, sha256: text }), description: z.string(), actions: z.array(text), requiresTools: z.array(z.string()).default([]),
});
/** `skills_resolve` con `list: true` (harness 0.11.0) enumera las skills vigentes por páginas, sin acción ni consulta. */
const skillsPage = z.object({ skills: z.array(skillSchema), total: count, offset: count, truncated: z.boolean() });
const PAGE = 100, MAX_PAGES = 50;

interface ReaderOptions {
  locate?: typeof location;
  fetch?: typeof fetch;
  timeoutMs?: number;
}
type Tool = (name: string, args: Record<string, unknown>) => Promise<unknown>;

const section = async <T>(work: () => Promise<T>): Promise<ContextSection<T>> => {
  try { return { ok: true, value: await work() }; }
  catch (error) { return { ok: false, message: error instanceof Error ? error.message : String(error) }; }
};

/** Recorre una lista paginada del harness hasta el final; una página que no avanza es un error, no un bucle. */
async function pages<T>(name: string, read: (offset: number) => Promise<{ items: T[]; offset: number; truncated: boolean }>): Promise<T[]> {
  const all: T[] = [];
  for (let index = 0; index < MAX_PAGES; index++) {
    const result = await read(all.length);
    if (result.offset !== all.length || result.truncated && !result.items.length) throw new Error(`Paginación de ${name} sin avance`);
    all.push(...result.items);
    if (!result.truncated) return all;
  }
  throw new Error(`${name} devolvió más de ${PAGE * MAX_PAGES} entradas`);
}

const conflict = (message: string): MemoryWriteResult => ({ ok: false, conflict: true, message });
/** Una escritura de Knowledge: el rechazo por revisión (`memory_conflict`) es un resultado, no un error. */
async function written(work: () => Promise<unknown>): Promise<MemoryWriteResult> {
  try { return { ok: true, revision: writtenSchema.parse(await work()).revision }; }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/memory_conflict/.test(message)) return conflict('Otra sesión la cambió antes.');
    throw error;
  }
}

/** Una sesión MCP por lectura: la hoja se abre de vez en cuando y no mantiene una conexión propia. */
export class ContextReader {
  private readonly abort = new AbortController();
  constructor(private readonly options: ReaderOptions = {}) {}

  private async session<T>(project: ProjectDocument, work: (tool: Tool, workspace: string) => Promise<T>): Promise<T> {
    const signal = this.abort.signal;
    const { url, token, workspace } = await (this.options.locate ?? location)(signal, project.path);
    // La vigencia de la memoria y el estado de los documentos leen Git y archivos: tardan más que una tarea.
    const session = new McpSession(url, token, signal, this.options.timeoutMs ?? 30_000, this.options.fetch);
    try {
      await session.open();
      return await work((name, args) => session.tool(name, { workspace, ...args }), workspace);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(/ENOENT|ECONNREFUSED|fetch failed/.test(message) ? 'El harness no está corriendo: inicia el servicio con `phantom mcp-service install`.' : message);
    } finally { await session.close(); }
  }

  /** Memoria completa (vigente, con evidencia cambiada y retirada), documentos con `sources:` y skills activas. */
  read(project: ProjectDocument): Promise<ContextDocument> {
    return this.session(project, async tool => {
      const [memory, documents, skills] = await Promise.all([
        section<MemoryDocument[]>(() => pages('la memoria', async offset => {
          const result = memoryPage.parse(await tool('memory_query', { operation: 'list', limit: PAGE, offset }));
          return { items: result.memories, offset: result.offset, truncated: result.truncated };
        })),
        section<DocDriftDocument[]>(async () => docsSchema.parse(await tool('docs', {})).docs),
        section(async () => {
          let total = 0;
          const entries = await pages<SkillDocument>('las skills', async offset => {
            const result = skillsPage.parse(await tool('skills_resolve', { list: true, limit: PAGE, offset }));
            total = result.total;
            return { items: result.skills, offset: result.offset, truncated: result.truncated };
          });
          return { entries, total, truncated: false };
        }),
      ]);
      return { project: { id: project.id, name: project.name, path: project.path }, readAt: new Date().toISOString(), memory, documents, skills };
    });
  }

  /** Las revisiones de una memoria, con el motivo de cada una. */
  history(project: ProjectDocument, id: string): Promise<MemoryHistoryDocument> {
    return this.session(project, async tool => {
      const rows = await pages('el historial', async offset => {
        const result = historyPage.parse(await tool('memory_query', { operation: 'history', id, limit: PAGE, offset }));
        return { items: result.history, offset: result.offset, truncated: result.truncated };
      });
      return { id, revisions: rows.map(row => ({ revision: row.revision, reason: row.reason, at: row.at, title: row.record.title })) };
    });
  }

  /**
   * Corrige título y texto. `memory_edit` exige la memoria entera: lo demás (clave, tipo, alcance, espacio, fuentes,
   * caducidad) se toma del registro vigente, leído en esta misma sesión, y solo si sigue en la revisión esperada.
   */
  edit(project: ProjectDocument, request: MemoryEditRequest): Promise<MemoryWriteResult> {
    return this.session(project, async tool => {
      const current = await this.find(tool, request.id);
      if (!current || current.revision !== request.revision) return conflict(current ? `Otra sesión la cambió (ahora va por la revisión ${current.revision}).` : 'La memoria ya no está en la lista.');
      if (current.state !== 'active') return conflict('La memoria ya está retirada.');
      const memory = {
        key: current.key, kind: current.kind, title: request.title, body: request.body, scope: current.scope, space: current.space,
        evidence: current.evidence.map(item => item.path), expiresAt: current.expiresAt,
      };
      return written(() => tool('memory_edit', { id: request.id, revision: request.revision, memory, reason: request.reason }));
    });
  }

  retire(project: ProjectDocument, request: MemoryRetireRequest): Promise<MemoryWriteResult> {
    return this.session(project, tool => written(() => tool('memory_retire', { id: request.id, revision: request.revision, reason: request.reason })));
  }

  private async find(tool: Tool, id: string): Promise<MemoryDocument | undefined> {
    const all = await pages('la memoria', async offset => {
      const result = memoryPage.parse(await tool('memory_query', { operation: 'list', limit: PAGE, offset }));
      return { items: result.memories, offset: result.offset, truncated: result.truncated };
    });
    return all.find(memory => memory.id === id);
  }

  close() { this.abort.abort(); }
}
