/**
 * Revisión e integración de los cambios de una sesión, contra el host actual. El host es el dueño de Git: aquí
 * solo se traducen órdenes a su RPC público (`repo.*`, `branch.*`, `merge.*`, `chat.send`) y se validan sus
 * respuestas. Nada de esto ejecuta Git ni toca archivos por su cuenta.
 */
import { z } from 'zod';
import type { Review } from '@ds/patterns/review';
import type { ProjectDocument, SessionDocument } from '../shared/workspace';
import {
  fileId, parseFileDiff, resolveMessage, revertHunks, signature, toReviewFile, touchedPaths,
  type ChangeEntry, type DiscardTarget, type GitSettings, type GitSettingsChange, type IntegrateResult, type ParsedHunk, type ReviewScope,
  type SessionChangeSummary, type SessionIntegration, type SessionReviewDocument,
} from '../shared/session-review';

/** Lo que este módulo necesita del controlador del proyecto (`WorkspaceController.link()`). */
export interface ReviewLink {
  request(method: string, payload: Record<string, unknown>, timeoutMs?: number): Promise<unknown>;
  project(): ProjectDocument;
  node(id: string): { id: string; title: string; data: Record<string, unknown> } | undefined;
  session(id: string): SessionDocument | undefined;
}

/** Cuántos archivos se leen con su diff y cuánto texto en total: una revisión es para leerla, no un volcado. */
const MAX_FILES = 80, MAX_DIFF_CHARS = 2 * 1024 * 1024;
/** Integrar corre las pruebas del proyecto en el host (hasta 15 min allí): la respuesta tarda lo que tarden. */
const INTEGRATE_TIMEOUT = 16 * 60_000;

const text = z.string().min(1);
const changesSchema = z.object({
  base: z.string().nullable(), mergeBase: z.string().nullable(), head: z.string().nullable(), truncated: z.boolean().optional(),
  files: z.array(z.object({ path: text, originalPath: z.string().optional(), status: text, added: z.number().nullable(), removed: z.number().nullable(), committed: z.boolean().optional(), uncommitted: z.boolean().optional() })),
});
const diffSchema = z.object({ text: z.string(), truncated: z.boolean() });
const overviewSchema = z.object({
  available: z.boolean(), reason: z.string().optional(), integration: z.object({ enabled: z.boolean() }).optional(),
  branches: z.array(z.object({ name: z.string().nullable(), ahead: z.number().optional(), behind: z.number().optional(), conflicts: z.array(z.string()).nullable().optional(), request: z.string().nullable().optional() }).passthrough()),
}).passthrough();
const statusSchema = z.object({
  available: z.boolean(), reason: z.string().optional(), enabled: z.boolean(), auto: z.boolean().optional(),
  base: z.object({ branch: z.string() }).passthrough().optional(), checks: z.object({ command: z.string(), configured: z.boolean() }).optional(),
  orchestrator: z.object({ running: z.boolean() }).passthrough().nullable().optional(),
}).passthrough();
const fileSchema = z.object({ editable: z.boolean(), reason: z.string().optional(), content: z.string().optional(), hash: z.string().optional() }).passthrough();
const integrateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('merged'), base: z.string(), checks: z.object({ command: z.string(), durationMs: z.number().optional() }).passthrough().nullable().optional() }).passthrough(),
  z.object({ status: z.literal('conflict'), base: z.string(), conflicts: z.array(z.string()) }).passthrough(),
  z.object({ status: z.literal('checks-failed'), base: z.string(), checks: z.object({ command: z.string(), code: z.number().nullable().optional(), timedOut: z.boolean().optional(), output: z.string().optional() }).passthrough() }).passthrough(),
]);
export const discardTargetSchema = z.object({ fileId: text.max(200), hunkId: text.max(200).optional() }).strict();
export const gitSettingsChangeSchema = z.object({ enabled: z.boolean().optional(), auto: z.boolean().optional(), checks: z.string().max(1000).regex(/^[^\0\n\r]*$/).nullable().optional() }).strict()
  .refine(value => value.enabled !== undefined || value.auto !== undefined || value.checks !== undefined, 'Nada que configurar');

interface Place { project: ProjectDocument; session: SessionDocument; title: string; scope: ReviewScope; tree: string; branch: string | null; terminalSession: string | null }
interface Served { tree: string; files: Map<string, { path: string; kind: string; hunks: ParsedHunk[]; complete: boolean }> }

const oneLine = (value: string, max: number) => value.replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, max);

export class SessionReviewController {
  /** La última revisión servida por sesión: los ids de archivo y trozo que llegan del renderer se resuelven contra ella. */
  private readonly served = new Map<string, Served>();
  /** Las escrituras (descartar, registrar, integrar) van de una en una. */
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly link: ReviewLink) {}

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work); this.queue = next.catch(() => {});
    return next;
  }

  /** Dónde trabaja la sesión según el host: su worktree y rama, o la carpeta del proyecto. */
  private place(sessionId: string): Place {
    const project = this.link.project(), node = this.link.node(sessionId), session = this.link.session(sessionId);
    if (!node || !session) throw new Error('La sesión no pertenece al proyecto abierto');
    const worktree = node.data['worktree'] as { path?: unknown; branch?: unknown } | null | undefined;
    const terminalSession = typeof node.data['sessionId'] === 'string' ? node.data['sessionId'] : null;
    if (worktree && typeof worktree.path === 'string' && worktree.path && typeof worktree.branch === 'string' && worktree.branch) {
      return { project, session, title: session.title, scope: 'worktree', tree: worktree.path, branch: worktree.branch, terminalSession };
    }
    const cwd = node.data['cwd'];
    if (worktree || node.data['process'] || (typeof cwd === 'string' && cwd && cwd !== project.path)) throw new Error('Esta sesión trabaja en una carpeta que no es del proyecto: sus cambios no se pueden revisar desde aquí');
    return { project, session, title: session.title, scope: 'checkout', tree: project.path, branch: null, terminalSession };
  }
  private idle(place: Place, what: string) {
    if (place.session.chat.running) throw new Error(`La sesión está trabajando: espera a que termine su turno (o detenla) antes de ${what}`);
  }
  private async changes(place: Place) {
    const value = changesSchema.parse(await this.link.request('repo.changes', { workspaceId: place.project.id, tree: place.tree }));
    // En la carpeta del proyecto solo cuenta lo que la propia conversación editó: lo demás es de otra sesión o tuyo.
    const own = place.scope === 'checkout' ? touchedPaths(place.session.chat, place.tree) : null;
    return { ...value, own: own ? value.files.filter(file => own.has(file.path)) : value.files, foreign: own ? value.files.filter(file => !own.has(file.path)) : [] };
  }

  async read(sessionId: string): Promise<SessionReviewDocument> {
    const place = this.place(sessionId), { project, session } = place;
    const changes = await this.changes(place), files = changes.own;
    const base = changes.base ?? project.branch, branch = place.branch ?? base;
    const notes: string[] = [];
    let conflicts: string[] = [], request: string | null = null, queue = false;
    if (place.scope === 'worktree') {
      // Una sola lectura del host da el conflicto previsto (`git merge-tree`) y la solicitud abierta de la rama.
      const overview = overviewSchema.safeParse(await this.link.request('branch.overview', { workspaceId: project.id }).catch(() => null));
      if (overview.success && overview.data.available) {
        const row = overview.data.branches.find(item => item.name === place.branch);
        conflicts = row?.conflicts ?? []; request = row?.request ?? null; queue = overview.data.integration?.enabled ?? false;
      } else notes.push('El host no pudo leer el estado de la rama: no se sabe si choca con la base.');
    }
    if (changes.truncated) notes.push('El host recortó la lista de archivos.');
    if (files.length > MAX_FILES) notes.push(`Se muestran ${MAX_FILES} de ${files.length} archivos.`);
    const served: Served = { tree: place.tree, files: new Map() }, signatures: Record<string, string> = {};
    const reviewFiles: Review['files'] = [];
    let budget = MAX_DIFF_CHARS;
    for (const entry of files.slice(0, MAX_FILES)) {
      const id = fileId(entry.path, new Set(served.files.keys()));
      let parsed = null, complete = false;
      if (budget > 0) {
        const diff = diffSchema.parse(await this.link.request('repo.diff', { workspaceId: project.id, tree: place.tree, path: entry.path, ...(entry.originalPath ? { originalPath: entry.originalPath } : {}), against: 'base' }));
        budget -= diff.text.length; signatures[entry.path] = signature(diff.text);
        // Un diff recortado no se interpreta: su último trozo quedaría a medias y descartarlo dañaría el archivo.
        if (diff.truncated) notes.push(`${entry.path}: el diff es demasiado grande para mostrarlo.`);
        else { parsed = parseFileDiff(diff.text, id); complete = true; }
      } else notes.push(`${entry.path}: se omitió el diff (la revisión ya es muy grande).`);
      const file = toReviewFile(entry as ChangeEntry, id, parsed, conflicts.includes(entry.path));
      reviewFiles.push(file);
      served.files.set(file.id, { path: entry.path, kind: file.kind, hunks: parsed?.hunks ?? [], complete });
    }
    this.served.set(sessionId, served);
    const integration: SessionIntegration | undefined = request === 'queued' || request === 'merging' ? 'queued' : request === 'conflict' || conflicts.length ? 'conflict'
      : request === 'failed' ? 'failed' : place.scope === 'worktree' && files.length ? 'ready' : undefined;
    const count = (key: 'added' | 'removed') => files.reduce((sum, file) => sum + (file[key] ?? 0), 0);
    const summary: SessionChangeSummary | null = files.length ? {
      files: files.length, added: count('added'), removed: count('removed'),
      list: files.slice(0, 200).map(file => ({ path: file.path, ...(file.added != null ? { added: file.added } : {}), ...(file.removed != null ? { removed: file.removed } : {}), ...(file.status === 'A' ? { kind: 'new' as const } : file.status === 'D' ? { kind: 'deleted' as const } : {}) })),
    } : null;
    const goal = session.chat.messages.find(message => message.role === 'user')?.parts.find(part => part['type'] === 'text')?.['text'];
    const review: Review | null = files.length ? {
      sessionId, title: session.title, provider: session.chat.provider, base,
      branch: place.scope === 'worktree' ? branch : `${branch} · carpeta del proyecto`,
      ...(typeof goal === 'string' && goal.trim() ? { goal: goal.trim().slice(0, 400) } : {}),
      files: reviewFiles, ...(integration === 'ready' || integration === 'queued' || integration === 'conflict' ? { integration } : {}),
    } : null;
    return {
      sessionId, scope: place.scope, branch, base, changes: summary, uncommitted: files.filter(file => file.uncommitted).length,
      ...(integration ? { integration } : {}), queue, review, signatures, notes,
    };
  }

  /**
   * Devuelve a la base un archivo modificado o uno de sus trozos. El host no tiene una orden para descartar: se
   * lee el archivo (`repo.file.read`), se deshace el trozo sobre su contenido actual y se guarda con
   * `repo.file.write`, que rechaza la escritura si el archivo cambió entretanto.
   */
  discard(sessionId: string, target: DiscardTarget): Promise<SessionReviewDocument> {
    return this.serial(async () => {
      const place = this.place(sessionId); this.idle(place, 'descartar cambios');
      const served = this.served.get(sessionId), file = served?.files.get(target.fileId);
      if (!served || !file || served.tree !== place.tree) throw new Error('La revisión cambió: ciérrala y vuelve a abrirla antes de descartar');
      if (file.kind !== 'modified') throw new Error(`El host solo puede devolver a la base archivos de texto modificados. ${file.path} es ${file.kind === 'new' ? 'nuevo' : file.kind === 'deleted' ? 'un borrado' : file.kind === 'renamed' ? 'un renombrado' : 'binario'}: pídele a la sesión que lo deshaga.`);
      if (!file.complete || !file.hunks.length) throw new Error(`El diff de ${file.path} no se leyó completo: no se puede descartar desde aquí`);
      const hunks = target.hunkId ? file.hunks.filter(hunk => hunk.id === target.hunkId) : file.hunks;
      if (!hunks.length) throw new Error('Ese bloque ya no está en la revisión: ciérrala y vuelve a abrirla');
      const base = { workspaceId: place.project.id, tree: place.tree, path: file.path };
      const current = fileSchema.parse(await this.link.request('repo.file.read', base));
      if (!current.editable || current.content === undefined || !current.hash) throw new Error(current.reason || `El host no puede editar ${file.path}`);
      const content = revertHunks(current.content, hunks);
      if (content === current.content) throw new Error('Ese bloque ya está como en la base');
      await this.link.request('repo.file.write', { ...base, content, hash: current.hash });
      return this.read(sessionId);
    });
  }

  /** «Pendiente de cerrar»: registra (commit) lo que la sesión dejó sin registrar, con `branch.commit`. */
  commit(sessionId: string): Promise<SessionReviewDocument> {
    return this.serial(async () => {
      const place = this.place(sessionId); this.idle(place, 'registrar sus cambios');
      await this.commitPending(place);
      return this.read(sessionId);
    });
  }
  private async commitPending(place: Place) {
    const changes = await this.changes(place), pending = changes.own.filter(file => file.uncommitted);
    if (!pending.length) throw new Error('La sesión no tiene cambios sin registrar');
    const branch = place.branch ?? changes.base;
    if (!branch) throw new Error('La carpeta del proyecto no está en una rama: el host no puede registrar ahí');
    // `branch.commit` registra TODO el árbol. En la carpeta del proyecto eso incluiría trabajo de otros: no se hace.
    const foreign = changes.foreign.filter(file => file.uncommitted).map(file => file.path);
    if (foreign.length) throw new Error(`En la carpeta del proyecto hay cambios sin registrar que esta sesión no editó (${foreign.slice(0, 5).join(', ')}${foreign.length > 5 ? '…' : ''}). Regístralos o descártalos tú: desde aquí se registraría todo junto.`);
    const message = oneLine(`${place.title}: cambios de la sesión`, 200);
    await this.link.request('branch.commit', { workspaceId: place.project.id, branch, message }, 150_000);
  }

  /**
   * Integra la rama de la sesión. Con la cola de incorporaciones activa en el proyecto, la solicita ahí
   * (`merge.submit`) y queda en cola. Sin cola (lo que el host trae por defecto), usa `branch.integrate`, que
   * también va de una en una, corre las pruebas del proyecto y deshace el merge si fallan o si hay conflicto.
   */
  integrate(sessionId: string): Promise<IntegrateResult> {
    return this.serial(async () => {
      const place = this.place(sessionId); this.idle(place, 'integrar su rama');
      if (place.scope !== 'worktree' || !place.branch) throw new Error('Esta sesión trabaja en la carpeta del proyecto: no tiene una rama propia que integrar. Sus cambios ya están ahí; regístralos con «Cerrar».');
      const { project } = place, changes = await this.changes(place);
      if (!changes.own.length) throw new Error('La rama de la sesión no tiene cambios respecto a la base');
      const status = statusSchema.parse(await this.link.request('merge.status', { workspaceId: project.id }));
      if (!status.available) throw new Error(status.reason || 'El host no puede integrar en este proyecto');
      if (changes.own.some(file => file.uncommitted)) await this.commitPending(place);
      const document = () => this.read(sessionId).catch(() => null);
      if (status.enabled) {
        if (!place.terminalSession) throw new Error('La cola de incorporaciones está activa y esta sesión no tiene una terminal del host desde la que solicitarla');
        await this.link.request('merge.submit', { sessionId: place.terminalSession, summary: oneLine(place.title, 400) });
        const detail = status.auto ? 'En la cola de incorporaciones: entra sola cuando le toque.' : status.orchestrator?.running ? 'En la cola de incorporaciones: la integra la sesión orquestadora.' : 'En la cola de incorporaciones. El proyecto no integra solo ni tiene una sesión orquestadora activa: quedará en cola hasta que haya una.';
        return { outcome: 'queued', detail, document: await document() };
      }
      const result = integrateSchema.parse(await this.link.request('branch.integrate', { workspaceId: project.id, branch: place.branch }, INTEGRATE_TIMEOUT));
      if (result.status === 'merged') return { outcome: 'integrated', detail: result.checks ? `Integrada en ${result.base}; pasaron las pruebas (${result.checks.command}).` : `Integrada en ${result.base}. El proyecto no tiene comando de pruebas.`, document: await document() };
      if (result.status === 'conflict') return { outcome: 'conflict', conflicts: result.conflicts, detail: `Choca con ${result.base} en ${result.conflicts.slice(0, 5).join(', ')}. El merge se deshizo.`, document: await document() };
      const { command, code, timedOut, output } = result.checks;
      return { outcome: 'failed', detail: `Las pruebas fallaron tras el merge (${command}, ${timedOut ? 'tiempo agotado' : `código ${code ?? '?'}`}). El merge se deshizo.${output ? `\n${output.slice(-1500)}` : ''}`, document: await document() };
    });
  }

  /** «Pedir cambios»: el texto ya viene compuesto con los comentarios; va a la conversación de la sesión. */
  async requestChanges(sessionId: string, message: string): Promise<void> {
    const place = this.place(sessionId);
    await this.link.request('chat.send', { workspaceId: place.project.id, nodeId: sessionId, text: message });
  }

  /** Con conflicto: se le pide a la sesión que traiga la base a su rama y lo resuelva. */
  async askToResolve(sessionId: string): Promise<void> {
    const place = this.place(sessionId);
    if (place.scope !== 'worktree' || !place.branch) throw new Error('Esta sesión no tiene una rama propia que pueda chocar con la base');
    const document = await this.read(sessionId);
    const conflicts = document.review?.files.filter(file => file.conflict).map(file => file.path) ?? [];
    await this.link.request('chat.send', { workspaceId: place.project.id, nodeId: sessionId, text: resolveMessage(place.branch, document.base, conflicts, document.queue) });
  }

  async gitSettings(): Promise<GitSettings> {
    return toGitSettings(await this.link.request('merge.status', { workspaceId: this.link.project().id }));
  }
  /** `merge.configure`. Activar la cola instala un guard en el `.git` del proyecto: es una decisión del operador. */
  configureGit(change: GitSettingsChange): Promise<GitSettings> {
    return this.serial(async () => toGitSettings(await this.link.request('merge.configure', { workspaceId: this.link.project().id, ...change })));
  }
}

function toGitSettings(value: unknown): GitSettings {
  const status = statusSchema.parse(value);
  if (!status.available) throw new Error(status.reason || 'El host no puede leer el repositorio del proyecto');
  return { enabled: status.enabled, auto: status.auto ?? false, checks: status.checks ?? { command: '', configured: false }, base: status.base?.branch ?? null };
}

/**
 * Canales IPC de la revisión de sesiones. `handle` ya comprueba el remitente; aquí se valida cada argumento
 * antes de pedirle nada al host.
 */
export function registerSessionReview(handle: (channel: string, run: (...args: unknown[]) => unknown) => void, link: () => ReviewLink) {
  let controller: SessionReviewController | undefined;
  const now = () => (controller ??= new SessionReviewController({
    request: (method, payload, timeoutMs) => link().request(method, payload, timeoutMs), project: () => link().project(), node: id => link().node(id), session: id => link().session(id),
  }));
  const id = (value: unknown): string => { if (typeof value !== 'string' || !/^[\w:-]{1,200}$/.test(value)) throw new Error('Identificador inválido'); return value; };
  const message = (value: unknown): string => { if (typeof value !== 'string' || !value.trim() || value.length > 64 * 1024) throw new Error('Mensaje inválido'); return value; };
  handle('review:read', sessionId => now().read(id(sessionId)));
  handle('review:discard', (sessionId, target) => now().discard(id(sessionId), discardTargetSchema.parse(target)));
  handle('review:commit', sessionId => now().commit(id(sessionId)));
  handle('review:integrate', sessionId => now().integrate(id(sessionId)));
  handle('review:request-changes', (sessionId, text) => now().requestChanges(id(sessionId), message(text)));
  handle('review:resolve', sessionId => now().askToResolve(id(sessionId)));
  handle('review:git-settings', () => now().gitSettings());
  handle('review:configure-git', change => now().configureGit(gitSettingsChangeSchema.parse(change)));
}
