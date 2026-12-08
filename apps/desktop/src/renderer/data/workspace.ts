import type { Session, SessionPart, SessionQuestion } from '@ds/patterns/session';
import type { SessionDocument, WorkspaceSnapshot } from '../../shared/workspace';
import { createHarnessSource } from './harness';
import type { MesaSource } from './source';

const string = (value: unknown) => typeof value === 'string' ? value : '';
const requiredString = (value: unknown): string => { if (typeof value !== 'string') throw new Error('El host envió una parte de mensaje no soportada'); return value; };
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};
const status = <T extends string>(value: unknown, allowed: readonly T[]): T => {
  if (typeof value !== 'string' || !allowed.includes(value as T)) throw new Error('El host envió un estado de mensaje no soportado');
  return value as T;
};
function part(value: Record<string, unknown>): SessionPart {
  const type = value['type'];
  if (type === 'text' || type === 'thinking' || type === 'notice') return { type, text: requiredString(value['text']) };
  if (type === 'tool') return {
    type, id: requiredString(value['id']), name: requiredString(value['name']), detail: requiredString(value['detail']),
    status: status(value['status'], ['done', 'error', 'stopped', 'running'] as const),
    ...(typeof value['output'] === 'string' ? { output: value['output'] } : {}),
  };
  if (type === 'permission') {
    if (value['danger'] !== undefined && typeof value['danger'] !== 'boolean') throw new Error('El host envió una clasificación de permiso no soportada');
    return {
    type, id: requiredString(value['id']), tool: requiredString(value['tool']), detail: requiredString(value['detail']), reason: string(value['reason']), danger: value['danger'] === true,
    status: status(value['status'], ['allowed', 'always', 'denied', 'cancelled', 'pending'] as const),
  }; }
  if (type === 'question') return {
    type, id: string(value['id']), status: status(value['status'], ['answered', 'skipped', 'cancelled', 'pending'] as const),
    questions: (Array.isArray(value['questions']) ? value['questions'] : []).map((raw): SessionQuestion => {
      const question = object(raw);
      return { question: requiredString(question['question']), header: string(question['header']), multiSelect: question['multiSelect'] === true, options: (Array.isArray(question['options']) ? question['options'] : []).map(raw => ({ label: requiredString(object(raw)['label']), description: string(object(raw)['description']) })) };
    }),
  };
  return { type: 'notice', text: `Parte del host aún no representada: ${string(type)}` };
}
export function toSession(document: SessionDocument, project?: WorkspaceSnapshot['project']): Session {
  const chat = document.chat;
  return {
    id: document.id, title: document.title, provider: chat.provider, view: 'chat', running: chat.running,
    permissionMode: chat.mode,
    ...(project ? { project: { name: project.name, branch: project.branch } } : {}),
    model: { ...(chat.model ? { requested: chat.model } : {}), ...(chat.meta?.model ? { observed: chat.meta.model } : {}) },
    messages: chat.messages.map(message => ({ id: message.id, role: message.role, status: message.status ?? 'done', parts: message.parts.map(part) })),
    queue: chat.queue,
  };
}

export function createWorkspaceSource(bridge: NonNullable<Window['phantom']>): MesaSource {
  const harness = createHarnessSource(bridge.harness, { demoEvents: false });
  return {
    ...harness,
    mode: 'host', claudeModels: [],
    projects: [], sessions: [], mapItems: [], providers: [], reviews: {},
    workspace: { name: 'Sin proyecto', branch: '', tasks: [] }, spacesOf: () => [],
    connect(sink) {
      const leaveHarness = harness.connect(sink);
      let live = true, revision = -1;
      const accept = (state: WorkspaceSnapshot) => {
        if (!live || state.revision <= revision) return;
        try {
          const sessions = state.sessions.map(session => ({ ...toSession(session, state.project), offline: state.status.state !== 'connected' }));
          revision = state.revision;
          sink.workspace?.(state.project, sessions, state.status);
          sink.objects?.(state.objects ?? []);
        } catch (error) { sink.workspace?.(state.project, [], { state: 'off', message: error instanceof Error ? error.message : String(error) }); }
      };
      const offLimits = bridge.limits.onUpdate(providers => { if (live) sink.providers?.(providers); });
      void bridge.limits.snapshot().then(providers => { if (live && providers) sink.providers?.(providers); }).catch(() => { if (live) sink.providers?.(null); });
      const off = bridge.workspace.onUpdate(accept);
      void bridge.workspace.snapshot().then(accept).catch(error => {
        if (live) sink.workspace?.(null, [], { state: 'off', message: error instanceof Error ? error.message : String(error) });
      });
      return () => { live = false; off(); offLimits(); leaveHarness(); };
    },
    createSession: async title => toSession(await bridge.workspace.createSession(title)),
    send: (id, text) => bridge.workspace.command(id, { type: 'send', text }),
    stop: id => bridge.workspace.command(id, { type: 'stop' }),
    closeSession: id => bridge.workspace.command(id, { type: 'close' }),
    configure: (id, change) => bridge.workspace.command(id, { type: 'configure', change }),
    removeQueued: (id, queuedId) => bridge.workspace.command(id, { type: 'removeQueued', id: queuedId }),
    answerPermission: (id, requestId, decision) => bridge.workspace.command(id, { type: 'permission', requestId, decision }),
    answerQuestion: (id, requestId, answers) => bridge.workspace.command(id, { type: 'question', requestId, answers }),
    openFolder: bridge.workspace.openFolder,
    objects: bridge.workspace.objects ? {
      storage: 'host', liveBrowser: true,
      create: bridge.workspace.objects.create, addImage: bridge.workspace.objects.addImage, update: bridge.workspace.objects.update,
      remove: bridge.workspace.objects.remove, readImage: bridge.workspace.objects.readImage, openExternal: bridge.workspace.openExternal,
    } : undefined,
    task: bridge.workspace.task, runTask: bridge.workspace.runTask, reviewTask: bridge.workspace.review,
    ask(_text, _working, reply) { reply.open(); reply.close('El coordinador del proyecto aún no está conectado: no puedo integrar ni resolver desde aquí. Selecciona una sesión para escribirle a su agente.'); },
    approveStep() { throw new Error('No hay una acción real pendiente de aprobación'); },
    requestChanges() { throw new Error('La revisión de tareas es de solo lectura'); },
    askToResolve() { throw new Error('La integración de ramas aún no está conectada'); },
    integrate() { throw new Error('La integración de ramas aún no está conectada'); },
    discard() { throw new Error('Descartar cambios aún no está conectado'); },
  };
}
