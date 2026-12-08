import type { Session } from '@ds/patterns/session';
import type { SessionDocument, WorkspaceSnapshot } from '../../shared/workspace';
import { applyWorkspaceDelta, emptyDelta, type WorkspaceDelta } from '../../shared/workspace-delta';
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
import { sessionsView, type SessionsView } from './session-ops';
import { createSetupSource } from './worktree-setup';

export { toSession };

/**
 * La sesión de antes si la nueva dice lo mismo. Los mensajes se comparan por identidad (el adaptador devuelve
 * los mismos mientras no cambian); lo demás es pequeño y se compara por contenido.
 */
function sameSession(before: Session | undefined, next: Session): Session {
  if (!before || before === next) return next;
  const a = before as unknown as Record<string, unknown>, b = next as unknown as Record<string, unknown>;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (a[key] === b[key]) continue;
    if (key === 'messages') {
      const old = before.messages, now = next.messages;
      if (old.length !== now.length || old.some((message, index) => message !== now[index])) return next;
    } else if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) return next;
  }
  return before;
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
      let live = true, revision = -1, last: WorkspaceSnapshot | undefined;
      // Las tareas del feed dan objetivo, carril y estado a los encargos que cada sesión delegó en Phantom.
      let tasks = new Map<string, CanvasTask>();
      const delegated = () => last?.sessions.some(session => session.side?.delegations?.length) === true;
      const leaveHarness = harness.connect({ ...sink, tasks: next => { tasks = new Map(next.map(task => [task.id, task])); sink.tasks(next); if (live && last && delegated()) render(last, false); } });
      // Lo que no cambió entre fotos se entrega con el mismo objeto: la mesa no vuelve a pintar esas sesiones.
      const adapted = new WeakMap<SessionDocument, { project: WorkspaceSnapshot['project']; offline: boolean; tasks: Map<string, CanvasTask> | undefined; session: Session }>();
      let shown = new Map<string, Session>(), view: SessionsView | undefined;
      const render = (state: WorkspaceSnapshot, observe: boolean) => {
        try {
          const offline = state.status.state !== 'connected';
          const sessions = state.sessions.filter(session => !isArchived(session)).map(document => {
            // Solo los encargos a Phantom dependen de las tareas del feed: sin ellos, la sesión no cambia con él.
            const feed = document.side?.delegations?.length ? tasks : undefined;
            let known = adapted.get(document);
            if (!known || known.project !== state.project || known.offline !== offline || known.tasks !== feed) { known = { project: state.project, offline, tasks: feed, session: { ...toSession(document, state.project, id => tasks.get(id)), offline } }; adapted.set(document, known); }
            return known.session;
          });
          if (observe) reviews?.observe(state.project?.id ?? null, state.status.state === 'connected', sessions);
          const next = new Map<string, Session>();
          const out = (reviews ? sessions.map(reviews.decorate) : sessions).map(session => { const stable = sameSession(shown.get(session.id), session); next.set(stable.id, stable); return stable; });
          shown = next;
          sink.workspace?.(state.project, out, state.status, state.models);
          view = sessionsView(state, view);
          sink.sessionsView?.(view);
          return true;
        } catch (error) { shown = new Map(); sink.workspace?.(state.project, [], { state: 'off', message: error instanceof Error ? error.message : String(error) }, {}); return false; }
      };
      const accept = (state: WorkspaceSnapshot) => {
        if (!live || state.revision <= revision) return;
        if (state.layout && (state.layout !== last?.layout || state.projects !== last?.projects)) sink.layout?.(state.layout, state.projects ?? []);
        if (!render(state, true)) return;
        const objects = state.objects !== last?.objects, comments = state.comments !== last?.comments;
        revision = state.revision; last = state;
        if (objects) sink.objects?.(state.objects ?? []);
        if (comments) sink.comments?.(state.comments ?? []);
      };
      // La foto llega en incrementos (`shared/workspace-delta.ts`): aquí se recompone. Si uno no encaja con lo
      // que se tiene (la ventana recién abierta, uno perdido), se pide la foto entera y los que lleguen esperan.
      let assembled: WorkspaceSnapshot | undefined, pulling = false;
      const waiting: WorkspaceDelta[] = [];
      const offline = (error: unknown) => { if (live) sink.workspace?.(null, [], { state: 'off', message: error instanceof Error ? error.message : String(error) }, {}); };
      const pull = () => {
        if (pulling) return;
        pulling = true;
        void bridge.workspace.snapshot().then(state => {
          pulling = false;
          if (!live) return;
          if (!assembled || state.revision > assembled.revision) { assembled = state; accept(state); }
          for (const delta of waiting.splice(0)) step(delta);
        }).catch(error => { pulling = false; waiting.length = 0; offline(error); });
      };
      const step = (delta: WorkspaceDelta) => {
        if (!live) return;
        if (pulling) { if (waiting.length < 512) waiting.push(delta); return; }
        if (assembled && delta.revision <= assembled.revision) return;
        const next = applyWorkspaceDelta(assembled, delta);
        // No encaja: la foto entera que se pide ahora ya lo incluye.
        if (!next) { pull(); return; }
        assembled = next;
        // Un incremento vacío (el host avisó de algo que no cambia esta foto) solo avanza la revisión.
        if (emptyDelta(delta) && last && revision === delta.base) { revision = next.revision; last = next; } else accept(next);
      };
      // Una lectura de cambios terminó: las mismas sesiones, con lo que ahora se sabe de ellas.
      const leaveReviews = reviews?.connect(sink, () => { if (live && last) render(last, false); });
      const offLimits = bridge.limits.onUpdate(providers => { if (live) sink.providers?.(providers); });
      void bridge.limits.snapshot().then(providers => { if (live && providers) sink.providers?.(providers); }).catch(() => { if (live) sink.providers?.(null); });
      // Un preload que aún publica fotos enteras (`onUpdate`) se sigue entendiendo.
      const whole = (bridge.workspace as { onUpdate?: (listener: (state: WorkspaceSnapshot) => void) => () => void }).onUpdate;
      const deltas = (bridge.workspace as { onDelta?: (listener: (delta: WorkspaceDelta) => void) => () => void }).onDelta;
      const off = deltas ? deltas(step) : whole ? whole(accept) : () => {};
      if (deltas) pull(); else void bridge.workspace.snapshot().then(accept).catch(offline);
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
    ...(bridge.review ? { closeCheck: (id: string) => bridge.review!.leftover(id) } : {}),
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
