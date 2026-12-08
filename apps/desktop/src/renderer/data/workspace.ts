import type { Session, SessionPart, SessionQuestion } from '@ds/patterns/session';
import type { SessionDocument, WorkspaceSnapshot } from '../../shared/workspace';
import { createCoordinatorDesk } from '../coordinator/conversation';
import { createEnvironmentSource } from './environment';
import { createHarnessSource } from './harness';
import { createContextSource } from './context';
import { createSessionReviews } from './review';
import { createLayoutSource, plainError } from './layout';
import { createHistorySource } from './history';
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
    model: { ...(chat.model ? { requested: chat.model } : {}), ...(chat.meta?.model ? { observed: chat.meta.model } : {}), ...(chat.reasoning?.[chat.provider] ? { effort: chat.reasoning[chat.provider] } : {}) },
    messages: chat.messages.map(message => ({ id: message.id, role: message.role, status: message.status ?? 'done', parts: message.parts.map(part) })),
    queue: chat.queue,
  };
}

export function createWorkspaceSource(bridge: NonNullable<Window['phantom']>): MesaSource {
  const harness = createHarnessSource(bridge.harness, { demoEvents: false });
  const desk = bridge.coordinator && bridge.attention ? createCoordinatorDesk(bridge) : undefined;
  // Revisión de los cambios de cada sesión; sin ese puente (un preload anterior), las órdenes lo dicen.
  const reviews = bridge.review ? createSessionReviews(bridge.review) : undefined;
  const reviewing = () => { if (!reviews) throw new Error('La revisión de sesiones no está conectada en esta versión de la app'); return reviews; };
  return {
    ...harness,
    mode: 'host', models: {},
    projects: [], sessions: [], mapItems: [], providers: [], reviews: {},
    workspace: { name: 'Sin proyecto', branch: '', tasks: [] }, spacesOf: () => [],
    connect(sink) {
      const leaveHarness = harness.connect(sink);
      let live = true, revision = -1, last: WorkspaceSnapshot | undefined;
      const render = (state: WorkspaceSnapshot, observe: boolean) => {
        try {
          const sessions = state.sessions.map(session => ({ ...toSession(session, state.project), offline: state.status.state !== 'connected' }));
          if (observe) reviews?.observe(state.project?.id ?? null, state.status.state === 'connected', sessions);
          sink.workspace?.(state.project, reviews ? sessions.map(reviews.decorate) : sessions, state.status, state.models);
          return true;
        } catch (error) { sink.workspace?.(state.project, [], { state: 'off', message: error instanceof Error ? error.message : String(error) }, {}); return false; }
      };
      const accept = (state: WorkspaceSnapshot) => {
        if (!live || state.revision <= revision) return;
        if (state.layout) sink.layout?.(state.layout, state.projects ?? []);
        if (!render(state, true)) return;
        revision = state.revision; last = state;
        sink.objects?.(state.objects ?? []);
      };
      // Una lectura de cambios terminó: las mismas sesiones, con lo que ahora se sabe de ellas.
      const leaveReviews = reviews?.connect(sink, () => { if (live && last) render(last, false); });
      const offLimits = bridge.limits.onUpdate(providers => { if (live) sink.providers?.(providers); });
      void bridge.limits.snapshot().then(providers => { if (live && providers) sink.providers?.(providers); }).catch(() => { if (live) sink.providers?.(null); });
      const off = bridge.workspace.onUpdate(accept);
      void bridge.workspace.snapshot().then(accept).catch(error => {
        if (live) sink.workspace?.(null, [], { state: 'off', message: error instanceof Error ? error.message : String(error) }, {});
      });
      return () => { live = false; off(); offLimits(); leaveReviews?.(); leaveHarness(); };
    },
    createSession: async (title, place) => toSession(await bridge.workspace.createSession(title, place)),
    layout: createLayoutSource(bridge.workspace),
    send: (id, text) => bridge.workspace.command(id, { type: 'send', text }),
    stop: id => bridge.workspace.command(id, { type: 'stop' }),
    closeSession: id => bridge.workspace.command(id, { type: 'close' }),
    configure: (id, change) => bridge.workspace.command(id, { type: 'configure', change }),
    removeQueued: (id, queuedId) => bridge.workspace.command(id, { type: 'removeQueued', id: queuedId }),
    answerPermission: (id, requestId, decision) => bridge.workspace.command(id, { type: 'permission', requestId, decision }),
    answerQuestion: (id, requestId, answers) => bridge.workspace.command(id, { type: 'question', requestId, answers }),
    openFolder: () => bridge.workspace.openFolder().catch((error: unknown) => Promise.reject(plainError(error))),
    objects: bridge.workspace.objects ? {
      storage: 'host', liveBrowser: true,
      create: bridge.workspace.objects.create, addImage: bridge.workspace.objects.addImage, update: bridge.workspace.objects.update,
      remove: bridge.workspace.objects.remove, readImage: bridge.workspace.objects.readImage, openExternal: bridge.workspace.openExternal,
    } : undefined,
    ...(bridge.env ? { environment: createEnvironmentSource(bridge.env) } : {}),
    ...(bridge.repo ? { history: createHistorySource(bridge.repo) } : {}),
    task: bridge.workspace.task, runTask: bridge.workspace.runTask, reviewTask: bridge.workspace.review,
    taskActions: bridge.workspace.taskActions, taskAction: bridge.workspace.taskAction,
    ...(bridge.context ? { liveContext: createContextSource(bridge.context) } : {}),
    // El coordinador es la conversación principal del proyecto en el host; sin ese puente (un preload anterior), se dice.
    ...(desk ? { desk } : {}),
    ask(text, _working, reply) {
      if (desk) return desk.ask(text, reply);
      reply.open(); reply.close('El coordinador del proyecto no está conectado en esta versión de la app. Selecciona una sesión para escribirle a su agente.');
    },
    // La acción aprobada es la orden real que trae el paso (`run`): aquí no se simula ningún trabajo previo.
    approveStep(done) { done(); },
    requestChanges: (id, comments, message) => reviewing().requestChanges(id, comments, message),
    askToResolve: id => reviewing().askToResolve(id),
    integrate: id => reviewing().integrate(id),
    discard: (id, _review, _pass, target) => reviewing().discard(id, target),
    integrable: id => reviews?.integrable(id) ?? false,
    closeChores: id => reviewing().commit(id),
    loadReview: id => reviewing().load(id),
    markViewed: (id, viewed) => reviews?.markViewed(id, viewed),
  };
}
