import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Dialog as AriaDialog, Button as AriaButton, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { ConfirmDialog } from '../../components/Dialog/Dialog';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { ProgressBar } from '../../components/ProgressBar/ProgressBar';
import { SegmentedControl, type SegmentedOption } from '../../components/SegmentedControl/SegmentedControl';
import { StatusDot, type StatusKey } from '../../components/Status/Status';
import { usePrefersReducedMotion } from '../../internal/usePrefersReducedMotion';
import { SESSION_PROVIDER_ICON, SESSION_PROVIDER_LABEL } from '../session/model';
import { DiffFile, type DiffMode, type LineSelection, type ReviewComment } from './DiffFile';
import { fileDir, fileName, fileStats, linesLabel, reviewGroups, reviewTotals, riskOf, type Review, type ReviewFile } from './model';
import * as styles from './Review.css';

export type { ReviewComment } from './DiffFile';

export interface ReviewSheetProps {
  review: Review;
  isOpen: boolean;
  /** El nodo del que nace, en pantalla. La hoja crece desde su marco y vuelve a él al cerrar. */
  origin?: DOMRect | null;
  onClose: () => void;
  /** «Pedir cambios»: los comentarios van a la sesión en un solo mensaje. */
  onRequestChanges?: (comments: ReviewComment[], message: string) => void;
  /** «Incorporar»: aceptar e integrar la rama. Sin él, la hoja no lo ofrece (la sesión no tiene rama propia). */
  onIntegrate?: () => void;
  /** Con conflicto: pedir a la sesión que lo resuelva. */
  onAskToResolve?: () => void;
  /** Revertir un archivo o un bloque en el worktree de la sesión. */
  onDiscard?: (target: { fileId: string; hunkId?: string }) => void;
  /** Los archivos que llevas vistos, cada vez que cambian: la siguiente vuelta los conserva. */
  onViewedChange?: (ids: string[]) => void;
  /**
   * La sesión no espera tu decisión (trabaja, en cola, integrada): la hoja enseña los cambios con su estado,
   * sin comentar, descartar ni incorporar.
   */
  readOnly?: { tone: StatusKey; word: string; reason?: string };
  /** Ruta del archivo en el que abre (el paso que lo editó, por ejemplo). */
  openAt?: string;
  defaultMode?: DiffMode;
}

const MODES: SegmentedOption<DiffMode>[] = [
  { id: 'unified', label: 'Unificado' },
  { id: 'split', label: 'Dividido' },
];

type Outcome = { kind: 'sent'; count: number } | { kind: 'queued' } | { kind: 'resolving' };

/** Distancia bajo el borde superior del código a la que un archivo pasa a ser «el que tienes delante». */
const ACTIVE_LINE = 64;
/** Cuánto se extiende hacia arriba la raíz del observador del archivo activo: «sin límite», en la práctica. */
const ABOVE = 1_000_000;

/**
 * Fotogramas del nacimiento: un recorte que va del marco del nodo a la hoja entera. Sin nodo (o con
 * movimiento reducido), aparece.
 */
function growFrames(sheet: HTMLElement, origin: DOMRect | null | undefined, reduced: boolean): Keyframe[] {
  if (!origin || reduced) return [{ opacity: 0 }, { opacity: 1 }];
  const to = sheet.getBoundingClientRect();
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const from = parseFloat(getComputedStyle(sheet).getPropertyValue('--ph-radius-panel')) * rem || 0;
  const end = getComputedStyle(sheet).borderTopLeftRadius;
  const inset = [origin.top - to.top, to.right - origin.right, to.bottom - origin.bottom, origin.left - to.left].map((value) => `${Math.max(0, value)}px`).join(' ');
  return [
    { clipPath: `inset(${inset} round ${from}px)`, opacity: 0.85 },
    { clipPath: `inset(0px 0px 0px 0px round ${end})`, opacity: 1 },
  ];
}

const durationOf = (element: HTMLElement, token: string) => parseFloat(getComputedStyle(element).getPropertyValue(token)) || 0;

/**
 * La hoja de revisión: nace del nodo de la sesión, sobre la mesa atenuada. Arriba quién y cómo está; a la
 * izquierda el índice en el orden de la historia (lo arriesgado primero); en el centro el código; abajo la
 * franja de decisión: checks, «Pedir cambios» e «Incorporar». Esc la recoge en el nodo.
 *
 * @status alpha
 */
export function ReviewSheet({
  review,
  isOpen,
  origin,
  onClose,
  onRequestChanges,
  onIntegrate,
  onAskToResolve,
  onDiscard,
  onViewedChange,
  readOnly,
  openAt,
  defaultMode = 'unified',
}: ReviewSheetProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const reduced = usePrefersReducedMotion();

  const groups = useMemo(() => reviewGroups(review), [review]);
  const order = useMemo(() => groups.flatMap((group) => group.files), [groups]);
  const totals = useMemo(() => reviewTotals(review), [review]);
  const agent = SESSION_PROVIDER_LABEL[review.provider];

  const [mode, setMode] = useState<DiffMode>(defaultMode);
  const [viewed, setViewed] = useState<ReadonlySet<string>>(
    () => new Set((review.viewed ?? []).filter((id) => !review.files.find((file) => file.id === id)?.changedSinceViewed)),
  );
  const [openOverride, setOpenOverride] = useState<Record<string, boolean>>({});
  const [selection, setSelection] = useState<LineSelection | null>(null);
  const [draft, setDraft] = useState('');
  const [comments, setComments] = useState<ReviewComment[]>([]);
  const [discardedFiles, setDiscardedFiles] = useState<ReadonlySet<string>>(new Set());
  const [discardedHunks, setDiscardedHunks] = useState<ReadonlySet<string>>(new Set());
  const [gaps, setGaps] = useState<ReadonlySet<string>>(new Set());
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set(groups.filter((group) => group.folded).map((group) => group.id)));
  const [active, setActive] = useState<string | undefined>(order[0]?.id);
  const [confirm, setConfirm] = useState<{ fileId: string; hunkId?: string } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [warn, setWarn] = useState(false);

  /* Lo que pulsaste («Pedir cambios», «Incorporar») queda desactivado: el foco pasa a la nota que cuenta qué
     pasó, así se lee y Esc sigue recogiendo la hoja. */
  const noteRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (outcome) noteRef.current?.focus();
  }, [outcome]);

  const viewedChange = useRef(onViewedChange);
  viewedChange.current = onViewedChange;
  useEffect(() => {
    viewedChange.current?.([...viewed]);
  }, [viewed]);

  const conflicts = review.files.filter((file) => file.conflict);
  const live = review.files.filter((file) => !discardedFiles.has(file.id));
  const seen = live.filter((file) => viewed.has(file.id)).length;
  const isOpenFile = (file: ReviewFile) => openOverride[file.id] ?? !(viewed.has(file.id) || file.generated || file.kind === 'deleted');

  /* Nace del nodo. */
  useLayoutEffect(() => {
    if (!isOpen) return;
    closing.current = false;
    const sheet = sheetRef.current;
    if (!sheet) return;
    sheet.animate(growFrames(sheet, origin, reduced), { duration: durationOf(sheet, '--ph-duration-float') * 1.6, easing: getComputedStyle(sheet).getPropertyValue('--ph-ease-out').trim() || 'ease-out' });
    /* Abre en el archivo pedido: desplegado y arriba del todo. */
    const target = openAt ? review.files.find((item) => item.path === openAt) : undefined;
    if (target) {
      setOpenOverride((current) => ({ ...current, [target.id]: true }));
      setActive(target.id);
      requestAnimationFrame(() => codeRef.current?.querySelector<HTMLElement>(`[data-file="${target.id}"]`)?.scrollIntoView({ block: 'start' }));
    }
    /* Solo al abrir: el origen y el archivo no cambian mientras la hoja está encima. */
  }, [isOpen]);

  /* Vuelve al nodo, más deprisa de lo que entró. */
  const requestClose = () => {
    const sheet = sheetRef.current;
    if (closing.current) return;
    closing.current = true;
    const duration = sheet ? durationOf(sheet, '--ph-duration-exit') * 1.6 : 0;
    if (!sheet || duration === 0) return onClose();
    const run = sheet.animate(growFrames(sheet, origin, reduced).reverse(), { duration, easing: 'ease-in', fill: 'forwards' });
    overlayRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration, fill: 'forwards' });
    run.finished.then(onClose, onClose);
  };

  /* El archivo que tienes delante se marca en el índice: el último cuyo borde superior ya pasó la línea de
     ACTIVE_LINE bajo el borde del código (o el primero, si ninguno). Sin trabajo por frame: un
     IntersectionObserver con el código como raíz y su rectángulo convertido en una franja que acaba en esa
     línea y se extiende sin límite hacia arriba. Así «interseca» equivale a «su borde ya pasó la línea», y
     el observador solo avisa cuando un archivo la cruza (también en saltos de scrollIntoView). El margen de
     abajo depende de la altura del código: se rehace solo cuando esta cambia. */
  useEffect(() => {
    const root = codeRef.current;
    if (!isOpen || !root) return;
    const sections = [...root.querySelectorAll<HTMLElement>('[data-file]')];
    const passed = new Set<Element>();
    const pick = () => {
      let current = order[0]?.id;
      for (const section of sections) {
        if (passed.has(section)) current = section.dataset.file;
        else break;
      }
      setActive(current);
    };
    let observer: IntersectionObserver | undefined;
    let height = -1;
    const observe = () => {
      if (root.clientHeight === height) return;
      height = root.clientHeight;
      observer?.disconnect();
      passed.clear();
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) passed.add(entry.target);
            else passed.delete(entry.target);
          }
          pick();
        },
        /* +1: el original contaba «a ACTIVE_LINE o menos» como pasado. */
        { root, rootMargin: `${ABOVE}px 0px ${ACTIVE_LINE + 1 - height}px 0px` },
      );
      for (const section of sections) observer.observe(section);
    };
    const resize = new ResizeObserver(observe);
    resize.observe(root);
    observe();
    pick();
    return () => {
      resize.disconnect();
      observer?.disconnect();
    };
  }, [isOpen, order]);

  const goTo = (id: string) => {
    setOpenOverride((current) => ({ ...current, [id]: true }));
    requestAnimationFrame(() => {
      codeRef.current?.querySelector<HTMLElement>(`[data-file="${id}"]`)?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    });
  };

  const toggleViewed = (id: string, value: boolean) => {
    setViewed((current) => {
      const next = new Set(current);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    });
    /* Marcar como visto pliega el archivo (y desmarcar lo despliega): manda el estado, no lo que tocaste antes. */
    setOpenOverride((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const selectLine = (fileId: string, hunkId: string, index: number, extend: boolean) => {
    setSelection((current) => {
      if (extend && current && current.fileId === fileId && current.hunkId === hunkId) return { ...current, focus: index };
      if (current && current.fileId === fileId && current.hunkId === hunkId && current.anchor === index && current.focus === index) return null;
      return { fileId, hunkId, anchor: index, focus: index };
    });
    if (!extend) setDraft('');
  };

  /* Al cerrar el campo o quitar un comentario, el foco vuelve a la línea (antes de que el campo desaparezca). */
  const focusLine = (fileId: string, hunkId: string, index: number) =>
    codeRef.current?.querySelector<HTMLElement>(`[data-file="${fileId}"] [data-hunk="${hunkId}"] [data-line="${index}"]`)?.focus();

  const cancelComment = () => {
    if (selection) focusLine(selection.fileId, selection.hunkId, Math.max(selection.anchor, selection.focus));
    setSelection(null);
    setDraft('');
  };

  const removeComment = (id: string) => {
    const comment = comments.find((item) => item.id === id);
    if (comment) focusLine(comment.fileId, comment.hunkId, comment.at);
    setComments((current) => current.filter((item) => item.id !== id));
  };

  const addComment = () => {
    if (!selection || !draft.trim()) return;
    const file = review.files.find((item) => item.id === selection.fileId);
    const hunk = file?.hunks.find((item) => item.id === selection.hunkId);
    if (!file || !hunk) return;
    const low = Math.min(selection.anchor, selection.focus);
    const high = Math.max(selection.anchor, selection.focus);
    focusLine(file.id, hunk.id, high);
    setComments((current) => [...current, { id: `c${current.length}-${hunk.id}-${high}`, fileId: file.id, hunkId: hunk.id, at: high, label: linesLabel(hunk.lines, low, high), text: draft.trim() }]);
    setSelection(null);
    setDraft('');
    setOutcome(null);
  };

  const message = (list: ReviewComment[]) =>
    list
      .map((comment) => {
        const file = review.files.find((item) => item.id === comment.fileId);
        return `En ${file ? fileName(file.path) : comment.fileId}, ${comment.label}: ${comment.text}`;
      })
      .join('\n');

  const requestChanges = () => {
    if (!comments.length) return;
    onRequestChanges?.(comments, message(comments));
    setOutcome({ kind: 'sent', count: comments.length });
    setComments([]);
    setWarn(false);
  };

  const integrate = (force = false) => {
    if (comments.length && !force) return setWarn(true);
    onIntegrate?.();
    setOutcome({ kind: 'queued' });
    setWarn(false);
  };

  const discard = () => {
    if (!confirm) return;
    const { fileId, hunkId } = confirm;
    if (hunkId) setDiscardedHunks((current) => new Set(current).add(hunkId));
    else setDiscardedFiles((current) => new Set(current).add(fileId));
    setComments((current) => current.filter((comment) => (hunkId ? comment.hunkId !== hunkId : comment.fileId !== fileId)));
    setSelection((current) => (current && current.fileId === fileId && (!hunkId || current.hunkId === hunkId) ? null : current));
    onDiscard?.(confirm);
  };

  const confirmFile = confirm ? review.files.find((file) => file.id === confirm.fileId) : undefined;
  const confirmNotes = confirm ? comments.filter((comment) => (confirm.hunkId ? comment.hunkId === confirm.hunkId : comment.fileId === confirm.fileId)).length : 0;

  /* El estado de la cabecera sigue al de la sesión: lo que hiciste aquí cambia lo que es. */
  const state: { tone: StatusKey; word: string; reason: string } = readOnly
    ? { tone: readOnly.tone, word: readOnly.word, reason: readOnly.reason ?? '' }
    : outcome?.kind === 'sent'
      ? { tone: 'working', word: 'Trabajando', reason: `Corrige ${outcome.count} ${outcome.count === 1 ? 'comentario' : 'comentarios'}` }
      : outcome?.kind === 'resolving'
        ? { tone: 'working', word: 'Trabajando', reason: `Resuelve el conflicto con ${review.base}` }
        : outcome?.kind === 'queued'
          ? { tone: 'paused', word: 'En cola', reason: `Espera su turno para integrarse en ${review.base}` }
          : conflicts.length
            ? { tone: 'error', word: 'Conflicto', reason: 'La rama no entró' }
            : { tone: 'attention', word: 'Para revisar', reason: '' };

  const integrationLine =
    outcome?.kind === 'queued' ? (
      <span className={styles.integration}>
        <Icon name="clock" size="sm" /> En cola para integrar en {review.base}
      </span>
    ) : conflicts.length ? (
      <span className={styles.integration} data-tone="error">
        <Icon name="error" size="sm" /> Choca con {review.base} en {conflicts.map((file) => fileName(file.path)).join(', ')}
      </span>
    ) : review.integration === 'ready' ? (
      <span className={styles.integration}>
        <Icon name="branch" size="sm" /> Lista para integrar en {review.base}
      </span>
    ) : null;

  const settled = outcome?.kind === 'queued' || outcome?.kind === 'resolving';

  return (
    <ModalOverlay
      ref={overlayRef}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) requestClose();
      }}
      isDismissable={false}
      className={styles.overlay}
      data-keys="review"
    >
      <Modal ref={sheetRef} className={styles.sheet}>
        <AriaDialog className={styles.dialog} aria-label={`Revisión de ${review.title}`}>
          <header className={styles.head}>
            <div className={styles.titleline}>
              <Icon name={SESSION_PROVIDER_ICON[review.provider]} className={styles.brand} label={agent} />
              <Heading slot="title" level={2} className={styles.title}>
                {review.title}
              </Heading>
              <span className={styles.branch}>
                <Icon name="branch" size="sm" />
                {review.branch}
                <span className={styles.base}>→ {review.base}</span>
              </span>
              <div className={styles.tools}>
                <SegmentedControl aria-label="Vista del diff" size="sm" options={MODES} value={mode} onChange={setMode} />
                <IconButton icon="x" size="sm" aria-label="Cerrar la revisión (Esc)" onPress={requestClose} />
              </div>
            </div>
            <div className={styles.stateline}>
              <span className={styles.state} data-tone={state.tone}>
                {state.tone === 'paused' ? <StatusDot status="paused" /> : <StatusDot status={state.tone} live={state.tone === 'working'} />}
                {state.word}
              </span>
              <span className={styles.reason}>
                {state.reason ? (
                  state.reason
                ) : (
                  <>
                    {totals.files} archivos · <span className={styles.add}>+{totals.added}</span> <span className={styles.del}>−{totals.removed}</span>
                  </>
                )}
              </span>
              <span className={styles.progress}>
                <ProgressBar aria-label="Archivos vistos" value={seen} maxValue={Math.max(1, live.length)} size="sm" className={styles.progressbar} />
                {seen} de {live.length} vistos
              </span>
            </div>
          </header>

          <div className={styles.body}>
            <nav className={styles.index} aria-label="Archivos de la revisión">
              {review.goal ? (
                <section className={styles.goal}>
                  <p className={styles.label}>Lo que pediste</p>
                  <p className={styles.goaltext}>{review.goal}</p>
                </section>
              ) : null}
              {groups.map((group) => {
                const closed = folded.has(group.id);
                return (
                  <section key={group.id} className={styles.group} data-risk={group.id === 'risk' || undefined}>
                    <AriaButton
                      className={styles.grouphead}
                      aria-expanded={!closed}
                      onPress={() =>
                        setFolded((current) => {
                          const next = new Set(current);
                          if (closed) next.delete(group.id);
                          else next.add(group.id);
                          return next;
                        })
                      }
                    >
                      {group.id === 'risk' ? <Icon name="warning" size="sm" className={styles.riskicon} /> : null}
                      <span className={styles.grouptitle}>{group.title}</span>
                      {group.status === 'done' ? <Icon name="check" size="sm" className={styles.groupdone} label="Fase hecha" /> : null}
                      <span className={styles.groupcount}>{group.files.length}</span>
                      <Icon name="chevron-right" size="sm" className={styles.groupchevron} />
                    </AriaButton>
                    {closed ? null : (
                      <ul className={styles.list}>
                        {group.files.map((file) => {
                          const { added, removed } = fileStats(file);
                          const risk = group.id === 'risk' ? riskOf(file) : undefined;
                          const isViewed = viewed.has(file.id);
                          const gone = discardedFiles.has(file.id);
                          const notes = comments.filter((comment) => comment.fileId === file.id).length;
                          return (
                            <li key={file.id}>
                              <AriaButton
                                className={styles.filerow}
                                data-active={active === file.id || undefined}
                                data-viewed={isViewed || undefined}
                                data-discarded={gone || undefined}
                                aria-current={active === file.id ? 'location' : undefined}
                                aria-label={`${file.path}${isViewed ? ', visto' : ''}${risk ? `, ${risk}` : ''}${notes ? `, ${notes} comentarios` : ''}`}
                                onPress={() => goTo(file.id)}
                              >
                                <span className={styles.seenmark}>{isViewed ? <Icon name="check" size="sm" /> : <span className={styles.ring} />}</span>
                                <span className={styles.rowname}>
                                  <span className={styles.rowfile}>{fileName(file.path)}</span>
                                  {group.id.startsWith('dir:') ? null : <span className={styles.rowdir}>{fileDir(file.path)}</span>}
                                </span>
                                {notes ? (
                                  <span className={styles.rownotes}>
                                    <Icon name="user" size="sm" />
                                    {notes}
                                  </span>
                                ) : risk ? (
                                  <span className={styles.rowrisk} data-tone={risk === 'conflicto' ? 'error' : risk === 'fuera de alcance' ? 'attention' : undefined}>
                                    {risk}
                                  </span>
                                ) : (
                                  <span className={styles.rowcounts}>
                                    {added ? <span className={styles.add}>+{added}</span> : null}
                                    {removed ? <span className={styles.del}>−{removed}</span> : null}
                                  </span>
                                )}
                              </AriaButton>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                );
              })}
            </nav>

            <div className={styles.code} ref={codeRef}>
              {order.map((file) => (
                <DiffFile
                  key={file.id}
                  readOnly={readOnly != null}
                  file={file}
                  mode={mode}
                  viewed={viewed.has(file.id)}
                  open={isOpenFile(file)}
                  discarded={discardedFiles.has(file.id)}
                  discardedHunks={discardedHunks}
                  expandedGaps={gaps}
                  selection={selection}
                  draft={draft}
                  comments={comments.filter((comment) => comment.fileId === file.id)}
                  agent={agent}
                  onToggleOpen={() => setOpenOverride((current) => ({ ...current, [file.id]: !isOpenFile(file) }))}
                  onToggleViewed={(value) => toggleViewed(file.id, value)}
                  onSelectLine={(hunkId, index, extend) => selectLine(file.id, hunkId, index, extend)}
                  onDraft={setDraft}
                  onComment={addComment}
                  onCancelComment={cancelComment}
                  onRemoveComment={removeComment}
                  onExpandGap={(hunkId) => setGaps((current) => new Set(current).add(hunkId))}
                  onDiscard={(hunkId) => setConfirm({ fileId: file.id, hunkId })}
                />
              ))}
              <p className={styles.end}>{seen === live.length ? 'Lo has visto todo.' : `Fin de los cambios · te ${live.length - seen === 1 ? 'queda 1 archivo' : `quedan ${live.length - seen} archivos`} por ver`}</p>
            </div>
          </div>

          <footer className={styles.dock}>
            <div className={styles.proof}>
              {review.checks?.map((check) => (
                <span key={check.name} className={styles.check} data-state={check.passed === true ? 'passed' : check.passed === false ? 'failed' : 'pending'}>
                  <Icon name={check.passed === true ? 'check' : check.passed === false ? 'error' : 'clock'} size="sm" label={check.passed === true ? 'Pasó' : check.passed === false ? 'Falló' : 'Pendiente'} />
                  {check.name}
                </span>
              ))}
              {readOnly ? null : integrationLine}
            </div>
            {readOnly ? (
              <div className={styles.verdict}>
                <span className={styles.note}>Solo lectura: ahora no hay nada que decidir.</span>
              </div>
            ) : (
              <div className={styles.verdict}>
                {warn ? (
                  <>
                    <span className={styles.warn}>
                      {comments.length === 1 ? 'Tienes 1 comentario sin enviar' : `Tienes ${comments.length} comentarios sin enviar`}
                    </span>
                    <Button size="sm" variant="ghost" onPress={() => integrate(true)}>
                      Incorporar igual
                    </Button>
                  </>
                ) : outcome?.kind === 'sent' ? (
                  <span ref={noteRef} tabIndex={-1} className={styles.note}>
                    Enviado a {agent}. Cuando termine, la revisión vuelve a estar aquí.
                  </span>
                ) : outcome?.kind === 'resolving' ? (
                  <span ref={noteRef} tabIndex={-1} className={styles.note}>
                    Se lo pediste a {agent}. Vuelve cuando no choque con {review.base}.
                  </span>
                ) : outcome?.kind === 'queued' ? (
                  <span ref={noteRef} tabIndex={-1} className={styles.note}>
                    Aceptada: entra en {review.base} cuando le toque.
                  </span>
                ) : !comments.length && !settled ? (
                  <span className={styles.note}>Elige líneas en el margen para comentarlas.</span>
                ) : null}
                <Button variant="secondary" isDisabled={!comments.length || settled} onPress={requestChanges}>
                  {comments.length ? `Pedir cambios (${comments.length})` : 'Pedir cambios'}
                </Button>
                {conflicts.length ? (
                  <Button
                    variant="primary"
                    isDisabled={settled}
                    onPress={() => {
                      onAskToResolve?.();
                      setOutcome({ kind: 'resolving' });
                    }}
                  >
                    Pedir que lo resuelva
                  </Button>
                ) : onIntegrate ? (
                  <Button variant="primary" isDisabled={settled || outcome?.kind === 'sent'} onPress={() => integrate()}>
                    Incorporar
                  </Button>
                ) : null}
              </div>
            )}
          </footer>

          <ConfirmDialog
            isOpen={confirm != null}
            onOpenChange={(open) => {
              if (!open) setConfirm(null);
            }}
            tone="danger"
            title={confirm?.hunkId ? `¿Descartar este bloque de ${confirmFile ? fileName(confirmFile.path) : ''}?` : `¿Descartar los cambios de ${confirmFile ? fileName(confirmFile.path) : ''}?`}
            description={`En el worktree de la sesión vuelve a estar como en ${review.base}.${confirmNotes ? ` ${confirmNotes === 1 ? 'Su comentario se quita' : `Sus ${confirmNotes} comentarios se quitan`}.` : ''}`}
            confirmLabel={confirm?.hunkId ? 'Descartar bloque' : 'Descartar archivo'}
            onConfirm={discard}
          />
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
