/**
 * La fuente de demostración: datos de las fixtures del sistema de diseño y acciones simuladas con un ritmo
 * de mentira (lo que tarda Phantom en pensar, una sesión en volver o una rama en integrarse). Todo lo que es
 * «solo demo» vive aquí; la mesa no sabe que lo es.
 */
import type { PermissionPart, SessionPart } from '@ds/patterns/session';
import { fileName, reviewTotals, type Review } from '@ds/patterns/review';
import {
  context,
  defaultWorkspace,
  demoReply,
  mapItems,
  projects,
  providers,
  pushConflictReview,
  reviewDemo,
  sessionDemo,
  sessions,
  settingsDemo,
  spacesOf,
  typographyReview,
} from '@ds/demo';
import { createMemoryObjects } from './objects';
import type { MesaSink, MesaSource } from './source';

/** Ritmo de la demo: cuánto tarda Phantom en pensar y en cada paso, y una sesión en volver o integrarse. */
const THINK_MS = 700;
const STEP_MS = 550;
const FIX_MS = 6000;
const MERGE_MS = 4000;
/** Cuándo se bloquea algo nuevo, para ver el aviso llegar sin preguntar. */
const LIVE_BLOCK_MS = 8000;
const LIVE_PERMISSION: PermissionPart = { type: 'permission', id: 'live-perm', tool: 'Bash', detail: 'npm install react-markdown', reason: 'Instala una dependencia nueva', status: 'pending' };

const { answerPermission, answerQuestion, configure, finish, removeQueued, send, stop } = sessionDemo;
const { afterChanges, afterResolving, remainingChanges } = reviewDemo;

let seq = 0;
const uid = (prefix: string) => `demo-${prefix}${++seq}`;

/** Lo que la sesión «tocó» al atender: una edición por archivo. */
const edits = (review: Review, ids: Iterable<string>): SessionPart[] =>
  [...new Set(ids)].flatMap((id) => {
    const file = review.files.find((item) => item.id === id);
    return file ? [{ type: 'tool', id: uid('t'), name: 'Edit', detail: file.path, status: 'done' } satisfies SessionPart] : [];
  });

export function createDemoSource(): MesaSource {
  let sink: MesaSink | null = null;
  const timers = new Set<number>();
  const later = (ms: number, run: () => void) => {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      run();
    }, ms);
    timers.add(timer);
  };
  const patch: MesaSink['patchSession'] = (id, change) => sink?.patchSession(id, change);
  const objects = createMemoryObjects();
  let leaveObjects = () => {};

  return {
    projects,
    spacesOf,
    workspace: defaultWorkspace,
    sessions: sessions.allSessions,
    mapItems,
    providers,
    /* La de Claude con su historia y la de Codex que choca con main. */
    reviews: { review: typographyReview, push: pushConflictReview },
    context,
    settings: {
      facts: {
        providers: settingsDemo.providerInfo,
        engines: settingsDemo.engineOptions,
        skills: settingsDemo.skills,
        verifyJob: null,
        phoneCode: { code: '482 913', url: 'http://phantom.local:7420/emparejar', expiresIn: '4:32' },
        voiceInstalled: true,
        version: settingsDemo.appVersion,
      },
      saved: settingsDemo.savedSettings,
    },
    models: { claude: ['fable', 'opus', 'sonnet', 'haiku'] },
    objects,

    connect(next) {
      sink = next;
      leaveObjects = objects.subscribe((list) => next.objects?.(list));
      /* Algo se bloquea mientras trabajas: Phantom lo cuenta sin que preguntes. */
      later(LIVE_BLOCK_MS, () =>
        patch('working', (session) => ({
          ...session,
          updated: 'ahora',
          messages: session.messages.map((message, index) =>
            index === session.messages.length - 1 && !message.parts.includes(LIVE_PERMISSION) ? { ...message, parts: [...message.parts, LIVE_PERMISSION] } : message,
          ),
        })),
      );
      return () => {
        timers.forEach((timer) => window.clearTimeout(timer));
        timers.clear();
        leaveObjects();
        sink = null;
      };
    },

    createSession: async (title) => ({ ...sessions.fresh, id: uid('n'), title }),
    send: async (id, text) => patch(id, session => send(session, text)),
    stop: async (id) => patch(id, stop),
    configure: async (id, change) => patch(id, session => configure(session, change)),
    removeQueued: async (id, queuedId) => patch(id, session => removeQueued(session, queuedId)),
    answerPermission: async (id, requestId, decision) => patch(id, session => answerPermission(session, requestId, decision)),
    answerQuestion: async (id, requestId, answers) => patch(id, session => answerQuestion(session, requestId, answers)),

    requestChanges(id, comments, message) {
      patch(id, (session) => send(session, message));
      later(FIX_MS, () => {
        const current = sink?.reviewOf(id);
        if (!current) return;
        const next = afterChanges(current.review, current.pass, comments);
        const files = [...new Set(comments.map((comment) => comment.fileId))].map((fileId) => fileName(next.files.find((file) => file.id === fileId)?.path ?? fileId));
        const said = `Listo: ${comments.length === 1 ? 'atendí tu comentario' : `atendí tus ${comments.length} comentarios`} en ${files.join(', ')}. Te lo dejo para revisar.`;
        patch(id, (session) => ({ ...finish(session, said, edits(next, comments.map((comment) => comment.fileId))), changes: reviewTotals(next) }));
        sink?.deliverReview(id, next);
      });
    },

    askToResolve(id) {
      const base = sink?.reviewOf(id)?.review.base ?? 'main';
      patch(id, (session) => ({ ...send(session, `Resuelve el conflicto con ${base} y vuelve a pasar las pruebas.`), integration: undefined }));
      later(FIX_MS, () => {
        const current = sink?.reviewOf(id);
        if (!current) return;
        const clashing = current.review.files.filter((file) => file.conflict);
        const next = afterResolving(current.review, current.pass);
        const said = `Resuelto: ${clashing.map((file) => fileName(file.path)).join(', ') || 'la rama'} ya no choca con ${base}. Las pruebas pasan.`;
        patch(id, (session) => ({ ...finish(session, said, edits(current.review, clashing.map((file) => file.id))), integration: 'ready', changes: reviewTotals(next) }));
        sink?.deliverReview(id, next);
      });
    },

    integrate(id) {
      patch(id, (session) => ({ ...session, declared: undefined, unseen: false, integration: 'queued', updated: 'ahora' }));
      later(MERGE_MS, () => patch(id, (session) => (session.integration === 'queued' ? { ...session, integration: 'integrated', updated: 'ahora' } : session)));
    },

    discard(id, review, pass) {
      patch(id, (session) => ({ ...session, changes: remainingChanges(review, pass) }));
    },

    ask(text, working, reply) {
      const { steps, text: said } = demoReply(text, working);
      later(THINK_MS, () => reply.open());
      steps.forEach((step, index) => {
        later(THINK_MS + index * STEP_MS, () => reply.step(index, step));
        later(THINK_MS + index * STEP_MS + STEP_MS * 0.8, () => reply.settle(index, step.confirm ? 'approval' : 'done'));
      });
      later(THINK_MS + Math.max(steps.length, 1) * STEP_MS, () => reply.close(said));
    },

    approveStep(done) {
      later(STEP_MS, done);
    },

    /* En la demo, los ajustes que no son de apariencia no se guardan en ningún sitio. */
    saveSettings() {},
  };
}
