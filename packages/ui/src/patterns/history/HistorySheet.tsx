import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Dialog as AriaDialog, Heading, ListBox, ListBoxItem, Modal, ModalOverlay } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import { Icon } from '../../components/Icon/Icon';
import type { IconName } from '../../components/Icon/icons';
import { IconButton } from '../../components/IconButton/IconButton';
import { Notice } from '../../components/Notice/Notice';
import { Select } from '../../components/Select/Select';
import { Skeleton } from '../../components/Skeleton/Skeleton';
import { Spinner } from '../../components/Spinner/Spinner';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import * as shell from '../../internal/sheet.css';
import { plural } from '../mesa/format';
import { DiffFile } from '../review/DiffFile';
import { diffScope } from '../review/Review.css';
import {
  ALL_BRANCHES,
  branchesOf,
  commitTotals,
  commitsOf,
  fullDate,
  graphWidth,
  layoutGraph,
  listDate,
  mainlineOf,
  refsOf,
  reviewFile,
  shortOid,
  splitMessage,
  type HistoryCommitDetail,
  type HistoryDiff,
  type HistoryFile,
  type HistoryLoad,
  type HistoryRef,
  type HistoryRow,
  type SessionTitles,
} from './model';
import * as styles from './History.css';

export interface HistorySheetProps {
  /** La lectura del historial: cargando, lista o el motivo por el que no se pudo leer. */
  load: HistoryLoad;
  isOpen: boolean;
  onClose: () => void;
  /** Proyecto del que es el repositorio. */
  project?: { name: string };
  /** Títulos de las sesiones abiertas, por id: nombran sus ramas. */
  sessions?: SessionTitles;
  onRefresh?: () => void;
  /** Lee más commits (el host da los primeros). Sin él no se ofrece. */
  onLoadMore?: () => void;
  /** Detalle de un commit: mensaje completo y archivos. */
  onCommit: (oid: string) => Promise<HistoryCommitDetail>;
  /** Diff de un archivo de un commit. */
  onDiff: (oid: string, file: HistoryFile) => Promise<HistoryDiff>;
  /** Abre el archivo, tal como está hoy en el proyecto, en el editor del sistema. Sin él no se ofrece. */
  onOpenFile?: (path: string) => void;
  /** Rama con la que abre (su nombre en Git). Por defecto, todas. */
  defaultBranch?: string;
  /** Hoy, para las fechas de la lista. */
  now?: Date;
}

type Async<T> = { state: 'loading' } | { state: 'ready'; value: T } | { state: 'error'; message: string };
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Una etiqueta no tiene icono en el registro: va con su palabra en el título. */
const REF_ICON: Partial<Record<HistoryRef['kind'], IconName>> = { head: 'branch', branch: 'branch', session: 'bot' };
const REF_WORD: Record<HistoryRef['kind'], string> = { head: 'Rama del proyecto', branch: 'Rama', session: 'Rama de la sesión', tag: 'Etiqueta' };
/** Hasta cuántos archivos se abren solos al elegir un commit: los demás, al desplegarlos. */
const AUTO_OPEN = 3;
/** Carriles que caben en la columna del grafo; los de más allá se recortan. */
const MAX_LANES = 10;

/**
 * Hoja «Historial»: los commits de la rama del proyecto y de las ramas de sus sesiones, con su grafo; el
 * detalle de un commit y el diff de sus archivos. Solo lectura: no cambia de rama, no revierte y no edita.
 * Se abre desde la barra superior, sobre la mesa atenuada.
 *
 * @status alpha
 */
export function HistorySheet({ load, isOpen, onClose, project, sessions, onRefresh, onLoadMore, onCommit, onDiff, onOpenFile, defaultBranch = ALL_BRANCHES, now = new Date() }: HistorySheetProps) {
  const [branchName, setBranchName] = useState(defaultBranch);
  const [picked, setPicked] = useState<string | null>(null);
  const [details, setDetails] = useState<ReadonlyMap<string, Async<HistoryCommitDetail>>>(new Map());
  const [diffs, setDiffs] = useState<ReadonlyMap<string, Async<HistoryDiff>>>(new Map());
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const asked = useRef(new Set<string>());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const graph = load.state === 'ready' ? load.graph : undefined;
  const branches = useMemo(() => (graph ? branchesOf(graph, sessions) : []), [graph, sessions]);
  const branch = branches.find((item) => item.name === branchName);
  /* La línea del proyecto se calcula con todo lo leído: filtrar por una rama no cambia cuál es. */
  const mainline = useMemo(() => mainlineOf(graph?.commits ?? []), [graph]);
  const rows = useMemo(() => (graph ? layoutGraph(commitsOf(graph, branch), mainline) : []), [graph, branch, mainline]);
  const width = Math.min(graphWidth(rows), MAX_LANES);
  const selected = rows.some((row) => row.commit.oid === picked) ? picked : (rows[0]?.commit.oid ?? null);
  const detail = selected ? details.get(selected) : undefined;
  const refreshing = load.state === 'ready' && load.refreshing === true;

  const diffKey = (oid: string, path: string) => `${oid}\n${path}`;

  const readDiff = (oid: string, file: HistoryFile) => {
    const key = diffKey(oid, file.path);
    if (asked.current.has(key)) return;
    asked.current.add(key);
    setDiffs((all) => new Map(all).set(key, { state: 'loading' }));
    onDiff(oid, file).then(
      (value) => alive.current && setDiffs((all) => new Map(all).set(key, { state: 'ready', value })),
      (error: unknown) => {
        asked.current.delete(key);
        if (alive.current) setDiffs((all) => new Map(all).set(key, { state: 'error', message: messageOf(error) }));
      },
    );
  };

  const readCommit = (oid: string) => {
    if (asked.current.has(oid)) return;
    asked.current.add(oid);
    setDetails((all) => new Map(all).set(oid, { state: 'loading' }));
    onCommit(oid).then(
      (value) => {
        if (!alive.current) return;
        setDetails((all) => new Map(all).set(oid, { state: 'ready', value }));
        /* Un commit pequeño se lee entero al abrirlo; uno grande, archivo a archivo. */
        if (value.files.length <= AUTO_OPEN) {
          setOpen((all) => new Set([...all, ...value.files.map((file) => diffKey(oid, file.path))]));
          for (const file of value.files) readDiff(oid, file);
        }
      },
      (error: unknown) => {
        asked.current.delete(oid);
        if (alive.current) setDetails((all) => new Map(all).set(oid, { state: 'error', message: messageOf(error) }));
      },
    );
  };

  useEffect(() => {
    if (isOpen && selected) readCommit(selected);
  }, [isOpen, selected]);

  const toggle = (oid: string, file: HistoryFile) => {
    const key = diffKey(oid, file.path);
    const opening = !open.has(key);
    setOpen((all) => {
      const next = new Set(all);
      if (opening) next.add(key);
      else next.delete(key);
      return next;
    });
    if (opening) readDiff(oid, file);
  };

  const count = graph ? `${plural(rows.length, 'commit', 'commits')}${graph.more ? ' leídos; hay más' : ''}` : load.state === 'loading' ? 'Leyendo el repositorio…' : 'Sin lectura';

  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={(next) => !next && onClose()} isDismissable className={shell.overlay} data-keys="sheet">
      <Modal className={shell.sheet}>
        <AriaDialog className={styles.dialog} aria-label="Historial">
          <section className={styles.side} aria-label="Commits">
            <header className={styles.sidehead}>
              <div className={shell.titleline}>
                <Heading slot="title" level={2} className={shell.title}>
                  Historial{project ? ` · ${project.name}` : ''}
                </Heading>
                {refreshing ? <Spinner size="sm" label="Actualizando" /> : null}
                {onRefresh && (
                  <Tooltip content="Actualizar">
                    <IconButton icon="refresh" size="sm" aria-label="Actualizar" isDisabled={load.state === 'loading' || refreshing} onPress={onRefresh} />
                  </Tooltip>
                )}
              </div>
              {graph?.available && (
                <div className={styles.filter}>
                  <Select
                    aria-label="Rama"
                    size="sm"
                    className={styles.branch}
                    selectedKey={branch ? branch.name : ALL_BRANCHES}
                    onSelectionChange={(key) => key != null && setBranchName(String(key))}
                    options={[
                      { id: ALL_BRANCHES, label: 'Todas las ramas', icon: 'layers' },
                      ...branches.map((item) => ({
                        id: item.name,
                        label: item.label,
                        icon: REF_ICON[item.kind],
                        meta: item.current ? 'proyecto' : item.kind === 'session' ? 'sesión' : undefined,
                      })),
                    ]}
                  />
                </div>
              )}
              <p className={shell.summary}>{count}</p>
            </header>

            {load.state === 'loading' && (
              <div className={styles.pad} role="status" aria-label="Leyendo el repositorio">
                <Skeleton lines={6} />
              </div>
            )}
            {load.state === 'error' && (
              <div className={styles.pad}>
                <Notice
                  tone="danger"
                  title="No se pudo leer el historial"
                  actions={
                    onRefresh ? (
                      <Button size="sm" variant="secondary" onPress={onRefresh}>
                        Reintentar
                      </Button>
                    ) : undefined
                  }
                >
                  {load.message}
                </Notice>
              </div>
            )}
            {graph && !graph.available && (
              <div className={styles.empty}>
                <EmptyState icon="branch" title="Sin historial">
                  {graph.reason ?? 'El proyecto no tiene commits que enseñar.'}
                </EmptyState>
              </div>
            )}
            {graph?.available && (
              <ListBox
                aria-label="Commits"
                className={styles.list}
                style={{ [cssVar(styles.lanes)]: width } as CSSProperties}
                selectionMode="single"
                disallowEmptySelection
                selectedKeys={selected ? [selected] : []}
                onSelectionChange={(keys) => {
                  const next = keys === 'all' ? undefined : [...keys][0];
                  if (next != null) setPicked(String(next));
                }}
              >
                {rows.map((row) => (
                  <CommitRow key={row.commit.oid} row={row} width={width} sessions={sessions} now={now} />
                ))}
              </ListBox>
            )}
            {graph?.available && graph.more && onLoadMore && branch == null && (
              <div className={styles.more}>
                <Button size="sm" variant="ghost" isDisabled={refreshing} onPress={onLoadMore}>
                  Leer más commits
                </Button>
              </div>
            )}
          </section>

          <section className={styles.detail} aria-label="Commit">
            {!selected || !graph?.available ? (
              <>
                <header className={shell.head}>
                  <div className={shell.titleline}>
                    <span className={shell.title} />
                    <IconButton icon="x" size="sm" aria-label="Cerrar Historial (Esc)" onPress={onClose} />
                  </div>
                </header>
                {graph?.available && rows.length === 0 ? (
                  <div className={styles.empty}>
                    <EmptyState icon="branch" title="Esta rama no tiene commits entre los leídos" />
                  </div>
                ) : null}
              </>
            ) : (
              <CommitDetail
                key={selected}
                oid={selected}
                row={rows.find((row) => row.commit.oid === selected)!}
                detail={detail}
                diffs={diffs}
                open={open}
                sessions={sessions}
                diffKey={diffKey}
                onToggle={toggle}
                onRetry={() => readCommit(selected)}
                onRetryDiff={(file) => readDiff(selected, file)}
                onPick={rows.length ? (oid) => rows.some((row) => row.commit.oid === oid) && setPicked(oid) : undefined}
                known={(oid) => rows.some((row) => row.commit.oid === oid)}
                onOpenFile={onOpenFile}
                onClose={onClose}
              />
            )}
          </section>
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}

/** `var(--x)` → `--x`: para fijar una variable de vanilla-extract desde `style`. */
const cssVar = (reference: string) => reference.replace(/^var\((.+)\)$/, '$1');

const X = (index: number) => index + 0.5;

function CommitRow({ row, width, sessions, now }: { row: HistoryRow; width: number; sessions?: SessionTitles; now: Date }) {
  const { commit } = row;
  const refs = refsOf(commit, sessions);
  const merge = commit.parents.length > 1;
  const label = `${commit.subject}. ${commit.author}, ${fullDate(commit.at)}${refs.length ? `. ${refs.map((ref) => `${REF_WORD[ref.kind]} ${ref.label}`).join(', ')}` : ''}`;
  return (
    <ListBoxItem id={commit.oid} textValue={commit.subject} aria-label={label} className={styles.row} data-commit={commit.oid}>
      <span className={styles.graph} aria-hidden="true" style={{ [cssVar(styles.lane)]: row.lane } as CSSProperties}>
        <svg className={styles.wires} viewBox={`0 0 ${width} 2`} preserveAspectRatio="none">
          {row.through.map((lane) => (
            <path key={`t${lane}`} d={`M${X(lane)} 0V2`} vectorEffect="non-scaling-stroke" className={lane === row.mainLane && !row.main ? styles.mainwire : undefined} />
          ))}
          {row.from.map((lane) => (
            <path key={`f${lane}`} d={`M${X(lane)} 0C${X(lane)} 0.6 ${X(row.lane)} 0.4 ${X(row.lane)} 1`} vectorEffect="non-scaling-stroke" className={row.main && lane === row.lane ? styles.mainwire : undefined} />
          ))}
          {row.to.map((lane, index) => (
            <path key={`p${index}`} d={`M${X(row.lane)} 1C${X(row.lane)} 1.6 ${X(lane)} 1.4 ${X(lane)} 2`} vectorEffect="non-scaling-stroke" className={row.main && index === 0 ? styles.mainwire : undefined} />
          ))}
        </svg>
        <span className={styles.dot} data-main={row.main || undefined} data-merge={merge || undefined} />
      </span>
      <span className={styles.what}>
        <span className={styles.subject}>{commit.subject || '(sin asunto)'}</span>
        {refs.length > 0 && <Refs refs={refs} />}
      </span>
      <span className={styles.when}>{listDate(commit.at, now)}</span>
    </ListBoxItem>
  );
}

function Refs({ refs }: { refs: HistoryRef[] }) {
  return (
    <span className={styles.refs}>
      {refs.map((ref) => (
        <span key={`${ref.kind}:${ref.name}`} className={styles.ref} data-current={ref.current || undefined} title={`${REF_WORD[ref.kind]}: ${ref.name}`}>
          {REF_ICON[ref.kind] ? <Icon name={REF_ICON[ref.kind]!} size="sm" /> : null}
          <span className={styles.reftext}>{ref.kind === 'tag' ? `etiqueta ${ref.label}` : ref.label}</span>
        </span>
      ))}
    </span>
  );
}

interface CommitDetailProps {
  oid: string;
  row: HistoryRow;
  detail: Async<HistoryCommitDetail> | undefined;
  diffs: ReadonlyMap<string, Async<HistoryDiff>>;
  open: ReadonlySet<string>;
  sessions?: SessionTitles;
  diffKey: (oid: string, path: string) => string;
  onToggle: (oid: string, file: HistoryFile) => void;
  onRetry: () => void;
  onRetryDiff: (file: HistoryFile) => void;
  onPick?: (oid: string) => void;
  known: (oid: string) => boolean;
  onOpenFile?: (path: string) => void;
  onClose: () => void;
}

function CommitDetail({ oid, row, detail, diffs, open, sessions, diffKey, onToggle, onRetry, onRetryDiff, onPick, known, onOpenFile, onClose }: CommitDetailProps) {
  const { commit } = row;
  const refs = refsOf(commit, sessions);
  const ready = detail?.state === 'ready' ? detail.value : undefined;
  const { body } = splitMessage(ready?.message ?? commit.subject);
  const totals = ready ? commitTotals(ready) : undefined;
  const [copied, setCopied] = useState(false);
  return (
    <>
      <header className={shell.head}>
        <div className={shell.titleline}>
          <h2 className={shell.title} title={commit.subject}>
            {commit.subject || '(sin asunto)'}
          </h2>
          <IconButton icon="x" size="sm" aria-label="Cerrar Historial (Esc)" onPress={onClose} />
        </div>
        <p className={styles.facts}>
          <span className={styles.fact}>
            <Icon name="user" size="sm" />
            {commit.author}
          </span>
          <span className={styles.fact}>
            <Icon name="clock" size="sm" />
            {fullDate(commit.at)}
          </span>
          <span className={styles.fact}>
            <span className={styles.oid}>{shortOid(oid)}</span>
            <Tooltip content={copied ? 'Copiado' : 'Copiar el identificador'}>
              <IconButton
                icon={copied ? 'check' : 'copy'}
                size="xs"
                aria-label="Copiar el identificador del commit"
                onPress={() => {
                  void navigator.clipboard?.writeText(oid).then(() => setCopied(true));
                }}
              />
            </Tooltip>
          </span>
          {commit.parents.length > 0 && (
            <span className={styles.fact}>
              {commit.parents.length > 1 ? 'Mezcla de' : 'Sobre'}
              {commit.parents.map((parent) =>
                onPick && known(parent) ? (
                  <Button key={parent} size="xs" variant="ghost" aria-label={`Ir al commit ${shortOid(parent)}`} onPress={() => onPick(parent)}>
                    <span className={styles.oid}>{shortOid(parent)}</span>
                  </Button>
                ) : (
                  <span key={parent} className={styles.oid}>
                    {shortOid(parent)}
                  </span>
                ),
              )}
            </span>
          )}
          {totals && (
            <span className={styles.fact}>
              {plural(totals.files, 'archivo', 'archivos')}
              <span className={styles.counts}>
                <span className={styles.add}>+{totals.added}</span>
                <span className={styles.del}>−{totals.removed}</span>
              </span>
            </span>
          )}
        </p>
        {refs.length > 0 && <Refs refs={refs} />}
        {body && <pre className={styles.message}>{body}</pre>}
      </header>

      <div className={`${styles.code} ${diffScope}`}>
        {(!detail || detail.state === 'loading') && (
          <p className={styles.filenote} role="status">
            <Spinner size="sm" /> Leyendo el commit…
          </p>
        )}
        {detail?.state === 'error' && (
          <p className={styles.filenote} data-tone="error" role="alert">
            <Icon name="error" size="sm" /> No se pudo leer el commit: {detail.message}
            <Button size="xs" variant="ghost" onPress={onRetry}>
              Reintentar
            </Button>
          </p>
        )}
        {ready && ready.files.length === 0 && <p className={styles.filenote}>{commit.parents.length > 1 ? 'Mezcla sin cambios respecto a su primer padre.' : 'Commit sin archivos cambiados.'}</p>}
        {ready && commit.parents.length > 1 && ready.files.length > 0 && <p className={styles.filenote}>Mezcla: se enseña lo que cambió respecto a su primer padre.</p>}
        {ready?.files.map((file) => {
          const key = diffKey(oid, file.path);
          const diff = diffs.get(key);
          const isOpen = open.has(key);
          const loaded = diff?.state === 'ready' ? diff.value : undefined;
          return (
            <div key={file.path} data-history-file={file.path}>
              <DiffFile
                file={reviewFile(file, loaded)}
                mode="unified"
                viewed={false}
                open={isOpen}
                discarded={false}
                discardedHunks={NONE}
                expandedGaps={NONE}
                selection={null}
                draft=""
                comments={[]}
                agent=""
                readOnly
                viewable={false}
                stats={file.added == null || file.removed == null ? undefined : { added: file.added, removed: file.removed }}
                onOpenInEditor={onOpenFile && file.status !== 'deleted' ? () => onOpenFile(file.path) : null}
                onToggleOpen={() => onToggle(oid, file)}
                onToggleViewed={noop}
                onSelectLine={noop}
                onDraft={noop}
                onComment={noop}
                onCancelComment={noop}
                onRemoveComment={noop}
                onExpandGap={noop}
                onDiscard={noop}
              />
              {isOpen && diff?.state === 'loading' && (
                <p className={styles.filenote} role="status">
                  <Spinner size="sm" /> Leyendo el diff…
                </p>
              )}
              {isOpen && diff?.state === 'error' && (
                <p className={styles.filenote} data-tone="error" role="alert">
                  <Icon name="error" size="sm" /> No se pudo leer el diff: {diff.message}
                  <Button size="xs" variant="ghost" onPress={() => onRetryDiff(file)}>
                    Reintentar
                  </Button>
                </p>
              )}
              {isOpen && loaded && (loaded.binary || file.added == null) && <p className={styles.filenote}>Archivo binario: no hay líneas que enseñar.</p>}
              {isOpen && loaded && !loaded.binary && file.added != null && loaded.hunks.length === 0 && <p className={styles.filenote}>Sin cambios de contenido (solo cambió el nombre o los permisos).</p>}
              {isOpen && loaded?.truncated && <p className={styles.filenote}>El diff es muy largo: el host lo recortó a 768 KB.</p>}
            </div>
          );
        })}
      </div>
    </>
  );
}

const NONE: ReadonlySet<string> = new Set();
const noop = () => undefined;
