import type { WorkspaceSnapshot } from '../../shared/workspace';
import { createCoordinatorDesk } from '../coordinator/conversation';
import { createEnvironmentSource } from './environment';
import { createHarnessSource } from './harness';
import { createContextSource } from './context';
import { createSessionReviews } from './review';
import { createLayoutSource, plainError } from './layout';
import { createHistorySource } from './history';
import type { MesaSource } from './source';
import type { CanvasTask } from '@ds/patterns/canvas';
import { isArchived, toSession } from './session-adapter';
import { sessionsView } from './session-ops';
import { createSetupSource } from './worktree-setup';

export { toSession };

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
      let live = true, revision = -1, last: WorkspaceSnapshot | undefined;
      // Las tareas del feed dan objetivo, carril y estado a los encargos que cada sesión delegó en Phantom.
      let tasks = new Map<string, CanvasTask>();
      const delegated = () => last?.sessions.some(session => session.side?.delegations?.length) === true;
      const leaveHarness = harness.connect({ ...sink, tasks: next => { tasks = new Map(next.map(task => [task.id, task])); sink.tasks(next); if (live && last && delegated()) render(last, false); } });
      const render = (state: WorkspaceSnapshot, observe: boolean) => {
        try {
          const sessions = state.sessions.filter(session => !isArchived(session)).map(session => ({ ...toSession(session, state.project, id => tasks.get(id)), offline: state.status.state !== 'connected' }));
          if (observe) reviews?.observe(state.project?.id ?? null, state.status.state === 'connected', sessions);
          sink.workspace?.(state.project, reviews ? sessions.map(reviews.decorate) : sessions, state.status, state.models);
          sink.sessionsView?.(sessionsView(state));
          return true;
        } catch (error) { sink.workspace?.(state.project, [], { state: 'off', message: error instanceof Error ? error.message : String(error) }, {}); return false; }
      };
      const accept = (state: WorkspaceSnapshot) => {
        if (!live || state.revision <= revision) return;
        if (state.layout) sink.layout?.(state.layout, state.projects ?? []);
        if (!render(state, true)) return;
        revision = state.revision; last = state;
        sink.objects?.(state.objects ?? []);
        sink.comments?.(state.comments ?? []);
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
    createSession: async (title, place, provider) => toSession(await bridge.workspace.createSession(title, place, provider === 'terminal' ? undefined : provider)),
    layout: createLayoutSource(bridge.workspace),
    setups: createSetupSource(bridge.setup),
    ...(bridge.workspace.sessionAction ? { sessionOps: { act: bridge.workspace.sessionAction, setDefaultPermissionMode: bridge.workspace.setSessionDefaults } } : {}),
    ...(bridge.settings?.watchSession ? { watching: {
      muted: () => bridge.settings.notices().then(notices => notices.muted),
      watch: (id, title, watch) => bridge.settings.watchSession(id, title, watch).then(notices => notices.muted),
    } } : {}),
    send: (id, text) => bridge.workspace.command(id, { type: 'send', text }),
    stop: id => bridge.workspace.command(id, { type: 'stop' }),
    closeSession: id => bridge.workspace.command(id, { type: 'close' }),
    // Volver al predeterminado (`null`) es otra orden del host; el resto va por `chat.configure` tal cual.
    configure: async (id, { model, effort, view: _view, ...rest }) => {
      if (model === null) await bridge.workspace.sessionAction(id, { type: 'resetModel' });
      if (effort === null) await bridge.workspace.sessionAction(id, { type: 'resetEffort' });
      const change = { ...rest, ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
      if (Object.keys(change).length > 0) await bridge.workspace.command(id, { type: 'configure', change });
    },
    removeQueued: (id, queuedId) => bridge.workspace.command(id, { type: 'removeQueued', id: queuedId }),
    answerPermission: (id, requestId, decision) => bridge.workspace.command(id, { type: 'permission', requestId, decision }),
    answerQuestion: (id, requestId, answers) => bridge.workspace.command(id, { type: 'question', requestId, answers }),
    openFolder: () => bridge.workspace.openFolder().catch((error: unknown) => Promise.reject(plainError(error))),
    objects: bridge.workspace.objects ? {
      storage: 'host', liveBrowser: true,
      create: bridge.workspace.objects.create, addImage: bridge.workspace.objects.addImage, update: bridge.workspace.objects.update,
      remove: bridge.workspace.objects.remove, readImage: bridge.workspace.objects.readImage, openExternal: bridge.workspace.openExternal,
      ...(bridge.workspace.paste ? { paste: () => bridge.workspace.paste().catch((error: unknown) => Promise.reject(plainError(error))) } : {}),
    } : undefined,
    ...(bridge.workspace.comment ? { comments: { run: command => bridge.workspace.comment(command).catch((error: unknown) => Promise.reject(plainError(error))) } } : {}),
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
