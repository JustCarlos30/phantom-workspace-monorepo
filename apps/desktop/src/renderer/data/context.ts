/**
 * Contexto real del proyecto abierto: el main lo lee del harness por MCP (`main/context.ts`) y aquí se traduce al
 * modelo de la hoja (`@ds/patterns/context`). Nada se completa con datos de demostración: lo que el harness no
 * guarda (propuestas por consolidar, quién lee cada documento, de qué tarea salió una memoria) va vacío.
 */
import type { ContextData, ContextTab, SkillEntry } from '@ds/patterns/context';
import type { ContextDocument, MemoryEditRequest, MemoryHistoryDocument, MemoryRetireRequest, MemoryWriteResult } from '../../shared/context';

export interface ContextSource {
  /** Memoria, documentos y skills del proyecto abierto, leídos ahora. */
  read(): Promise<ContextDocument>;
  /** Las revisiones de una memoria: se piden al abrirla. */
  history(id: string): Promise<MemoryHistoryDocument>;
  /** Escrituras de memoria. Faltan con un preload anterior: la hoja entonces no ofrece corregir ni retirar. */
  editMemory?(request: MemoryEditRequest): Promise<MemoryWriteResult>;
  retireMemory?(request: MemoryRetireRequest): Promise<MemoryWriteResult>;
}

export const createContextSource = (bridge: NonNullable<Window['phantom']>['context']): ContextSource => ({
  read: bridge.read, history: bridge.history,
  ...(bridge.editMemory ? { editMemory: bridge.editMemory } : {}), ...(bridge.retireMemory ? { retireMemory: bridge.retireMemory } : {}),
});

/** Texto del aviso tras un choque de revisión: no se escribió nada y la lista ya se recargó. */
export const conflictNotice = (title: string, message: string) => ({
  title: 'La memoria cambió mientras la veías',
  text: `«${title}» no se tocó. ${message} La lista se recargó: revisa cómo quedó y vuelve a intentarlo si hace falta.`,
});

export interface ContextView {
  data: ContextData;
  /** Lo que no se pudo leer o llegó incompleto, por pestaña. */
  problems: Partial<Record<ContextTab, { title: string; text: string }>>;
}

/** Documento validado del main → modelo de la hoja. Una parte fallida queda vacía y con su aviso. */
export function toContextView(document: ContextDocument, histories: Readonly<Record<string, MemoryHistoryDocument>> = {}): ContextView {
  const { project, memory, documents, skills } = document;
  const problems: ContextView['problems'] = {};
  if (!memory.ok) problems.memory = { title: 'No se pudo leer la memoria', text: memory.message };
  if (!documents.ok) problems.documents = { title: 'No se pudieron leer los documentos', text: documents.message };
  if (!skills.ok) problems.skills = { title: 'No se pudieron leer las skills', text: skills.message };
  else if (skills.value.truncated) {
    problems.skills = { title: 'Faltan skills en esta lista', text: `El harness tiene ${skills.value.total} y su consulta devuelve como mucho ${skills.value.entries.length}: no hay forma de pedirle el resto.` };
  }
  // La hoja usa el id del proyecto como nombre visible de sus skills propias.
  const id = project.name;
  const entries: SkillEntry[] = skills.ok ? skills.value.entries.map(skill => ({
    id: skill.ref.id, version: skill.ref.version, actions: skill.actions, state: 'published', description: skill.description,
    ...(skill.ref.scope === 'global' ? { origin: 'catalog' as const } : { origin: 'project' as const, project: id }),
  })) : [];
  return {
    problems,
    data: {
      skills: entries,
      projects: [{
        id, name: project.name, tone: 'blue', proposals: [], documents: [],
        memories: memory.ok ? memory.value.map(({ body, ...record }) => {
          const tasks = [...new Set(body.match(/\btask_[0-9a-f]{6,}\b/g) ?? [])];
          const history = histories[record.id]?.revisions;
          return { ...record, body, ...(tasks.length ? { bodyTasks: tasks } : {}), ...(history ? { history } : {}) };
        }) : [],
        ...(documents.ok ? { drift: documents.value.map(({ lastUpdate: _lastUpdate, ...doc }) => doc) } : {}),
      }],
    },
  };
}
