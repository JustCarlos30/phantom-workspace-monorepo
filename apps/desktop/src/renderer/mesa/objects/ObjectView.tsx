/**
 * Un objeto del lienzo pintado en su hueco: el nodo del sistema de diseño (nota, imagen, navegador o grupo)
 * dentro de un marco que lo mueve, lo redimensiona y lo selecciona. Lee todo del contexto que monta
 * `useCanvasObjects`: así el `renderNode` del Canvas es estable y solo se repinta lo que cambia.
 */
import { Button } from '@ds/components/Button';
import {
  BrowserNode,
  GROUP_CHIP_SIZE,
  GroupNode,
  ImageNode,
  NoteNode,
  OwnerLine,
  type Box,
  type BrowserAction,
  type CanvasDetail,
  type CanvasHandle,
  type GroupTone,
  type ImageAction,
  type NoteAction,
} from '@ds/patterns/canvas';
import type { AttachmentVia, Session } from '@ds/patterns/session';
import { createContext, memo, useContext, useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import { BROWSER_PARTITION } from '../../../shared/canvas-browser';
import { nudgeOf } from '../../../shared/layout';
import { AgentAnchor, agentViewOf, useAgentView } from '../agent-browser/AgentPages';
import type { BrowserDocument, CanvasObjectDocument, CanvasObjectPatch, GroupDocument, ImageDocument, NoteDocument } from '../../../shared/canvas-objects';
import { membersOf, objectTitle, sessionAt, toBrowser, toGroup, toImage, toNote, type BrowserLive } from './model';
import * as styles from './objects.css';

/** Lo que la página viva deja hacer desde la barra del nodo. */
export interface LiveControls {
  back(): void;
  forward(): void;
  reload(): void;
  stop(): void;
  load(url: string): void;
}

export interface ObjectActions {
  select(id: string | null): void;
  link(id: string, on: boolean): void;
  /** Mueve estos objetos lo mismo. `dropOn`: el primero se soltó sobre esa sesión. */
  move(ids: readonly string[], dx: number, dy: number, dropOn?: string): void;
  /** Un objeto pasa por encima de una sesión mientras se arrastra (o deja de hacerlo). */
  hover(objectId: string, sessionId: string | undefined): void;
  patch(id: string, patch: CanvasObjectPatch): void;
  close(id: string): void;
  remove(id: string): void;
  attach(id: string, sessionId: string, via: AttachmentVia): void;
  pick(id: string | null): void;
  goOwner(id: string): void;
  copyText(text: string): void;
  imageAction(id: string, action: 'open' | 'copy' | 'download'): void;
  navigate(id: string, address: string): void;
  openExternal(url: string): void;
  liveState(id: string, state: BrowserLive | null): void;
  liveControls(id: string, controls: LiveControls | null): void;
  controls(id: string): LiveControls | undefined;
  /** Despierta o duerme la vista de un agente (`../agent-browser`). */
  agentView(id: string, order: 'wake' | 'sleep' | 'compare'): void;
}

export interface ObjectsContextValue {
  docs: ReadonlyMap<string, CanvasObjectDocument>;
  all: readonly CanvasObjectDocument[];
  sessions: readonly Session[];
  sessionBoxes: ReadonlyMap<string, Box>;
  selected: string | null;
  linked: string | null;
  /** Notas recién creadas: nacen editando. */
  fresh: ReadonlySet<string>;
  /** Objeto que está eligiendo sesión. */
  picking: string | null;
  urls: ReadonlyMap<string, string>;
  live: ReadonlyMap<string, BrowserLive>;
  liveBrowser: boolean;
  now: number;
  canvas: RefObject<CanvasHandle | null>;
  act: ObjectActions;
  /** Las sesiones se pueden mover (traen su caja real): un grupo se las lleva. */
  carriesSessions?: boolean;
}

export const ObjectsContext = createContext<ObjectsContextValue | null>(null);

/** Menor caja a la que se deja cada objeto. */
const MIN_SIZE: Record<CanvasObjectDocument['kind'], { width: number; height: number }> = {
  note: { width: 260, height: 220 },
  image: { width: 240, height: 200 },
  browser: { width: 400, height: 320 },
  group: { width: 360, height: 220 },
};

/** Un píxel transparente: el sitio de una imagen mientras llegan sus bytes. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const CONTROL = 'button, a, input, textarea, select, [role="menu"], [role="textbox"], [role="switch"]';
const DRAG_THRESHOLD = 3;

interface FrameProps {
  doc: CanvasObjectDocument;
  detail: CanvasDetail;
  ctx: ObjectsContextValue;
  resizable?: boolean;
  children: ReactNode;
}

/** El marco del objeto: arrastrar por la cabecera lo mueve; el asa de la esquina lo redimensiona. */
function Frame({ doc, detail, ctx, resizable = true, children }: FrameProps) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useRef({ doc, ctx });
  latest.current = { doc, ctx };
  /* Notas e imágenes colgadas de una sesión, y las páginas que abrió una. */
  const ownerId = doc.kind === 'group' ? undefined : doc.owner;
  const ownerBox = ownerId ? ctx.sessionBoxes.get(ownerId) : undefined;
  const mode = ctx.selected === doc.id ? 'selected' : ctx.linked === doc.id ? 'hover' : null;
  const zoom = () => ctx.canvas.current?.getCamera().z ?? 1;

  /** Sigue al puntero hasta que se suelta; `Escape` o un `pointercancel` lo dejan como estaba. */
  const track = (event: ReactPointerEvent, onMove: (dx: number, dy: number) => void, onEnd: (dx: number, dy: number, moved: boolean) => void) => {
    const start = { x: event.clientX, y: event.clientY };
    const z = zoom();
    let moved = false;
    let last = { dx: 0, dy: 0 };
    const move = (next: PointerEvent) => {
      const dx = (next.clientX - start.x) / z;
      const dy = (next.clientY - start.y) / z;
      if (!moved && Math.hypot(next.clientX - start.x, next.clientY - start.y) < DRAG_THRESHOLD) return;
      moved = true;
      last = { dx, dy };
      onMove(dx, dy);
    };
    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      onEnd(last.dx, last.dy, commit && moved);
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const key = (next: KeyboardEvent) => {
      if (next.key === 'Escape') finish(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
  };

  const startMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    const el = root.current;
    /* Solo la cabecera es asa; con la Mano puesta (o Espacio), el arrastre es del lienzo. */
    if (event.button !== 0 || !el || !target.closest('header') || target.closest(CONTROL) || el.closest('[data-hand]')) return;
    const { doc: at, ctx: now } = latest.current;
    /* Un grupo desplegado se lleva lo que encierra; las sesiones, solo si tienen caja propia (en la demo las pone la rejilla). */
    const carried = at.kind === 'group' && !at.collapsed ? membersOf(at, now.all, now.carriesSessions ? now.sessions : [], now.carriesSessions ? now.sessionBoxes : new Map()).map((member) => member.id) : [];
    const elements = [el, ...carried.flatMap((id) => el.ownerDocument.querySelector<HTMLElement>(`[data-canvas-object="${CSS.escape(id)}"], [data-canvas-session="${CSS.escape(id)}"]`) ?? [])];
    const droppable = at.kind === 'note' || at.kind === 'image';
    let over: string | undefined;
    const dropAt = (dx: number, dy: number) => {
      if (!droppable) return undefined;
      const hit = sessionAt({ x: at.x + dx + at.width / 2, y: at.y + dy + at.height / 2 }, now.sessionBoxes);
      return hit && hit !== at.owner ? hit : undefined;
    };
    track(
      event,
      (dx, dy) => {
        el.setAttribute('data-dragging', '');
        for (const item of elements) item.style.transform = `translate(${dx}px, ${dy}px)`;
        const hit = dropAt(dx, dy);
        if (hit !== over) {
          over = hit;
          now.act.hover(at.id, hit);
        }
      },
      (dx, dy, moved) => {
        el.removeAttribute('data-dragging');
        for (const item of elements) item.style.transform = '';
        if (over) now.act.hover(at.id, undefined);
        if (moved) now.act.move([at.id, ...carried], dx, dy, dropAt(dx, dy));
      },
    );
  };

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = root.current;
    if (event.button !== 0 || !el) return;
    event.preventDefault();
    event.stopPropagation();
    const { doc: at, ctx: now } = latest.current;
    const min = MIN_SIZE[at.kind];
    /* La imagen conserva su proporción: manda el ancho. */
    const size = (dx: number, dy: number) => {
      const width = Math.max(min.width, Math.round(at.width + dx));
      const height = at.kind === 'image' ? Math.round((width * at.height) / at.width) : Math.max(min.height, Math.round(at.height + dy));
      return { width, height };
    };
    track(
      event,
      (dx, dy) => {
        const next = size(dx, dy);
        el.setAttribute('data-dragging', '');
        el.style.width = `${next.width}px`;
        el.style.height = `${next.height}px`;
      },
      (dx, dy, moved) => {
        el.removeAttribute('data-dragging');
        el.style.width = '';
        el.style.height = '';
        if (moved) now.act.patch(at.id, size(dx, dy));
      },
    );
  };

  return (
    <div
      ref={root}
      className={styles.object}
      data-canvas-object={doc.id}
      data-kind={doc.kind}
      data-collapsed={doc.kind === 'group' && doc.collapsed ? '' : undefined}
      data-selected={ctx.selected === doc.id ? '' : undefined}
      onPointerDownCapture={() => ctx.act.select(doc.id)}
      onPointerDown={startMove}
      onKeyDown={(event) => {
        if (!(event.target as Element).matches('[data-canvas-node]')) return;
        /* Flechas sobre el nodo enfocado (no dentro de un campo): lo mueven; con Mayús, a pasos largos. */
        const step = event.ctrlKey || event.metaKey || event.altKey ? undefined : nudgeOf(event.key, event.shiftKey);
        if (step) {
          event.preventDefault();
          ctx.act.move([doc.id], step.dx, step.dy);
          return;
        }
        /* Suprimir: borra con Deshacer; el navegador se cierra. */
        if (event.key !== 'Delete') return;
        if (doc.kind === 'browser') ctx.act.close(doc.id);
        else ctx.act.remove(doc.id);
      }}
    >
      {ownerBox && mode ? <OwnerLine from={{ x: 0, y: 0, width: doc.width, height: doc.height }} to={{ ...ownerBox, x: ownerBox.x - doc.x, y: ownerBox.y - doc.y }} mode={mode} /> : null}
      {children}
      {ctx.picking === doc.id ? <SessionPicker doc={doc} ctx={ctx} /> : null}
      {resizable && detail !== 'far' ? <div className={styles.resize} data-canvas-ui="" role="separator" aria-label={`Cambiar el tamaño de ${objectTitle(doc)}`} onPointerDown={startResize} /> : null}
    </div>
  );
}

/** «Colgar de una sesión…»: las sesiones abiertas, a un clic. */
function SessionPicker({ doc, ctx }: { doc: CanvasObjectDocument; ctx: ObjectsContextValue }) {
  return (
    <section className={styles.picker} data-canvas-ui="" aria-label={`Colgar ${objectTitle(doc)} de una sesión`}>
      <p className={styles.pickerTitle}>{ctx.sessions.length ? 'Colgar de la sesión' : 'No hay sesiones abiertas de las que colgarla.'}</p>
      <div className={styles.pickerActions}>
        {ctx.sessions.map((session) => (
          <Button key={session.id} size="sm" variant="secondary" icon="bot" onPress={() => ctx.act.attach(doc.id, session.id, 'mention')}>
            {session.title}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onPress={() => ctx.act.pick(null)}>
          Cancelar
        </Button>
      </div>
    </section>
  );
}

function NoteView({ doc, detail, ctx }: { doc: NoteDocument; detail: CanvasDetail; ctx: ObjectsContextValue }) {
  const { act } = ctx;
  const onAction = (action: NoteAction) => {
    if (action === 'detach') act.patch(doc.id, { owner: null });
    else if (action === 'attach') act.pick(doc.id);
    else if (action === 'go-owner') act.goOwner(doc.id);
    else if (action === 'copy') act.copyText(doc.markdown);
    else if (action === 'close') act.close(doc.id);
    else if (action === 'delete') act.remove(doc.id);
  };
  const fresh = ctx.fresh.has(doc.id);
  return (
    <Frame doc={doc} detail={detail} ctx={ctx}>
      <NoteNode
        /* Recién creada, se monta de nuevo ya editando (cuando la cámara llegó a ella). */
        key={fresh ? 'fresh' : 'note'}
        data-task-id={doc.id}
        note={toNote(doc, ctx.sessions, ctx.now)}
        detail={detail}
        defaultEditing={fresh}
        selected={ctx.selected === doc.id}
        onLink={(on) => act.link(doc.id, on)}
        onChange={(markdown) => act.patch(doc.id, { markdown })}
        onAction={onAction}
      />
    </Frame>
  );
}

function ImageView({ doc, detail, ctx }: { doc: ImageDocument; detail: CanvasDetail; ctx: ObjectsContextValue }) {
  const { act } = ctx;
  const onAction = (action: ImageAction) => {
    if (action === 'open' || action === 'copy' || action === 'download') act.imageAction(doc.id, action);
    else if (action === 'send-to-owner') act.pick(doc.id);
    else if (action === 'go-owner') act.goOwner(doc.id);
    else if (action === 'detach') act.patch(doc.id, { owner: null });
    else if (action === 'close') act.close(doc.id);
    else if (action === 'delete') act.remove(doc.id);
  };
  return (
    <Frame doc={doc} detail={detail} ctx={ctx}>
      <ImageNode
        data-task-id={doc.id}
        image={toImage(doc, ctx.urls.get(doc.id) ?? BLANK, ctx.sessions, ctx.now)}
        detail={detail}
        selected={ctx.selected === doc.id}
        onLink={(on) => act.link(doc.id, on)}
        onWhyChange={(why) => act.patch(doc.id, { why })}
        onAction={onAction}
      />
    </Frame>
  );
}

/** Lo que se usa del `<webview>` de Electron. */
interface WebviewElement extends HTMLElement {
  getURL(): string;
  getTitle(): string;
  isLoading(): boolean;
  canGoBack(): boolean;
  canGoForward(): boolean;
  goBack(): void;
  goForward(): void;
  reload(): void;
  stop(): void;
  loadURL(url: string): Promise<void>;
}

/**
 * La página viva: un `<webview>` en su propia partición, sin preload ni Node (lo fuerza el main en
 * `will-attach-webview`). Solo existe con el nodo cerca y a la vista; al alejarse se desmonta y deja de gastar.
 */
function LivePage({ id, url, act }: { id: string; url: string; act: ObjectActions }) {
  const ref = useRef<WebviewElement>(null);
  /* La dirección inicial no cambia: navegar dentro de la página no debe recargarla al guardarse su URL. */
  const initial = useRef(url);
  const actRef = useRef(act);
  actRef.current = act;
  useEffect(() => {
    const view = ref.current;
    if (!view) return;
    let ready = false;
    /* Antes de `dom-ready` el <webview> no responde a sus métodos: solo se sabe que carga. */
    const report = () =>
      actRef.current.liveState(id, ready ? { url: view.getURL(), title: view.getTitle(), loading: view.isLoading(), canBack: view.canGoBack(), canForward: view.canGoForward() } : { loading: true });
    const onReady = () => {
      ready = true;
      report();
      actRef.current.liveControls(id, {
        back: () => view.goBack(),
        forward: () => view.goForward(),
        reload: () => view.reload(),
        stop: () => view.stop(),
        load: (next) => void view.loadURL(next).catch(() => {}),
      });
    };
    const start = () => report();
    const stop = () => report();
    view.addEventListener('dom-ready', onReady);
    view.addEventListener('did-start-loading', start);
    view.addEventListener('did-stop-loading', stop);
    view.addEventListener('page-title-updated', stop);
    view.addEventListener('did-navigate', stop);
    view.addEventListener('did-navigate-in-page', stop);
    return () => {
      view.removeEventListener('dom-ready', onReady);
      view.removeEventListener('did-start-loading', start);
      view.removeEventListener('did-stop-loading', stop);
      view.removeEventListener('page-title-updated', stop);
      view.removeEventListener('did-navigate', stop);
      view.removeEventListener('did-navigate-in-page', stop);
      actRef.current.liveControls(id, null);
      actRef.current.liveState(id, null);
    };
  }, [id]);
  return <webview ref={ref as RefObject<HTMLWebViewElement | null>} className={styles.webview} src={initial.current} partition={BROWSER_PARTITION} data-canvas-ui="" />;
}

function BrowserView({ doc, detail, onscreen, ctx }: { doc: BrowserDocument; detail: CanvasDetail; onscreen: boolean; ctx: ObjectsContextValue }) {
  const { act } = ctx;
  const live = ctx.live.get(doc.id);
  /* La vista de un agente: su página vive en la capa de `AgentPagesLayer`, despierta aunque el nodo esté lejos. */
  const agent = useAgentView(doc);
  const mounted = !agent && ctx.liveBrowser && detail === 'near' && onscreen && doc.url !== '';
  const onAction = (action: BrowserAction) => {
    if (action === 'open-external') act.openExternal(live?.url ?? doc.url);
    else if (action === 'copy-url') act.copyText(live?.url ?? doc.url);
    else if (action === 'go-owner') act.goOwner(doc.id);
    else if (action === 'wake' || action === 'sleep' || action === 'compare') act.agentView(doc.id, action);
    else if (action === 'close') {
      if (agent) act.agentView(doc.id, 'sleep');
      act.close(doc.id);
    }
  };
  const browser = toBrowser(doc, live, ctx.now, ctx.sessions);
  return (
    <Frame doc={doc} detail={detail} ctx={ctx}>
      <BrowserNode
        data-task-id={doc.id}
        browser={agent ? agentViewOf(browser, doc, agent.awake) : browser}
        detail={detail}
        selected={ctx.selected === doc.id}
        onNavigate={(address) => act.navigate(doc.id, address)}
        onBack={() => act.controls(doc.id)?.back()}
        onForward={() => act.controls(doc.id)?.forward()}
        onReload={() => (live?.loading ? act.controls(doc.id)?.stop() : act.controls(doc.id)?.reload())}
        onAction={onAction}
        live={agent ? (agent.awake ? <AgentAnchor id={doc.id} /> : undefined) : mounted ? <LivePage key={doc.id} id={doc.id} url={doc.url} act={act} /> : undefined}
      />
    </Frame>
  );
}

function GroupView({ doc, detail, ctx }: { doc: GroupDocument; detail: CanvasDetail; ctx: ObjectsContextValue }) {
  const { act } = ctx;
  const members = membersOf(doc, ctx.all, ctx.sessions, ctx.sessionBoxes);
  return (
    <Frame doc={doc} detail={detail} ctx={ctx} resizable={!doc.collapsed}>
      <GroupNode
        group={toGroup(doc, members)}
        detail={detail}
        selected={ctx.selected === doc.id}
        onToggle={(collapsed) => act.patch(doc.id, { collapsed })}
        onRename={(title) => act.patch(doc.id, { title })}
        onTone={(tone: GroupTone) => act.patch(doc.id, { tone })}
        onUngroup={() => act.remove(doc.id)}
      />
    </Frame>
  );
}

/** Caja del nodo libre de un objeto: el grupo plegado ocupa su chip, no su marco. */
export const nodeBox = (doc: CanvasObjectDocument): Box =>
  doc.kind === 'group' && doc.collapsed ? { x: doc.x, y: doc.y, ...GROUP_CHIP_SIZE } : { x: doc.x, y: doc.y, width: doc.width, height: doc.height };

export const ObjectView = memo(function ObjectView({ id, detail, onscreen }: { id: string; detail: CanvasDetail; onscreen: boolean }) {
  const ctx = useContext(ObjectsContext);
  const doc = ctx?.docs.get(id);
  if (!ctx || !doc) return null;
  if (doc.kind === 'note') return <NoteView doc={doc} detail={detail} ctx={ctx} />;
  if (doc.kind === 'image') return <ImageView doc={doc} detail={detail} ctx={ctx} />;
  if (doc.kind === 'browser') return <BrowserView doc={doc} detail={detail} onscreen={onscreen} ctx={ctx} />;
  return <GroupView doc={doc} detail={detail} ctx={ctx} />;
});
