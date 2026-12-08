/**
 * Lo que el lienzo de la mesa hace con varias cosas a la vez y con el botón derecho: la selección múltiple
 * (mover, cerrar y pasar de espacio en bloque), el menú contextual del fondo y de un nodo, los comentarios y
 * borrar o reordenar espacios. `Mesa.tsx` solo cablea lo que devuelve: las props del `Canvas`, las de la barra
 * superior y lo que flota encima.
 */
import { Button } from '@ds/components/Button';
import { ConfirmDialog } from '@ds/components/Dialog';
import { IconButton } from '@ds/components/IconButton';
import { Menu, type MenuEntry } from '@ds/components/Menu';
import { PopoverPanel } from '@ds/components/Popover';
import { selectionLabel, type CanvasFreeNode, type CanvasHandle, type CanvasHit, type CanvasProps } from '@ds/patterns/canvas';
import type { MesaSpace } from '@ds/patterns/mesa';
import type { Session } from '@ds/patterns/session';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { CanvasCommentDocument } from '../../../shared/canvas-comments';
import type { CommentsSource } from '../../data/source';
import { useCanvasComments } from '../comments/useCanvasComments';
import type { CanvasObjects } from '../objects/useCanvasObjects';
import type { MesaLayout } from '../useLayout';
import * as styles from './canvas.css';
import { dismissPlan, dismissSummary, menuTargets, otherSpaces, removeSpaceSummary, type Target } from './model';

export interface CanvasDeskOptions {
  canvas: RefObject<CanvasHandle | null>;
  layout: MesaLayout;
  objects: CanvasObjects;
  /** Todas las sesiones del proyecto. */
  sessions: readonly Session[];
  /** Los nodos libres que el lienzo pinta ahora (los del espacio en pantalla). */
  nodes: readonly CanvasFreeNode[];
  comments: CommentsSource | undefined;
  commentDocs: readonly CanvasCommentDocument[];
  /** Pega el portapapeles en la ventana. Sin ella, el menú no ofrece «Pegar». */
  paste: (() => Promise<void>) | undefined;
  /** Se puede crear objetos (hay dónde guardarlos). */
  canCreate: boolean;
  /** La herramienta vuelve a Seleccionar. */
  resetTool(): void;
  newSession(at: { x: number; y: number }): void;
  /** Sin ella, no hay terminales que ofrecer. */
  newTerminal: (() => void) | undefined;
  closeSession(id: string): void;
  fail(error: unknown): void;
}

export interface CanvasDesk {
  canvasProps: Pick<CanvasProps, 'selection' | 'onSelectionChange' | 'onNodesMove' | 'onNodesRemove' | 'expandSelection' | 'onPoint' | 'onMenu'>;
  /** La herramienta Comentario tiene dónde guardar. */
  canComment: boolean;
  /** Lo que la barra superior ofrece para el espacio en pantalla. */
  topBar: { onRemoveSpace?: () => void; onSpaceBefore?: () => void; onSpaceAfter?: () => void };
  /** Pins, panel del hilo, barra de la selección, menú y confirmaciones: va justo después del `Canvas`. */
  overlays: ReactNode;
}

type Asking = { what: 'dismiss'; targets: Target[] } | { what: 'space'; id: string; name: string; inside: number };

export function useCanvasDesk({ canvas, layout, objects, sessions, nodes, comments: commentSource, commentDocs, paste, canCreate, resetTool, newSession, newTerminal, closeSession, fail }: CanvasDeskOptions): CanvasDesk {
  const [picked, setPicked] = useState<string[]>([]);
  const [menu, setMenu] = useState<CanvasHit | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  /* El menú se cierra (y `menu` se vacía) antes de que llegue la acción elegida: el punto se guarda aparte. */
  const menuHit = useRef<{ hit: CanvasHit; ids: string[] } | null>(null);
  const spaceId = layout.activeSpaceId ?? '';

  /* Otro lienzo (proyecto o espacio): la selección y el menú eran de aquel. */
  useEffect(() => {
    setPicked([]);
    setMenu(null);
  }, [layout.canvas.key]);

  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const targetOf = useCallback(
    (id: string): Target | undefined => {
      const session = sessions.find((item) => item.id === id);
      if (session) return { id, kind: 'session', title: session.title };
      const doc = objects.doc(id);
      return doc ? { id, kind: doc.kind, title: doc.kind === 'note' ? 'Nota' : doc.title } : undefined;
    },
    [sessions, objects.doc],
  );

  const node = useCallback(
    (id: string) => {
      const box = byId.get(id);
      return box ? { box: { x: box.x, y: box.y, width: box.width, height: box.height }, spaceId } : undefined;
    },
    [byId, spaceId],
  );
  const spaceExists = useCallback((id: string) => layout.spaces.some((space) => space.id === id), [layout.spaces]);
  const commentsView = useCanvasComments({ source: layout.real ? commentSource : undefined, comments: commentDocs, canvas, canvasKey: layout.canvas.key, spaceId: layout.activeSpaceId, spaceExists, node, sessions, onDone: resetTool, fail });

  /* ---------- Selección ---------- */

  const sessionIds = useMemo(() => new Set(sessions.map((session) => session.id)), [sessions]);
  const onNodesMove = useCallback(
    (ids: readonly string[], dx: number, dy: number) => {
      layout.moveSessions(ids.filter((id) => sessionIds.has(id)), dx, dy);
      objects.move(ids, dx, dy);
    },
    [layout.moveSessions, objects.move, sessionIds],
  );
  const dismiss = useCallback(
    (targets: readonly Target[]) => {
      const plan = dismissPlan(targets);
      for (const id of plan.sessions) closeSession(id);
      objects.dismiss([...plan.closed, ...plan.removed]);
      setPicked((current) => current.filter((id) => !targets.some((target) => target.id === id)));
    },
    [closeSession, objects.dismiss],
  );
  /** Uno solo se cierra como con su ✕; varios, con confirmación. */
  const askDismiss = useCallback(
    (ids: readonly string[]) => {
      const targets = ids.flatMap((id) => targetOf(id) ?? []);
      if (targets.length > 1) setAsking({ what: 'dismiss', targets });
      else if (targets.length === 1) dismiss(targets);
    },
    [targetOf, dismiss],
  );
  const moveToSpace = useCallback(
    (ids: readonly string[], to: string) => {
      if (!layout.moveToSpace) return;
      layout.moveToSpace(ids, to).then(() => setPicked((current) => current.filter((id) => !ids.includes(id))), fail);
    },
    [layout.moveToSpace, fail],
  );

  /* ---------- Menú contextual ---------- */

  const destinations = layout.real && layout.moveToSpace ? otherSpaces(layout.spaces, layout.activeSpaceId) : [];
  const menuIds = menu?.nodeId && byId.has(menu.nodeId) ? menuTargets(menu.nodeId, picked) : [];
  const menuTargetsNow = menuIds.flatMap((id) => targetOf(id) ?? []);
  if (menu) menuHit.current = { hit: menu, ids: menuIds };
  const spaceItems = (spaces: readonly MesaSpace[]) => spaces.map((space) => ({ id: `space:${space.id}`, label: space.name }));
  const entries: MenuEntry[] = !menu
    ? []
    : menuTargetsNow.length > 0
      ? [
          ...(commentsView.available && menuTargetsNow.length === 1 ? [{ id: 'comment', label: 'Comentar aquí', icon: 'comment' as const }] : []),
          ...(destinations.length > 0 ? [{ id: 'spaces', title: menuTargetsNow.length > 1 ? `Mover ${menuTargetsNow.length} a` : 'Mover a', items: spaceItems(destinations) }] : []),
          {
            id: 'end',
            'aria-label': 'Cerrar',
            items: [
              {
                id: 'dismiss',
                tone: 'danger' as const,
                icon: menuTargetsNow.length === 1 && menuTargetsNow[0]!.kind !== 'session' && menuTargetsNow[0]!.kind !== 'browser' ? ('trash' as const) : ('x' as const),
                label: menuTargetsNow.length > 1 ? `Cerrar ${menuTargetsNow.length}…` : menuTargetsNow[0]!.kind === 'session' ? 'Cerrar la sesión' : menuTargetsNow[0]!.kind === 'browser' ? 'Cerrar el navegador' : 'Borrar',
              },
            ],
          },
        ]
      : [
          {
            id: 'create',
            title: 'Crear aquí',
            items: [
              { id: 'session', label: 'Sesión', icon: 'bot' as const },
              ...(canCreate ? [{ id: 'note', label: 'Nota', icon: 'note' as const }, { id: 'browser', label: 'Navegador', icon: 'browser' as const }, { id: 'group', label: 'Grupo', icon: 'layers' as const }] : []),
            ],
          },
          /* La terminal nace donde la pone el host: no se promete «aquí». */
          ...(newTerminal ? [{ id: 'terminal', label: 'Terminal nueva', icon: 'terminal' as const }] : []),
          ...(commentsView.available ? [{ id: 'comment', label: 'Comentar aquí', icon: 'comment' as const }] : []),
          ...(paste && canCreate ? [{ id: 'paste', label: 'Pegar aquí', icon: 'copy' as const }] : []),
        ];

  const onAction = (key: string) => {
    const opened = menuHit.current;
    setMenu(null);
    if (!opened) return;
    const { hit, ids: menuIds } = opened;
    const at = { x: hit.x, y: hit.y };
    if (key === 'session') newSession(at);
    else if (key === 'note' || key === 'browser' || key === 'group') objects.create(key, undefined, undefined, at);
    else if (key === 'terminal') newTerminal?.();
    else if (key === 'comment') commentsView.startAt(hit);
    else if (key === 'paste' && paste) {
      objects.pasteAt(at);
      paste().catch(fail);
    } else if (key === 'dismiss') askDismiss(menuIds);
    else if (key.startsWith('space:')) moveToSpace(menuIds, key.slice('space:'.length));
  };

  /* ---------- Espacios ---------- */

  const named = layout.real ? layout.spaces.slice(1) : [];
  const position = named.findIndex((space) => space.id === layout.activeSpaceId);
  const active = position >= 0 ? named[position] : undefined;
  const topBar: CanvasDesk['topBar'] = {
    ...(active && layout.removeSpace
      ? { onRemoveSpace: () => setAsking({ what: 'space', id: active.id, name: active.name, inside: layout.sessions.length + layout.objects.filter((item) => (item.spaceId ?? '') === active.id).length }) }
      : {}),
    ...(layout.shiftSpace && position > 0 ? { onSpaceBefore: () => layout.shiftSpace!(-1) } : {}),
    ...(layout.shiftSpace && position >= 0 && position < named.length - 1 ? { onSpaceAfter: () => layout.shiftSpace!(1) } : {}),
  };

  const bar =
    picked.length > 1 ? (
      <div className={styles.selectionBar} role="toolbar" aria-label="Selección">
        <span className={styles.selectionCount}>{selectionLabel(picked.length)}</span>
        {destinations.length > 0 ? (
          <Menu
            aria-label="Mover la selección a otro espacio"
            onAction={(key) => moveToSpace(picked, String(key).slice('space:'.length))}
            items={spaceItems(destinations)}
            trigger={
              <Button size="sm" variant="ghost" icon="layers">
                Mover a…
              </Button>
            }
          />
        ) : null}
        <Button size="sm" variant="ghost" onPress={() => askDismiss(picked)}>
          Cerrar…
        </Button>
        <IconButton size="sm" icon="x" aria-label="Quitar la selección" onPress={() => setPicked([])} />
      </div>
    ) : null;

  const overlays = (
    <>
      {commentsView.layer}
      {bar}
      <div ref={anchor} className={styles.menuAnchor} style={menu ? { left: menu.clientX, top: menu.clientY } : undefined} />
      <PopoverPanel triggerRef={anchor} isOpen={menu !== null && entries.length > 0} onOpenChange={(open) => !open && setMenu(null)} placement="bottom start" offset={0}>
        <Menu aria-label={menuTargetsNow.length > 0 ? 'Acciones del nodo' : 'Acciones del lienzo'} autoFocus items={entries} onAction={(key) => onAction(String(key))} />
      </PopoverPanel>
      {asking?.what === 'dismiss' ? (
        <ConfirmDialog
          isOpen
          tone="danger"
          title={`¿Cerrar ${asking.targets.length} seleccionados?`}
          description={dismissSummary(asking.targets)}
          confirmLabel={`Cerrar ${asking.targets.length}`}
          cancelLabel="Volver"
          onOpenChange={(open) => !open && setAsking(null)}
          onConfirm={() => {
            dismiss(asking.targets);
            setAsking(null);
          }}
        />
      ) : null}
      {asking?.what === 'space' ? (
        <ConfirmDialog
          isOpen
          tone="danger"
          title={`¿Borrar el espacio «${asking.name}»?`}
          description={removeSpaceSummary(asking.name, asking.inside)}
          confirmLabel="Borrar el espacio"
          cancelLabel="Volver"
          onOpenChange={(open) => !open && setAsking(null)}
          onConfirm={() => {
            const { id } = asking;
            setAsking(null);
            layout.removeSpace?.(id).catch(fail);
          }}
        />
      ) : null}
    </>
  );

  return {
    canvasProps: {
      selection: picked,
      onSelectionChange: setPicked,
      /* En la demo no hay dónde guardar las cajas: la selección no se mueve en bloque. */
      ...(layout.real ? { onNodesMove, expandSelection: objects.expand } : {}),
      onNodesRemove: askDismiss,
      ...(commentsView.available ? { onPoint: commentsView.onPoint } : {}),
      onMenu: setMenu,
    },
    canComment: commentsView.available,
    topBar,
    overlays,
  };
}
