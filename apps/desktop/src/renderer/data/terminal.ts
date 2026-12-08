/**
 * Las terminales en la fuente de la mesa. Una terminal es una sesión más del lienzo (`provider: 'terminal'`):
 * así la barra, los avisos de Phantom, el minimapa y el borde del lienzo la tratan igual que a una conversación.
 * Aquí se adapta el documento del host, se enrutan las órdenes que la mesa da por id de sesión y se ofrece a la
 * vista (`../mesa/terminal`) lo que necesita para montar xterm.
 */
import type { Session } from '@ds/patterns/session';
import type { TerminalBridge } from '../../preload/terminal';
import type { ProjectDocument } from '../../shared/workspace';
import type { SessionPlace } from '../../shared/layout';
import type { TerminalChange, TerminalDecision, TerminalDocument, TerminalSnapshot } from '../../shared/terminal';
import type { MesaSink, MesaSource } from './source';
import { createTerminalStream, type TerminalStream, type TerminalStreamOptions } from './terminal-stream';

type Size = { cols: number; rows: number };

export interface TerminalSource {
  /** Documentos del proyecto abierto. La misma lista mientras nada cambie (sirve a `useSyncExternalStore`). */
  documents(): readonly TerminalDocument[];
  subscribe(listener: () => void): () => void;
  /** `place`: el hueco del lienzo donde nace (y su espacio). */
  create(size?: Size, place?: SessionPlace): Promise<Session>;
  /** Sesión nueva en el mismo nodo, cuando la anterior terminó o se perdió. */
  restart(id: string, size?: Size): Promise<void>;
  /** Termina el proceso; el nodo y su historial se quedan. */
  stop(id: string): Promise<void>;
  /** Termina el proceso y quita el nodo. */
  remove(id: string): Promise<void>;
  /** Contesta la pregunta de la pantalla (confiar en la carpeta o un permiso que el host no retiene). */
  answerScreen(id: string, accept: boolean): Promise<void>;
  configure(id: string, change: TerminalChange): Promise<void>;
  /** Decide un permiso que el host retiene para esta terminal. */
  answerPermission(id: string, requestId: string, decision: TerminalDecision): Promise<void>;
  write(id: string, data: string): Promise<void>;
  resize(id: string, size: Size): Promise<void>;
  tail(id: string, lines: number): Promise<string[]>;
  /** Enlaza una vista montada con la salida de su PTY. */
  open(id: string, view: Pick<TerminalStreamOptions, 'replace' | 'write' | 'onStatus' | 'onError' | 'onReady'>): TerminalStream;
}

const PROCESS: Record<TerminalDocument['process'], NonNullable<Session['terminal']>['process']> = {
  creating: 'connecting', running: 'running', exited: 'exited', lost: 'lost', none: 'lost', failed: 'lost',
};

/** El mensaje que lleva el permiso retenido por el host: `sessionState` lo lee como cualquier permiso pendiente. */
export const TERMINAL_PERMISSION_MESSAGE = 'terminal-permission';

/** De la terminal del host a la sesión que pinta la mesa. Función pura. */
export function toTerminalSession(doc: TerminalDocument, project?: ProjectDocument | null, offline = false): Session {
  const permission = doc.permission?.held ? doc.permission : null;
  return {
    id: doc.id, title: doc.title, provider: 'terminal', view: 'terminal',
    ...(project ? { project: { name: project.name, branch: doc.branch ?? project.branch, ownWorktree: doc.ownWorktree } } : {}),
    ...(offline ? { offline: true } : {}),
    // El host no clasifica el riesgo de un permiso de terminal: se enseña la herramienta y su detalle tal cual.
    messages: permission ? [{ id: TERMINAL_PERMISSION_MESSAGE, role: 'assistant', status: 'streaming', parts: [{ type: 'permission', id: permission.id, tool: permission.tool || 'Herramienta', detail: permission.detail, reason: permission.count > 1 ? `${permission.count} permisos pendientes en esta terminal` : '', danger: false, status: 'pending' }] }] : [],
    terminal: {
      process: PROCESS[doc.process],
      ...(doc.exitCode !== undefined ? { exitCode: doc.exitCode } : {}),
      ...(doc.screen ? { screen: doc.screen } : {}),
      ...(doc.screenReason === 'trust' ? { screenReason: 'trust' as const } : {}),
      tail: [],
      ...(doc.cwd ? { cwd: doc.cwd } : {}),
      size: `${doc.cols} × ${doc.rows}`,
    },
  };
}

/** Envuelve la fuente del host: añade las terminales a las sesiones y atiende sus órdenes. Sin puente, no cambia nada. */
export function withTerminals(source: MesaSource, bridge: TerminalBridge | undefined): MesaSource {
  if (!bridge) return source;
  let docs: readonly TerminalDocument[] = [], projectId: string | null = null, revision = -1;
  const listeners = new Set<() => void>();
  const owns = (id: string) => docs.some(doc => doc.id === id);
  const doc = (id: string) => docs.find(item => item.id === id);
  const terminals: TerminalSource = {
    documents: () => docs,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    create: async (size, place) => toTerminalSession(await bridge.create(size, place)),
    restart: async (id, size) => { await bridge.restart(id, size); },
    stop: bridge.stop, remove: bridge.remove, answerScreen: bridge.answerScreen, configure: bridge.configure,
    answerPermission: bridge.permission, write: bridge.write, resize: bridge.resize, tail: bridge.tail,
    open: (id, view) => createTerminalStream({ ...view, nodeId: id, attach: () => bridge.attach(id), detach: () => { void bridge.detach(id).catch(() => {}); }, subscribe: bridge.onStream }),
  };
  return {
    ...source, terminals,
    connect(sink) {
      let live = true, last: Parameters<NonNullable<MesaSink['workspace']>> | undefined;
      const publish = () => {
        if (!live || !last) return;
        const [project, sessions, status, models] = last;
        const mine = project && project.id === projectId ? docs.map(item => toTerminalSession(item, project, status.state !== 'connected')) : [];
        sink.workspace?.(project, [...sessions, ...mine], status, models);
      };
      const accept = (snapshot: TerminalSnapshot | null) => {
        if (!live || !snapshot || snapshot.revision <= revision) return;
        revision = snapshot.revision; docs = snapshot.terminals; projectId = snapshot.projectId;
        for (const listener of listeners) listener();
        publish();
      };
      const leave = source.connect({ ...sink, workspace: (...args) => { last = args; publish(); } });
      const off = bridge.onUpdate(accept);
      void bridge.snapshot().then(accept).catch(() => {});
      return () => { live = false; off(); leave(); };
    },
    // Lo que la mesa manda a «una sesión» por id: si es una terminal, va a su PTY.
    send: (id, text) => owns(id) ? bridge.write(id, `${text}\r`) : source.send(id, text),
    stop: id => owns(id) ? bridge.stop(id) : source.stop(id),
    closeSession: source.closeSession ? id => owns(id) ? bridge.remove(id) : source.closeSession!(id) : undefined,
    answerPermission: (id, requestId, decision) => {
      if (!owns(id)) return source.answerPermission(id, requestId, decision);
      // El host solo acepta la decisión mientras retiene el permiso; si ya volvió a la terminal, lo dice.
      return doc(id)?.permission?.id === requestId ? bridge.permission(id, requestId, decision) : Promise.reject(new Error('Ese permiso ya no está pendiente'));
    },
  };
}
