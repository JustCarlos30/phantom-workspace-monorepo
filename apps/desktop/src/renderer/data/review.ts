/**
 * La revisión de sesiones en la fuente real: sigue las fotos de sesiones del host, relee los cambios de cada una
 * cuando termina un turno y le cuenta a la mesa la vuelta nueva. Las decisiones (pedir cambios, descartar,
 * registrar, integrar) van al main y vuelven como documento; aquí no se inventa ningún resultado.
 */
import type { Review, ReviewComment } from '@ds/patterns/review';
import type { Session } from '@ds/patterns/session';
import { changesMessage, type DiscardTarget, type IntegrateResult, type SessionReviewDocument } from '../../shared/session-review';
import type { MesaSink } from './source';

export interface ReviewBridge {
  read(sessionId: string): Promise<SessionReviewDocument>;
  discard(sessionId: string, target: DiscardTarget): Promise<SessionReviewDocument>;
  commit(sessionId: string): Promise<SessionReviewDocument>;
  integrate(sessionId: string): Promise<IntegrateResult>;
  requestChanges(sessionId: string, message: string): Promise<void>;
  resolve(sessionId: string): Promise<void>;
}
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;
/** Lo visto se guarda por sesión como ruta → huella del diff: sobrevive a cerrar la app y caduca si el archivo cambia. */
const VIEWED_KEY = 'phantom.review.viewed';
type Sticky = 'queued' | 'integrated' | 'failed' | 'conflict';

interface Entry {
  /** Turno ya leído: cambia cuando la sesión termina otro. */
  readKey?: string;
  doc?: SessionReviewDocument;
  /** Lo último entregado a la mesa: una lectura idéntica no abre otra vuelta. */
  delivered?: string;
  /** Resultado de la última integración pedida desde aquí, hasta el siguiente turno de la sesión. */
  sticky?: Sticky;
}

const turnKey = (session: Session) => { const last = session.messages.at(-1); return `${session.messages.length}|${last?.id ?? ''}|${last?.status ?? ''}`; };

export function createSessionReviews(bridge: ReviewBridge, storage: Storage | undefined = safeStorage()) {
  const entries = new Map<string, Entry>();
  let sink: MesaSink | undefined, republish = () => {}, project: string | null = null, live = false;
  let chain: Promise<unknown> = Promise.resolve();
  /** Huellas con las que se entregó cada revisión: lo visto se guarda contra lo que la mesa enseña, no contra una lectura posterior. */
  const signaturesOf = new WeakMap<Review, Record<string, string>>();
  const entry = (id: string) => { let value = entries.get(id); if (!value) { value = {}; entries.set(id, value); } return value; };

  const viewedStore = (): Record<string, Record<string, string>> => { try { return JSON.parse(storage?.getItem(VIEWED_KEY) ?? '{}') as Record<string, Record<string, string>>; } catch { return {}; } };
  const saveViewed = (id: string, value: Record<string, string>) => { try { const all = viewedStore(); if (Object.keys(value).length) all[id] = value; else delete all[id]; storage?.setItem(VIEWED_KEY, JSON.stringify(all)); } catch { /* Sin almacén, lo visto dura lo que la ventana. */ } };

  /** La revisión que ve la mesa: la del main más lo que ya habías marcado como visto y sigue igual. */
  const withViewed = (doc: SessionReviewDocument, review: Review): Review => {
    const seen = viewedStore()[doc.sessionId] ?? {};
    return {
      ...review,
      files: review.files.map(file => seen[file.path] !== undefined && seen[file.path] !== doc.signatures[file.path] ? { ...file, changedSinceViewed: true } : file),
      viewed: review.files.filter(file => seen[file.path] !== undefined && seen[file.path] === doc.signatures[file.path]).map(file => file.id),
    };
  };

  const accept = (id: string, doc: SessionReviewDocument) => {
    if (!live || !entries.has(id)) return;
    const item = entry(id); item.doc = doc;
    const mark = doc.review ? JSON.stringify([doc.signatures, doc.integration, doc.review.files.map(file => [file.id, file.kind, file.conflict])]) : '';
    if (mark !== item.delivered) {
      item.delivered = mark;
      if (doc.review) { const review = withViewed(doc, doc.review); signaturesOf.set(review, doc.signatures); sink?.deliverReview(id, review); }
      else sink?.dropReview?.(id);
    }
    republish();
  };
  /** Las lecturas van de una en una: cada una son varios RPC al host. */
  const read = (id: string) => {
    const next = chain.then(async () => { if (live && entries.has(id)) accept(id, await bridge.read(id)); });
    chain = next.catch(() => {});
    return next;
  };

  return {
    connect(next: MesaSink, publish: () => void) {
      sink = next; republish = publish; live = true;
      return () => { live = false; sink = undefined; republish = () => {}; entries.clear(); };
    },
    /** Llega una foto de sesiones: se relee la que terminó un turno y se olvida la que ya no está. */
    observe(projectId: string | null, connected: boolean, sessions: readonly Session[]) {
      if (projectId !== project) { project = projectId; for (const id of entries.keys()) sink?.dropReview?.(id); entries.clear(); }
      if (!connected) return;
      const ids = new Set(sessions.map(session => session.id));
      for (const id of [...entries.keys()]) if (!ids.has(id)) { entries.delete(id); sink?.dropReview?.(id); }
      for (const session of sessions) {
        const item = entry(session.id);
        if (session.running) { item.readKey = undefined; item.sticky = undefined; continue; }
        const key = turnKey(session);
        if (item.readKey === key) continue;
        item.readKey = key;
        // Si falla (host ocupado, sesión fuera del proyecto), la sesión se queda sin revisión y se reintenta al siguiente turno.
        void read(session.id).catch(() => {});
      }
    },
    /** Lo que se sabe de los cambios de la sesión, sobre su documento del host. */
    decorate(session: Session): Session {
      const item = entries.get(session.id), doc = item?.doc;
      if (!doc) return session;
      const integration = session.running ? undefined : item.sticky ?? doc.integration;
      return {
        ...session,
        ...(session.project ? { project: { ...session.project, ...(doc.scope === 'worktree' ? { branch: doc.branch, ownWorktree: true } : {}) } } : {}),
        ...(doc.changes ? { changes: doc.changes } : {}),
        ...(integration ? { integration } : {}),
        ...(!session.running && doc.uncommitted ? { chores: [{ kind: 'uncommitted' as const, title: `${doc.uncommitted} ${doc.uncommitted === 1 ? 'archivo' : 'archivos'}` }] } : {}),
      };
    },
    /** ¿Tiene rama propia que integrar? En la carpeta del proyecto no hay nada que incorporar. */
    integrable: (id: string) => entries.get(id)?.doc?.scope === 'worktree',
    /** Lee ya los cambios de una sesión (la orden `review.open` del coordinador). `true` si hay algo que revisar. */
    async load(id: string): Promise<boolean> {
      entry(id);
      await read(id);
      return Boolean(entries.get(id)?.doc?.review);
    },
    async requestChanges(id: string, comments: readonly ReviewComment[], fallback: string) {
      const review = entries.get(id)?.doc?.review;
      await bridge.requestChanges(id, review ? changesMessage(review, comments) : fallback);
    },
    askToResolve: (id: string) => bridge.resolve(id),
    async discard(id: string, target: DiscardTarget) {
      try { accept(id, await bridge.discard(id, target)); }
      // Si no se pudo, la hoja ya lo pinta como descartado: se relee para que al cerrarla vuelva lo que hay de verdad.
      catch (error) { const item = entries.get(id); if (item) item.delivered = undefined; void read(id).catch(() => {}); throw error; }
    },
    async commit(id: string) { accept(id, await bridge.commit(id)); },
    async integrate(id: string) {
      const item = entry(id);
      item.sticky = 'queued'; republish();
      let result: IntegrateResult;
      try { result = await bridge.integrate(id); }
      catch (error) { item.sticky = undefined; republish(); throw error; }
      item.sticky = result.outcome === 'queued' ? undefined : result.outcome;
      if (result.document) accept(id, result.document); else republish();
      if (result.outcome === 'conflict' || result.outcome === 'failed') throw new Error(result.detail ?? 'La rama no entró');
    },
    /** Guarda lo que marcaste como visto, con la huella de cada archivo. */
    markViewed(id: string, viewed: readonly string[]) {
      const shown = sink?.reviewOf(id)?.review, signatures = shown && signaturesOf.get(shown);
      if (!shown || !signatures) return;
      const value: Record<string, string> = {};
      for (const file of shown.files) if (viewed.includes(file.id) && signatures[file.path]) value[file.path] = signatures[file.path]!;
      saveViewed(id, value);
    },
  };
}
export type SessionReviews = ReturnType<typeof createSessionReviews>;

function safeStorage(): Storage | undefined {
  try { return typeof window !== 'undefined' ? window.localStorage : undefined; } catch { return undefined; }
}
