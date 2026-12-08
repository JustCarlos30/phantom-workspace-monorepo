/**
 * La sesión completa en la mesa: lo que el nodo necesita además de la conversación (árbol, esfuerzos, motivo
 * de un catálogo ausente, borrador que sobrevive al desmontaje) y las órdenes fuera del turno (renombrar,
 * archivar y restaurar, cola, conversación nueva, compactar, continuar). La mesa solo engancha lo que devuelve.
 */
import { Button } from '@ds/components/Button';
import { Dialog } from '@ds/components/Dialog';
import { IconButton } from '@ds/components/IconButton';
import { Menu, type MenuEntry } from '@ds/components/Menu';
import { TextArea } from '@ds/components/TextArea';
import { TextField } from '@ds/components/TextField';
import type { CommandHandlers } from '@ds/patterns/mesa';
import { PROVIDER_CAPS, SESSION_PROVIDER_LABEL, SessionTree, type Session, type SessionNodeProps, type SessionProvider } from '@ds/patterns/session';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { effortsFor, EMPTY_SESSIONS_VIEW, modelsNote, type MesaSource, type SessionsView } from '../../data';
import { sessionMenu, type SessionMenuId } from './model';

interface Args {
  source: Pick<MesaSource, 'sessionOps' | 'mode' | 'watching'>;
  /** Cambia cuando la lista de sesiones sin vigilar pudo cambiar fuera de aquí (se cerró Ajustes): se relee. */
  watchingEpoch?: unknown;
  live: readonly Session[];
  /** Lanza una orden y enseña su error si falla. */
  act(work: Promise<unknown>): void;
  fail(error: unknown): void;
}

const NONE: readonly string[] = [];

type Asking = { kind: 'rename'; id: string; text: string } | { kind: 'continue'; id: string; text: string } | { kind: 'archived' };

export function useSessionDesk({ source, live, act, fail, watchingEpoch }: Args) {
  const ops = source.sessionOps;
  const watching = source.watching;
  /* Sesiones sin vigilar: `null` mientras no se ha leído (el menú aún no ofrece cambiarlo). */
  const [muted, setMuted] = useState<readonly string[] | null>(null);
  useEffect(() => {
    if (!watching) return;
    let live = true;
    watching.muted().then((ids) => { if (live) setMuted(ids); }, fail);
    return () => { live = false; };
  }, [watching, watchingEpoch, fail]);
  const [view, setView] = useState<SessionsView>(EMPTY_SESSIONS_VIEW);
  const [asking, setAsking] = useState<Asking | null>(null);
  /* Borradores por sesión: fuera del nodo, que se desmonta al salir de pantalla o al alejar el zoom. */
  const drafts = useRef(new Map<string, string>());
  const liveRef = useRef(live);
  liveRef.current = live;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const run = useCallback((id: string, action: SessionMenuId) => {
    if (!ops) return fail(new Error('Las órdenes de sesión no están conectadas en esta versión de la app'));
    const session = liveRef.current.find((item) => item.id === id);
    if (action === 'rename') return setAsking({ kind: 'rename', id, text: session?.title ?? '' });
    if (action === 'continue') return setAsking({ kind: 'continue', id, text: '' });
    if (action === 'archived') return setAsking({ kind: 'archived' });
    if (action === 'watch') {
      if (!watching || !session) return;
      return act(watching.watch(id, session.title, mutedRef.current?.includes(id) === true).then(setMuted));
    }
    if (action === 'resume') return act(ops.act(id, { type: 'queueSend' }));
    act(ops.act(id, { type: action }));
  }, [ops, act, fail, watching]);

  /** Lo que el nodo de una sesión recibe de más. */
  const nodeProps = useCallback((session: Session): Partial<SessionNodeProps> => {
    const tree = view.trees[session.id];
    const enabled = view.extras.providers;
    return {
      modelsNote: modelsNote(session.provider, view.extras),
      efforts: effortsFor(session, view.extras),
      defaultDraft: drafts.current.get(session.id),
      onDraftChange: (text) => { if (text) drafts.current.set(session.id, text); else drafts.current.delete(session.id); },
      // El agente solo se cambia en una sesión sin conversación; el host rechaza un proveedor deshabilitado.
      ...(source.mode === 'host' ? { providers: enabled && enabled.length > 1 ? enabled : undefined } : {}),
      ...(tree ? { tree: <SessionTree data={tree} /> } : {}),
      ...(ops ? {
        onQueueSend: (queuedId: string) => act(ops.act(session.id, { type: 'queueSend', id: queuedId })),
        onQueueEdit: (queuedId: string) => ops.act(session.id, { type: 'queueTake', id: queuedId }).then((taken) => taken.text, (error: unknown) => { fail(error); }),
      } : {}),
    };
  }, [view, ops, act, fail, source.mode]);

  /** El menú «Más» de la cabecera del nodo. Sin órdenes conectadas, no hay menú. */
  const menu = useCallback((session: Session): ReactNode => {
    if (!ops) return null;
    const items: MenuEntry[] = sessionMenu(session, { compaction: PROVIDER_CAPS[session.provider].compaction, archived: view.archived.length, ...(watching && muted ? { watched: !muted.includes(session.id) } : {}) });
    return (
      <Menu
        aria-label={`Acciones de la sesión ${session.title}`}
        items={items}
        onAction={(key) => run(session.id, String(key) as SessionMenuId)}
        trigger={<IconButton icon="more" size="sm" aria-label={`Acciones de la sesión ${session.title}`} />}
      />
    );
  }, [ops, run, view.archived.length, watching, muted]);

  /** Comandos del registro (`row-menu` de la barra): renombrar, archivar y reanudar la cola. */
  const handlers = useMemo<CommandHandlers>(() => (ops ? {
    'session.rename': (ctx) => ctx.session && run(ctx.session.id, 'rename'),
    'session.archive': (ctx) => ctx.session && run(ctx.session.id, 'archive'),
    'session.resume': (ctx) => {
      if (!ctx.session) return;
      const session = liveRef.current.find((item) => item.id === ctx.session!.id);
      // «Reanudar» es soltar la cola en pausa; sin mensajes en espera no hay nada que reanudar y se dice.
      if (!session?.queue?.length) return fail(new Error('Esta sesión no tiene mensajes en espera que reanudar'));
      run(session.id, 'resume');
    },
  } : {}), [ops, run, fail]);

  const close = () => setAsking(null);
  const archivedButton = view.archived.length > 0 && ops
    ? <Button variant="ghost" icon="inbox" onPress={() => setAsking({ kind: 'archived' })}>{`Archivadas (${view.archived.length})`}</Button>
    : null;

  const overlays = ops && asking ? (
    asking.kind === 'rename' ? (
      <Dialog
        isOpen
        onOpenChange={(open) => { if (!open) close(); }}
        title="Renombrar sesión"
        size="sm"
        actions={<>
          <Button variant="ghost" onPress={close}>Cancelar</Button>
          <Button variant="primary" isDisabled={!asking.text.trim()} onPress={() => { act(ops.act(asking.id, { type: 'rename', title: asking.text.trim() })); close(); }}>Renombrar</Button>
        </>}
      >
        <TextField
          aria-label="Nombre de la sesión"
          autoFocus
          maxLength={120}
          value={asking.text}
          onChange={(text) => setAsking({ ...asking, text })}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !asking.text.trim()) return;
            act(ops.act(asking.id, { type: 'rename', title: asking.text.trim() })); close();
          }}
        />
      </Dialog>
    ) : asking.kind === 'continue' ? (
      <Dialog
        isOpen
        onOpenChange={(open) => { if (!open) close(); }}
        title="Continuar en una sesión nueva"
        description="El resumen que escribas se envía a una sesión nueva con el mismo modelo y los mismos permisos. El historial anterior se conserva."
        actions={<>
          <Button variant="ghost" onPress={close}>Cancelar</Button>
          <Button variant="primary" isDisabled={!asking.text.trim()} onPress={() => { act(ops.act(asking.id, { type: 'continue', summary: asking.text.trim() })); close(); }}>Crear sesión y enviar resumen</Button>
        </>}
      >
        <TextArea aria-label="Resumen para continuar" autoFocus rows={8} value={asking.text} onChange={(text) => setAsking({ ...asking, text })} />
      </Dialog>
    ) : (
      <Dialog
        isOpen
        onOpenChange={(open) => { if (!open) close(); }}
        title="Sesiones archivadas"
        description="Siguen en el host con su conversación. Restaurar las devuelve al lienzo."
        actions={<Button variant="ghost" onPress={close}>Cerrar</Button>}
      >
        {view.archived.length === 0 ? <p>No hay sesiones archivadas.</p> : (
          <ul aria-label="Sesiones archivadas">
            {view.archived.map((item) => (
              <li key={item.id}>
                <Button variant="ghost" icon="refresh" aria-label={`Restaurar ${item.title}`} onPress={() => act(ops.act(item.id, { type: 'restore' }))}>
                  {`${item.title} · ${SESSION_PROVIDER_LABEL[item.provider as SessionProvider]}`}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    )
  ) : null;

  return { sink: setView, view, nodeProps, menu, handlers, overlays, archivedButton, muted: muted ?? NONE };
}
