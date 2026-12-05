import { useState, type ComponentProps, type ReactNode } from 'react';
import { Button as AriaButton, Input as AriaInput, TextField as AriaTextField } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import { IconButton } from '../../components/IconButton/IconButton';
import { Menu, type MenuEntry } from '../../components/Menu/Menu';
import { StatusDot } from '../../components/Status/Status';
import { cx } from '../../components/cx';
import './canvas.tokens.css';
import { NodeHead, type NodeHeadState } from './NodeHead';
import { ASKABLE_WORD, liveThreads, threadStage, threadSummary, type AskableKind, type CommentThread, type OwnerView } from './objects';
import type { CanvasDetail } from './types';
import styles from './ObjectNode.module.css';

/* ---------- Chip «de <sesión>» ---------- */

export interface OwnerChipProps {
  owner: OwnerView;
  /** Lleva a la sesión. Sin él, el chip solo informa. */
  onPress?: () => void;
  /** Encender la línea hasta la sesión mientras el cursor o el foco están en el chip. */
  onLink?: (on: boolean) => void;
}

/** «de <sesión>», con el punto de su estado: de quién es este objeto. Pulsarlo lleva a la sesión. */
export function OwnerChip({ owner, onPress, onLink }: OwnerChipProps) {
  const content = (
    <>
      <StatusDot status={owner.tone} live className={styles.ownerdot} />
      <span className={styles.ownerof}>de</span>{' '}
      <span className={styles.ownername}>{owner.title}</span>
    </>
  );
  if (!onPress) {
    return (
      <span className={styles.owner} title={`De ${owner.title} · ${owner.word}`}>
        {content}
      </span>
    );
  }
  return (
    <AriaButton
      className={styles.owner}
      aria-label={`De ${owner.title}, ${owner.word}. Ir a la sesión`}
      onPress={onPress}
      onHoverChange={onLink}
      onFocusChange={onLink}
    >
      {content}
    </AriaButton>
  );
}

/* ---------- Comentarios ---------- */

const STAGE_WORD = { open: 'Abierto', assigned: 'Encargado', resolved: 'Resuelto' } as const;

export interface ThreadHandlers {
  /** Encargar el arreglo (`canvas review`): a la sesión dueña si la hay; si no, a Titi. Pide tu sí. */
  onAssign?: (id: string) => void;
  onResolve?: (id: string) => void;
  /** Ver el hilo o lo que se encargó. */
  onOpenThread?: (id: string) => void;
}

/**
 * La lista de hilos de un objeto: qué se pidió, a quién se encargó y cómo acabó. Es la misma pieza para el
 * pin del lienzo y para cualquier objeto; los resueltos se pliegan al final.
 */
export function CommentThreads({
  threads,
  assignTo,
  onAssign,
  onResolve,
  onOpenThread,
  active,
}: { threads: readonly CommentThread[]; assignTo?: string; active?: string } & ThreadHandlers) {
  const [showResolved, setShowResolved] = useState(false);
  const open = threads.filter((thread) => threadStage(thread) !== 'resolved');
  const resolved = threads.filter((thread) => threadStage(thread) === 'resolved');
  const shown = showResolved ? threads : open;
  return (
    <section className={styles.threads} aria-label="Comentarios">
      {shown.length ? (
        <ol className={styles.threadlist}>
          {shown.map((thread) => {
            const stage = threadStage(thread);
            const number = threads.indexOf(thread) + 1;
            return (
              <li key={thread.id} className={styles.thread} data-stage={stage} data-active={active === thread.id || undefined}>
                <span className={styles.pinmark} data-stage={stage} aria-hidden="true">
                  {number}
                </span>
                <div className={styles.threadmain}>
                  <p className={styles.threadtext}>{thread.text}</p>
                  <p className={styles.threadmeta}>
                    <span>{thread.author}</span>
                    <span>{thread.age}</span>
                    {thread.replies ? <span>{thread.replies === 1 ? '1 respuesta' : `${thread.replies} respuestas`}</span> : null}
                  </p>
                  {stage === 'assigned' && thread.assignee ? (
                    <p className={styles.threadoutcome}>
                      <Icon name={thread.assignee.kind === 'titi' ? 'sparkles' : 'bot'} size="sm" className={styles.dimicon} />
                      <span className={styles.ink2}>A {thread.assignee.title}</span>
                      {thread.outcome ? (
                        <span className={styles.outcome} data-tone={thread.outcome.tone}>
                          {thread.outcome.tone === 'done' ? <Icon name="check" size="sm" className={styles.dimicon} /> : <StatusDot status={thread.outcome.tone} live />}
                          {thread.outcome.word}
                        </span>
                      ) : null}
                    </p>
                  ) : stage === 'resolved' ? (
                    <p className={styles.threadoutcome}>
                      <Icon name="check" size="sm" className={styles.dimicon} />
                      <span className={styles.ink2}>{thread.assignee ? `Resuelto por ${thread.assignee.title}` : STAGE_WORD.resolved}</span>
                    </p>
                  ) : null}
                </div>
                <div className={styles.threadactions}>
                  {stage === 'open' ? (
                    <>
                      <Button size="sm" variant="secondary" onPress={() => onAssign?.(thread.id)} aria-label={`Encargar el comentario ${number} a ${assignTo ?? 'Titi'}`}>
                        Encargar
                      </Button>
                      <IconButton size="sm" icon="check" aria-label={`Resolver el comentario ${number}`} onPress={() => onResolve?.(thread.id)} />
                    </>
                  ) : stage === 'assigned' ? (
                    <Button size="sm" variant="ghost" onPress={() => onOpenThread?.(thread.id)} aria-label={`Ver lo encargado del comentario ${number}`}>
                      Ver
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={styles.threadsempty}>{resolved.length ? 'Nada abierto.' : 'Sin comentarios. Pulsa C y clava uno donde haga falta.'}</p>
      )}
      {resolved.length ? (
        <Button size="sm" variant="ghost" iconEnd={showResolved ? 'chevron-up' : 'chevron-down'} onPress={() => setShowResolved((value) => !value)} className={styles.threadsmore}>
          {showResolved ? 'Ocultar resueltos' : resolved.length === 1 ? '1 resuelto' : `${resolved.length} resueltos`}
        </Button>
      ) : null}
    </section>
  );
}

/** Los pins numerados sobre el contenido. Los resueltos no se clavan. */
export function CommentPins({ threads, active, onPick }: { threads: readonly CommentThread[]; active?: string; onPick?: (id: string) => void }) {
  return (
    <div className={styles.pins}>
      {threads.map((thread, index) => {
        const stage = threadStage(thread);
        if (!thread.at || stage === 'resolved') return null;
        return (
          <AriaButton
            key={thread.id}
            className={styles.pin}
            data-stage={stage}
            data-active={active === thread.id || undefined}
            style={{ left: `${thread.at.x * 100}%`, top: `${thread.at.y * 100}%` }}
            aria-label={`Comentario ${index + 1}, ${STAGE_WORD[stage].toLowerCase()}: ${thread.text}`}
            onPress={() => onPick?.(thread.id)}
          >
            {index + 1}
          </AriaButton>
        );
      })}
    </div>
  );
}

/* ---------- Preguntar ---------- */

/** La entrada del menú, la misma en todos los objetos (grupo incluido): siempre la primera. */
export const ASK_MENU: MenuEntry = { id: 'ask', items: [{ id: 'ask', label: 'Preguntar…', icon: 'help', shortcut: '?' }] };

/**
 * El campo de «Preguntar»: una pregunta, un turno, solo lectura. `Enter` pregunta y `Esc` lo deja. La
 * respuesta no va aquí: nace como nota junto al objeto.
 */
export function AskField({ kind, title, onAsk, onCancel, className }: { kind: AskableKind; title: string; onAsk: (question: string) => void; onCancel: () => void; className?: string }) {
  const [question, setQuestion] = useState('');
  const send = () => {
    const value = question.trim();
    if (value) onAsk(value);
  };
  return (
    <div className={cx(styles.ask, className)}>
      <div className={styles.askrow}>
        <Icon name="help" size="sm" className={styles.dimicon} />
        <AriaTextField className={styles.askfield} aria-label={`Pregunta sobre ${title}`} value={question} onChange={setQuestion} autoFocus>
          <AriaInput
            className={styles.askinput}
            placeholder={`¿Qué quieres saber de esta ${ASKABLE_WORD[kind]}?`}
            onKeyDown={(event) => {
              if (event.key === 'Enter') send();
              if (event.key === 'Escape') onCancel();
              event.stopPropagation();
            }}
          />
        </AriaTextField>
        <Button size="sm" variant="secondary" isDisabled={!question.trim()} onPress={send}>
          Preguntar
        </Button>
        <IconButton size="sm" icon="x" aria-label="Dejar la pregunta" onPress={onCancel} />
      </div>
      <p className={styles.askhint}>Un turno, solo lectura. La respuesta queda como nota colgada de {kind === 'group' ? 'él' : 'ella'}.</p>
    </div>
  );
}

/* ---------- La caja común ---------- */

/** La línea de estado de un objeto: la de `NodeHead`. */
export type ObjectStateLine = NodeHeadState;

export interface ObjectNodeProps extends Omit<ComponentProps<'article'>, 'children' | 'title'> {
  kind: 'browser' | 'note' | 'image' | 'compare';
  icon: IconName;
  title: string;
  /** Lo que lee un lector de pantalla después del título. */
  description?: string;
  detail?: CanvasDetail;
  state?: ObjectStateLine;
  age?: string;
  owner?: OwnerView;
  onOwnerPress?: () => void;
  /** Línea hasta la sesión encendida (cursor sobre el nodo o el chip, o seleccionado). */
  onLink?: (on: boolean) => void;
  selected?: boolean;
  threads?: readonly CommentThread[];
  /** Hilos desplegados abajo (cerca). Controlado; sin él, el nodo lo lleva. */
  threadsOpen?: boolean;
  onThreadsOpenChange?: (open: boolean) => void;
  /** Hilo marcado (se pulsó su pin). */
  activeThread?: string;
  threadHandlers?: ThreadHandlers;
  /** Menú de la cabecera. Las mismas palabras en los tres objetos: Cerrar oculta, Borrar destruye con deshacer. */
  menu?: MenuEntry[];
  onMenuAction?: (id: string) => void;
  /** «Preguntar…»: con él, el menú lo ofrece primero y el campo se abre bajo la cabecera (cerca). */
  onAsk?: (question: string) => void;
  /** Empieza con el campo de «Preguntar» abierto. */
  defaultAsking?: boolean;
  /** Barra bajo la cabecera, solo cerca (la del navegador). */
  toolbar?: ReactNode;
  /** Lo que pinta el objeto en la banda actual. */
  children: ReactNode;
  /** Pie fijo (mid y far): la frase de lo que hay, o el verbo. */
  footer?: ReactNode;
  /** La superficie del cuerpo: `well` hundida (páginas, imágenes), `surface` opaca (notas). */
  bodyPlane?: 'well' | 'surface';
}

/**
 * La caja de todo lo que vive en el lienzo y no es una sesión: navegador, nota, imagen y la rejilla de
 * comparar. Misma anatomía que `SessionNode`: cabecera con marca, título y línea de estado; chip del
 * dueño; comentarios y menú a la derecha; cuerpo por banda. El estado lo da cada objeto, no se deduce aquí.
 *
 * @status alpha
 */
export function ObjectNode({
  kind,
  icon,
  title,
  description,
  detail = 'near',
  state,
  age,
  owner,
  onOwnerPress,
  onLink,
  selected = false,
  threads = [],
  threadsOpen,
  onThreadsOpenChange,
  activeThread,
  threadHandlers,
  menu,
  onMenuAction,
  onAsk,
  defaultAsking = false,
  toolbar,
  children,
  footer,
  bodyPlane = 'well',
  className,
  ...rest
}: ObjectNodeProps) {
  const [ownOpen, setOwnOpen] = useState(false);
  const [asking, setAsking] = useState(defaultAsking);
  const items = onAsk ? [ASK_MENU, ...(menu ?? [])] : menu;
  const open = threadsOpen ?? ownOpen;
  const setOpen = (value: boolean) => {
    setOwnOpen(value);
    onThreadsOpenChange?.(value);
  };
  const pending = liveThreads(threads);
  const summary = threadSummary(threads);
  const near = detail === 'near';
  const label = [title, description, state?.word, owner ? `de ${owner.title}` : null, pending.length ? `${pending.length} comentarios abiertos` : null].filter(Boolean).join(', ');

  return (
    <article
      {...rest}
      aria-label={label}
      tabIndex={0}
      data-canvas-node=""
      data-kind={kind}
      data-detail={detail}
      data-selected={selected || undefined}
      className={cx(styles.node, className)}
      onPointerEnter={(event) => {
        onLink?.(true);
        rest.onPointerEnter?.(event);
      }}
      onPointerLeave={(event) => {
        onLink?.(false);
        rest.onPointerLeave?.(event);
      }}
      onKeyDown={(event) => {
        if (onAsk && near && event.key === '?' && event.target === event.currentTarget) {
          event.preventDefault();
          setAsking(true);
        }
        rest.onKeyDown?.(event);
      }}
    >
      <NodeHead
        icon={icon}
        title={title}
        detail={detail}
        state={state}
        age={age}
        extra={owner ? <OwnerChip owner={owner} onPress={near ? onOwnerPress : undefined} onLink={onLink} /> : null}
        controls={
          <>
            {pending.length ? (
              <Button variant={open ? 'secondary' : 'ghost'} size="sm" icon="comment" aria-expanded={open} aria-label={`${pending.length} comentarios: ${summary}`} onPress={() => setOpen(!open)}>
                {pending.length}
              </Button>
            ) : threads.length ? (
              <IconButton variant={open ? 'secondary' : 'ghost'} size="sm" icon="comment" aria-expanded={open} aria-label={`Comentarios: ${summary}`} onPress={() => setOpen(!open)} />
            ) : null}
            {items?.length ? <Menu placement="bottom end" items={items} onAction={(key) => (key === 'ask' ? setAsking(true) : onMenuAction?.(String(key)))} trigger={<IconButton icon="more" size="sm" aria-label={`Más acciones de ${title}`} />} /> : null}
          </>
        }
        glance={
          pending.length ? (
            <span className={styles.count} aria-hidden="true">
              <Icon name="comment" size="lg" />
              {pending.length}
            </span>
          ) : null
        }
      />
      {near && asking && onAsk ? (
        <AskField
          kind={kind === 'compare' ? 'browser' : kind}
          title={title}
          onCancel={() => setAsking(false)}
          onAsk={(question) => {
            setAsking(false);
            onAsk(question);
          }}
        />
      ) : null}
      {near && toolbar ? <div className={styles.toolbar}>{toolbar}</div> : null}
      <div className={styles.body} data-plane={bodyPlane}>
        {children}
      </div>
      {near && open ? (
        <div className={styles.drawer}>
          <CommentThreads threads={threads} assignTo={owner?.title} active={activeThread} {...threadHandlers} />
        </div>
      ) : null}
      {!near && (footer || summary) ? (
        <footer className={styles.foot}>
          {footer}
          {detail === 'mid' && summary ? (
            <span className={styles.footmeta}>
              <Icon name="comment" size="lg" className={styles.dimicon} /> {summary}
            </span>
          ) : null}
        </footer>
      ) : null}
    </article>
  );
}

/** Botón a la escala del plano (mid y far): un `Button` normal no se alcanza a esa distancia. */
export function PlaneAction({ children, onPress, quiet, label }: { children: ReactNode; onPress?: () => void; quiet?: boolean; label?: string }) {
  return (
    <AriaButton className={styles.act} data-quiet={quiet || undefined} onPress={onPress} aria-label={label}>
      {children}
    </AriaButton>
  );
}
