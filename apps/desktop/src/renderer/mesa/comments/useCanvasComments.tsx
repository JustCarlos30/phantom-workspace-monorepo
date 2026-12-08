/**
 * Los comentarios del lienzo en la mesa: clavar un pin en el fondo o sobre un nodo con la herramienta
 * Comentario, leer el hilo, responder, resolver, reabrir, borrar y enviarlo a una sesión. Los guarda el host
 * (`MesaSource.comments`); sin esa fuente (la demo) no se ofrece nada. `Mesa.tsx` solo cablea lo que devuelve.
 *
 * Los pins viven en una capa sobre el lienzo que sigue a la cámara con variables CSS escritas por fotograma:
 * mover o acercar el lienzo no renderiza React.
 */
import { Button } from '@ds/components/Button';
import { IconButton } from '@ds/components/IconButton';
import { Menu } from '@ds/components/Menu';
import { TextArea } from '@ds/components/TextArea';
import { CommentPins, type CanvasHandle, type CanvasHit, type CommentThread } from '@ds/patterns/canvas';
import { sessionState, type Session } from '@ds/patterns/session';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { ASSIGN_AUTHOR, assigneeOf, COMMENT_LIMITS, commentAge, type CanvasCommentDocument } from '../../../shared/canvas-comments';
import type { CommentsSource } from '../../data/source';
import * as styles from './comments.css';
import { placedComments, toThread, type NodeLookup, type PlacedComment } from './model';

export interface CanvasCommentsOptions {
  /** Dónde se guardan. Sin ella, no hay comentarios ni herramienta. */
  source: CommentsSource | undefined;
  /** Todos los hilos del proyecto, en el orden del host. */
  comments: readonly CanvasCommentDocument[];
  canvas: RefObject<CanvasHandle | null>;
  /** Cambia cuando el `Canvas` se remonta (otro proyecto u otro espacio): hay que volver a seguir su cámara. */
  canvasKey: string;
  spaceId: string | undefined;
  spaceExists(id: string): boolean;
  /** Caja y espacio de un nodo que está en el lienzo. */
  node: NodeLookup;
  sessions: readonly Session[];
  /** Se dejó un comentario (o se canceló): la herramienta vuelve a Seleccionar. */
  onDone(): void;
  fail(error: unknown): void;
}

export interface CanvasComments {
  /** Hay dónde guardarlos: la mesa ofrece la herramienta Comentario. */
  available: boolean;
  /** Se pulsó con la herramienta Comentario. */
  onPoint(hit: CanvasHit): void;
  /** Empieza un comentario en ese punto sin pasar por la herramienta (el menú contextual). */
  startAt(hit: CanvasHit): void;
  /** Hilos resueltos del espacio en pantalla, y si se enseñan. */
  resolved: number;
  showResolved: boolean;
  toggleResolved(): void;
  /** La capa de pins y el panel del hilo: va sobre el lienzo. */
  layer: ReactNode;
}

interface Draft {
  nodeId?: string;
  /** Lo que se envía al host: fracción del nodo o punto del plano. */
  x: number;
  y: number;
  /** Dónde se pinta mientras se escribe, en el plano. */
  plane: { x: number; y: number };
}

const vars = (values: Record<string, number>) => Object.fromEntries(Object.entries(values).map(([key, value]) => [`--cm-${key}`, String(value)])) as CSSProperties;
const STAGE_WORD = { open: 'Abierto', assigned: 'Encargado', resolved: 'Resuelto' } as const;

/** Campo de un mensaje: Enter envía, Mayús + Enter salta de línea y Esc lo deja. */
function MessageField({ label, placeholder, action, busy, autoFocus, onSend, onCancel }: { label: string; placeholder: string; action: string; busy: boolean; autoFocus?: boolean; onSend(text: string): void; onCancel?: () => void }) {
  const [value, setValue] = useState('');
  const text = value.trim();
  const send = () => {
    if (!text || busy) return;
    onSend(text);
    setValue('');
  };
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <TextArea
        aria-label={label}
        placeholder={placeholder}
        size="sm"
        rows={2}
        autoResize
        autoFocus={autoFocus}
        value={value}
        onChange={setValue}
        maxLength={COMMENT_LIMITS.text}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            send();
          } else if (event.key === 'Escape' && onCancel) onCancel();
        }}
      />
      <div className={styles.row}>
        <span className={styles.grow} />
        {onCancel ? (
          <Button size="sm" variant="ghost" onPress={onCancel}>
            Cancelar
          </Button>
        ) : null}
        <Button size="sm" variant="primary" type="submit" isDisabled={!text || busy}>
          {action}
        </Button>
      </div>
    </form>
  );
}

export function useCanvasComments({ source, comments, canvas, canvasKey, spaceId, spaceExists, node, sessions, onDone, fail }: CanvasCommentsOptions): CanvasComments {
  const available = source !== undefined;
  const layerRef = useRef<HTMLDivElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  /* La capa sigue a la cámara: variables CSS por fotograma, sin estado. */
  useEffect(() => {
    const handle = canvas.current;
    const el = layerRef.current;
    if (!available || !handle || !el) return;
    return handle.subscribeView(() => {
      const camera = handle.getCamera();
      el.style.setProperty('--cm-x', `${camera.x}px`);
      el.style.setProperty('--cm-y', `${camera.y}px`);
      el.style.setProperty('--cm-z', String(camera.z));
    });
  }, [available, canvas, canvasKey]);

  /* Otro lienzo: lo que estaba abierto era de aquel. */
  useEffect(() => {
    setOpenId(null);
    setDraft(null);
  }, [canvasKey]);

  const placed = useMemo(() => (available ? placedComments(comments, spaceId ?? '', node, spaceExists) : []), [available, comments, spaceId, node, spaceExists]);
  const sessionWord = useCallback(
    (id: string) => {
      const session = sessions.find((item) => item.id === id);
      if (!session) return undefined;
      const state = sessionState(session);
      return { title: session.title, tone: state.tone, word: state.word };
    },
    [sessions],
  );

  /* Los pins se numeran como los nombra el host (#n, su posición en el proyecto): la lista lleva huecos resueltos, que no se pintan. */
  const threads = useMemo(() => {
    const top = Math.max(0, ...placed.map((item) => item.comment.number));
    const list: CommentThread[] = Array.from({ length: top }, (_, index) => ({ id: `hueco-${index}`, author: '', text: '', age: '', resolved: true }));
    for (const { comment } of placed) {
      const thread = toThread(comment, now, sessionWord);
      list[comment.number - 1] = showResolved || comment.id === openId ? { ...thread, resolved: false } : thread;
    }
    return list;
  }, [placed, now, sessionWord, showResolved, openId]);

  /* Un ancla por nodo con hilos y una por hilo del lienzo. */
  const anchors = useMemo(() => {
    const byNode = new Map<string, PlacedComment[]>();
    const loose: PlacedComment[] = [];
    for (const item of placed) {
      if (item.comment.nodeId) byNode.set(item.comment.nodeId, [...(byNode.get(item.comment.nodeId) ?? []), item]);
      else loose.push(item);
    }
    return { byNode: [...byNode], loose };
  }, [placed]);

  const run = useCallback(
    (work: Promise<void>, then?: () => void) => {
      setBusy(true);
      work.then(then, fail).finally(() => setBusy(false));
    },
    [fail],
  );

  const startAt = useCallback(
    (hit: CanvasHit) => {
      if (!source) return;
      /* Solo se clava en lo que el host conoce como nodo (sesión u objeto); sobre una tarea, el pin es del lienzo. */
      const on = hit.nodeId && hit.at && node(hit.nodeId) ? hit.nodeId : undefined;
      setOpenId(null);
      setDraft(on ? { nodeId: on, x: hit.at!.x, y: hit.at!.y, plane: { x: hit.x, y: hit.y } } : { x: Math.round(hit.x), y: Math.round(hit.y), plane: { x: hit.x, y: hit.y } });
    },
    [source, node],
  );

  /* Esc deja el borrador o cierra el hilo; un clic fuera del panel cierra el hilo. */
  useEffect(() => {
    if (!openId && !draft) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (draft) {
        setDraft(null);
        onDone();
      } else setOpenId(null);
    };
    const onDown = (event: PointerEvent) => {
      if (openId && event.target instanceof Element && !event.target.closest('[data-comment-panel], [data-comment-pins], [role="menu"]')) setOpenId(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, [openId, draft, onDone]);

  const open = openId ? placed.find((item) => item.comment.id === openId) : undefined;
  const resolved = placed.filter((item) => item.comment.resolved).length;

  const panel = (item: PlacedComment) => {
    const { comment } = item;
    const assigned = assigneeOf(comment);
    const stage = comment.resolved ? 'resolved' : assigned || comment.handoff ? 'assigned' : 'open';
    const targets = sessions.filter((session) => session.provider !== 'terminal');
    const handoff = comment.handoff;
    return (
      <section className={styles.panel} role="dialog" aria-label={`Comentario ${comment.number}`} data-comment-panel="">
        <div className={styles.panelHead}>
          <span className={styles.grow}>
            #{comment.number} · {STAGE_WORD[stage]}
            {stage === 'assigned' && assigned ? ` a ${sessionWord(assigned.sessionId)?.title ?? assigned.title}` : ''}
          </span>
          <IconButton size="sm" icon="x" aria-label="Cerrar el comentario" onPress={() => setOpenId(null)} />
        </div>
        <ol className={styles.messages}>
          {comment.messages.map((message) => (
            <li key={message.id} className={styles.message} data-kind={message.author === ASSIGN_AUTHOR ? 'assign' : undefined}>
              <span className={styles.messageMeta}>
                <span>{message.author}</span>
                <span>{commentAge(message.createdAt, now)}</span>
              </span>
              <p className={styles.messageText}>{message.author === ASSIGN_AUTHOR ? message.text.replace(/ · sesión \S+$/, '') : message.text}</p>
            </li>
          ))}
        </ol>
        {handoff ? (
          <p className={styles.note}>
            {handoff.status === 'failed' || handoff.status === 'uncertain' ? `Phantom no lo recibió bien: ${handoff.error ?? 'sin motivo'}` : handoff.status === 'sending' ? 'Enviándolo a Phantom…' : 'Phantom lo tiene.'}
          </p>
        ) : null}
        {comment.resolved ? null : (
          <MessageField label={`Responder al comentario ${comment.number}`} placeholder="Responder…" action="Responder" busy={busy} onSend={(text) => run(source!.run({ type: 'reply', id: comment.id, text }))} />
        )}
        <div className={styles.row}>
          {comment.resolved ? (
            <Button size="sm" variant="secondary" isDisabled={busy} onPress={() => run(source!.run({ type: 'resolve', id: comment.id, resolved: false }))}>
              Reabrir
            </Button>
          ) : (
            <>
              <Menu
                aria-label="Enviar a una sesión"
                placement="top start"
                onAction={(key) => run(source!.run({ type: 'assign', id: comment.id, sessionId: String(key) }))}
                items={targets.map((session) => ({ id: session.id, label: session.title, icon: 'bot' as const }))}
                trigger={
                  <Button size="sm" variant="secondary" icon="bot" isDisabled={busy || targets.length === 0}>
                    Enviar a una sesión
                  </Button>
                }
              />
              <Button size="sm" variant="ghost" icon="check" isDisabled={busy} onPress={() => run(source!.run({ type: 'resolve', id: comment.id, resolved: true }), () => setOpenId(null))}>
                Resolver
              </Button>
            </>
          )}
          <span className={styles.grow} />
          <IconButton size="sm" icon="trash" aria-label={`Borrar el comentario ${comment.number}`} isDisabled={busy} onPress={() => run(source!.run({ type: 'remove', id: comment.id }), () => setOpenId(null))} />
        </div>
        {!comment.resolved && targets.length === 0 ? <p className={styles.note}>No hay sesiones abiertas a las que enviarlo.</p> : null}
      </section>
    );
  };

  const pinsOf = (items: readonly PlacedComment[], at: (item: PlacedComment) => { x: number; y: number }) => {
    const own = new Map(items.map((item) => [item.comment.id, at(item)]));
    return threads.map((thread) => (own.has(thread.id) ? { ...thread, at: own.get(thread.id)! } : thread));
  };

  const layer = available ? (
    <div ref={layerRef} className={styles.layer} data-canvas-comments="">
      {anchors.byNode.map(([id, items]) => {
        const box = node(id)?.box;
        if (!box) return null;
        return (
          <div key={id} className={styles.anchor} style={vars({ px: box.x, py: box.y, w: box.width, h: box.height })} data-comment-pins="">
            <CommentPins threads={pinsOf(items, (item) => ({ x: item.comment.x, y: item.comment.y }))} active={openId ?? undefined} onPick={(thread) => setOpenId((current) => (current === thread ? null : thread))} />
          </div>
        );
      })}
      {anchors.loose.map((item) => (
        <div key={item.comment.id} className={styles.anchor} style={vars({ px: item.x, py: item.y })} data-comment-pins="">
          <CommentPins threads={pinsOf([item], () => ({ x: 0, y: 0 }))} active={openId ?? undefined} onPick={(thread) => setOpenId((current) => (current === thread ? null : thread))} />
        </div>
      ))}
      {open ? (
        <div className={styles.anchor} style={vars({ px: open.x, py: open.y })}>
          {panel(open)}
        </div>
      ) : null}
      {draft ? (
        <div className={styles.anchor} style={vars({ px: draft.plane.x, py: draft.plane.y })}>
          <span className={styles.draft} aria-hidden="true" />
          <section className={styles.panel} role="dialog" aria-label="Comentario nuevo" data-comment-panel="">
            <MessageField
              label="Comentario nuevo"
              placeholder="Qué hay que mirar aquí…"
              action="Comentar"
              busy={busy}
              autoFocus
              onCancel={() => {
                setDraft(null);
                onDone();
              }}
              onSend={(text) =>
                run(source!.run({ type: 'add', ...(draft.nodeId ? { nodeId: draft.nodeId } : {}), x: draft.x, y: draft.y, ...(spaceId && !draft.nodeId ? { spaceId } : {}), text }), () => {
                  setDraft(null);
                  onDone();
                })
              }
            />
            <p className={styles.note}>Nombra a @phantom en el texto para que lo atienda Phantom; o envíalo después a una sesión.</p>
          </section>
        </div>
      ) : null}
    </div>
  ) : null;

  return { available, onPoint: startAt, startAt, resolved, showResolved, toggleResolved: useCallback(() => setShowResolved((value) => !value), []), layer };
}
