import { Fragment, useMemo, type ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Checkbox } from '../../components/Checkbox/Checkbox';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Kbd } from '../../components/Kbd/Kbd';
import { Menu } from '../../components/Menu/Menu';
import { TextArea } from '../../components/TextArea/TextArea';
import { highlight } from './highlight';
import {
  changedWords,
  fileDir,
  fileName,
  fileStats,
  languageOf,
  linesLabel,
  splitRows,
  type CodeLanguage,
  type DiffLine,
  type Hunk,
  type ReviewFile,
} from './model';
import * as styles from './Review.css';

export type DiffMode = 'unified' | 'split';

export interface LineSelection {
  fileId: string;
  hunkId: string;
  anchor: number;
  focus: number;
}

export interface ReviewComment {
  id: string;
  fileId: string;
  hunkId: string;
  /** Índice (sobre `hunk.lines`) de la última línea comentada: el comentario va debajo. */
  at: number;
  label: string;
  text: string;
}

export interface DiffFileProps {
  file: ReviewFile;
  mode: DiffMode;
  viewed: boolean;
  open: boolean;
  discarded: boolean;
  discardedHunks: ReadonlySet<string>;
  expandedGaps: ReadonlySet<string>;
  selection: LineSelection | null;
  draft: string;
  comments: readonly ReviewComment[];
  /** Quién recibe los comentarios (lo dice la pista del campo). */
  agent: string;
  /** Solo se lee: sin elegir líneas para comentar ni descartar. */
  readOnly?: boolean;
  /** `false`: sin «Visto» (el historial Git no lleva la cuenta de lo leído). */
  viewable?: boolean;
  /** Cuentas conocidas antes de tener los trozos (un commit las trae aparte del diff). */
  stats?: { added: number; removed: number };
  /** Abre el archivo en el editor del sistema. `null` quita la entrada del menú. */
  onOpenInEditor?: (() => void) | null;
  onToggleOpen: () => void;
  onToggleViewed: (viewed: boolean) => void;
  onSelectLine: (hunkId: string, index: number, extend: boolean) => void;
  onDraft: (text: string) => void;
  onComment: () => void;
  onCancelComment: () => void;
  onRemoveComment: (id: string) => void;
  onExpandGap: (hunkId: string) => void;
  onDiscard: (hunkId?: string) => void;
}

const SIGN: Record<DiffLine['kind'], string> = { add: '+', del: '−', context: '' };
const KIND_WORD: Record<DiffLine['kind'], string> = { add: 'Añadida', del: 'Borrada', context: 'Sin cambios' };

/** El texto de una línea: sintaxis y, si la hay, la palabra que cambió marcada de una vez. */
function Code({ line, language, mark }: { line: DiffLine; language: CodeLanguage; mark?: [number, number] }) {
  /* Lo borrado se atenúa: se lee el código nuevo y lo viejo queda como referencia, sin sintaxis. */
  const tokens = line.kind === 'del' ? [{ text: line.text, role: undefined }] : highlight(line.text, language);
  const render = (from: number, to: number) => {
    const out: ReactNode[] = [];
    let offset = 0;
    tokens.forEach((token, index) => {
      const start = offset;
      const end = offset + token.text.length;
      offset = end;
      const a = Math.max(start, from);
      const b = Math.min(end, to);
      if (b <= a) return;
      const text = token.text.slice(a - start, b - start);
      out.push(token.role ? <span key={`${index}-${a}`} data-syntax={token.role}>{text}</span> : <Fragment key={`${index}-${a}`}>{text}</Fragment>);
    });
    return out;
  };
  const length = line.text.length;
  if (!line.text) return <code className={styles.text}>{'​'}</code>;
  if (!mark) return <code className={styles.text}>{render(0, length)}</code>;
  return (
    <code className={styles.text}>
      {render(0, mark[0])}
      <mark className={styles.word} data-kind={line.kind}>
        {render(mark[0], mark[1])}
      </mark>
      {render(mark[1], length)}
    </code>
  );
}

function rowLabel(line: DiffLine) {
  const number = line.new ?? line.old;
  return `${KIND_WORD[line.kind]}, línea ${number}`;
}

/** Donde está el trozo: la línea nueva en la que empieza y el bloque que lo contiene. */
function where(hunk: Hunk) {
  const first = hunk.lines.find((line) => line.new != null) ?? hunk.lines[0];
  const at = first?.new ?? first?.old ?? 1;
  return hunk.scope ? `Línea ${at} · ${hunk.scope}` : `Línea ${at}`;
}

/**
 * Un archivo en la revisión: cabecera fija (ruta, marcas, cuentas, «Visto» y su menú) y sus trozos. Un
 * archivo nuevo se lee como código normal con un solo canto; uno borrado, plegado y atenuado.
 */
export function DiffFile({
  file,
  mode,
  viewed,
  open,
  discarded,
  discardedHunks,
  expandedGaps,
  selection,
  draft,
  comments,
  agent,
  readOnly = false,
  viewable = true,
  stats,
  onOpenInEditor,
  onToggleOpen,
  onToggleViewed,
  onSelectLine,
  onDraft,
  onComment,
  onCancelComment,
  onRemoveComment,
  onExpandGap,
  onDiscard,
}: DiffFileProps) {
  const language = languageOf(file.path);
  const { added, removed } = stats ?? fileStats(file);
  const whole = file.kind === 'new' || file.kind === 'deleted';
  const name = fileName(file.path);

  const flags: ReactNode[] = [];
  if (file.conflict) flags.push(<span key="conflict" className={styles.flag} data-tone="error"><Icon name="error" size="sm" /> Choca con main</span>);
  if (file.outOfScope) flags.push(<span key="scope" className={styles.flag} data-tone="attention"><Icon name="warning" size="sm" /> Fuera de alcance</span>);
  if (file.changedSinceViewed) flags.push(<span key="since" className={styles.flag}><Icon name="refresh" size="sm" /> Cambió desde que lo viste</span>);
  if (file.kind === 'new') flags.push(<span key="new" className={styles.flag}>Nuevo</span>);
  if (file.kind === 'deleted') flags.push(<span key="deleted" className={styles.flag}>Borrado</span>);
  if (file.kind === 'renamed') flags.push(<span key="renamed" className={styles.flag}>Renombrado</span>);
  if (file.generated) flags.push(<span key="generated" className={styles.flag}>Generado</span>);

  const menu = [
    { id: 'copy', label: 'Copiar ruta', icon: 'copy' as const },
    ...(onOpenInEditor === null ? [] : [{ id: 'open', label: 'Abrir en el editor', icon: 'external' as const }]),
    ...(readOnly ? [] : [{ id: 'discard-section', items: [{ id: 'discard', label: 'Descartar cambios del archivo', icon: 'trash' as const, tone: 'danger' as const, isDisabled: discarded }] }]),
  ];

  return (
    <section className={styles.file} id={`review-file-${file.id}`} data-file={file.id} data-kind={file.kind} data-discarded={discarded || undefined} aria-label={file.path}>
      <header className={styles.filehead} data-open={open || undefined}>
        <AriaButton className={styles.fold} onPress={onToggleOpen} aria-expanded={open} aria-label={open ? `Plegar ${name}` : `Desplegar ${name}`}>
          <Icon name="chevron-right" size="sm" className={styles.foldicon} />
        </AriaButton>
        <span className={styles.path} title={file.from ? `${file.from} → ${file.path}` : file.path}>
          <span className={styles.dir}>{fileDir(file.path)}</span>
          <span className={styles.name}>{name}</span>
        </span>
        {flags.length ? <span className={styles.flags}>{flags}</span> : null}
        <span className={styles.counts}>
          {added ? <span className={styles.add}>+{added}</span> : null}
          {removed ? <span className={styles.del}>−{removed}</span> : null}
        </span>
        {viewable ? (
          <Checkbox className={styles.seen} isSelected={viewed} isDisabled={discarded} onChange={onToggleViewed}>
            Visto
          </Checkbox>
        ) : null}
        <Menu
          placement="bottom end"
          items={menu}
          onAction={(key) => {
            if (key === 'discard') onDiscard();
            if (key === 'copy') void navigator.clipboard?.writeText(file.path);
            if (key === 'open') onOpenInEditor?.();
          }}
          trigger={<IconButton icon="more" size="sm" aria-label={`Acciones de ${name}`} />}
        />
      </header>

      {discarded ? (
        <p className={styles.discarded}>Descartado: en el worktree de la sesión vuelve a estar como en main.</p>
      ) : open ? (
        <div className={styles.filebody} data-mode={mode} data-whole={whole ? file.kind : undefined}>
          {file.hunks.map((hunk) => {
            if (discardedHunks.has(hunk.id)) {
              return (
                <p key={hunk.id} className={styles.discarded}>
                  Bloque descartado · {where(hunk).toLowerCase()}
                </p>
              );
            }
            return (
              <HunkBlock
                key={hunk.id}
                file={file}
                hunk={hunk}
                mode={mode}
                language={language}
                whole={whole}
                gapOpen={expandedGaps.has(hunk.id)}
                selection={selection?.fileId === file.id && selection.hunkId === hunk.id ? selection : null}
                draft={draft}
                comments={comments.filter((comment) => comment.hunkId === hunk.id)}
                agent={agent}
                readOnly={readOnly}
                onSelectLine={(index, extend) => onSelectLine(hunk.id, index, extend)}
                onDraft={onDraft}
                onComment={onComment}
                onCancelComment={onCancelComment}
                onRemoveComment={onRemoveComment}
                onExpandGap={() => onExpandGap(hunk.id)}
                onDiscard={() => onDiscard(hunk.id)}
              />
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

interface HunkBlockProps {
  file: ReviewFile;
  hunk: Hunk;
  mode: DiffMode;
  language: CodeLanguage;
  whole: boolean;
  gapOpen: boolean;
  selection: LineSelection | null;
  draft: string;
  comments: readonly ReviewComment[];
  agent: string;
  readOnly: boolean;
  onSelectLine: (index: number, extend: boolean) => void;
  onDraft: (text: string) => void;
  onComment: () => void;
  onCancelComment: () => void;
  onRemoveComment: (id: string) => void;
  onExpandGap: () => void;
  onDiscard: () => void;
}

function HunkBlock({ file, hunk, mode, language, whole, gapOpen, selection, draft, comments, agent, readOnly, onSelectLine, onDraft, onComment, onCancelComment, onRemoveComment, onExpandGap, onDiscard }: HunkBlockProps) {
  const marks = useMemo(() => (whole ? new Map<number, [number, number]>() : changedWords(hunk.lines)), [hunk.lines, whole]);
  const low = selection ? Math.min(selection.anchor, selection.focus) : -1;
  const high = selection ? Math.max(selection.anchor, selection.focus) : -1;
  const isSelected = (index: number | undefined) => index != null && index >= low && index <= high;

  /* Lo que va debajo de una línea: el campo del comentario (tras la última elegida) y los comentarios. */
  const after = (indices: (number | undefined)[]) => {
    const here = indices.filter((index): index is number => index != null);
    const own = comments.filter((comment) => here.includes(comment.at));
    const composer = selection && here.includes(high);
    if (!own.length && !composer) return null;
    return (
      <>
        {own.map((comment) => (
          <div key={comment.id} className={styles.comment}>
            <div className={styles.commenthead}>
              <span className={styles.commentwho}>
                <Icon name="user" size="sm" /> Tú · {comment.label}
              </span>
              <Button size="sm" variant="ghost" className={styles.commentremove} aria-label={`Quitar el comentario de ${comment.label}`} onPress={() => onRemoveComment(comment.id)}>
                Quitar
              </Button>
            </div>
            <p className={styles.commenttext}>{comment.text}</p>
          </div>
        ))}
        {composer ? (
          <div className={styles.composer}>
            <TextArea
              aria-label={`Comentario sobre ${linesLabel(hunk.lines, low, high)} de ${fileName(file.path)}`}
              placeholder={`Qué debe cambiar en ${linesLabel(hunk.lines, low, high)}…`}
              rows={2}
              autoResize
              autoFocus
              value={draft}
              onChange={onDraft}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && draft.trim()) onComment();
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  onCancelComment();
                }
              }}
            />
            <div className={styles.composerbar}>
              <span className={styles.hint}>
                <Kbd keys={['Ctrl', '↵']} size="sm" label="Control Intro" /> comentar · le llega a {agent} al pedir cambios
              </span>
              <Button size="sm" variant="ghost" onPress={onCancelComment}>
                Cancelar
              </Button>
              <Button size="sm" variant="secondary" isDisabled={!draft.trim()} onPress={onComment}>
                Comentar
              </Button>
            </div>
          </div>
        ) : null}
      </>
    );
  };

  const firstNumbered = hunk.lines[0];
  const gapLines =
    gapOpen && hunk.gap?.lines && firstNumbered
      ? hunk.gap.lines.map<DiffLine>((text, index) => ({
          kind: 'context',
          old: firstNumbered.old != null ? firstNumbered.old - hunk.gap!.lines!.length + index : undefined,
          new: firstNumbered.new != null ? firstNumbered.new - hunk.gap!.lines!.length + index : undefined,
          text,
        }))
      : [];

  const numbers = (line: DiffLine, side?: 'old' | 'new') =>
    side === 'old' ? (
      <span>{line.old ?? ''}</span>
    ) : side === 'new' ? (
      <span>{line.new ?? ''}</span>
    ) : (
      <>
        <span>{line.old ?? ''}</span>
        <span>{line.new ?? ''}</span>
      </>
    );

  /* El margen de números es el sitio donde se elige: clic elige una línea, Mayús + clic extiende. */
  const gutter = (line: DiffLine, index: number | undefined, side?: 'old' | 'new') =>
    index == null || readOnly ? (
      <span className={styles.gutter} data-side={side}>
        {numbers(line, side)}
      </span>
    ) : (
      <AriaButton className={styles.gutter} data-side={side} data-line={index} aria-label={`Comentar: ${rowLabel(line)}`} onPress={(event) => onSelectLine(index, event.shiftKey)}>
        {numbers(line, side)}
      </AriaButton>
    );

  /** Una línea (o media, en la vista dividida). `index` es su posición en el trozo; sin él no se elige. */
  const cell = (line: DiffLine | undefined, index: number | undefined, side?: 'old' | 'new') =>
    line ? (
      <>
        {gutter(line, index, side)}
        <span className={styles.sign} aria-hidden="true">
          {whole ? '' : SIGN[line.kind]}
        </span>
        <Code line={line} language={language} mark={index != null ? marks.get(index) : undefined} />
      </>
    ) : (
      <>
        <span className={styles.gutter} data-side={side} data-empty="" />
        <span className={styles.sign} />
        <span className={styles.text} />
      </>
    );

  return (
    <div className={styles.hunk} data-hunk={hunk.id}>
      {hunk.gap ? (
        gapOpen ? null : (
          <AriaButton className={styles.gap} isDisabled={!hunk.gap.lines} onPress={onExpandGap} aria-label={`Mostrar ${hunk.gap.count} líneas sin cambios`}>
            <Icon name="chevron-down" size="sm" /> {hunk.gap.count} líneas sin cambios
          </AriaButton>
        )
      ) : null}
      {whole && !hunk.step ? null : (
        <div className={styles.hunkhead}>
          {hunk.step ? (
            <p className={styles.why}>
              <span className={styles.whystep}>
                <Icon name={hunk.step.tool === 'Bash' ? 'terminal' : 'edit'} size="sm" /> Paso {hunk.step.index}
              </span>
              {hunk.step.said ? <span className={styles.whysaid}>{hunk.step.said}</span> : null}
            </p>
          ) : (
            <span className={styles.why} />
          )}
          {whole || readOnly ? null : (
            <Button size="sm" variant="ghost" icon="trash" className={styles.hunkdiscard} onPress={onDiscard}>
              Descartar bloque
            </Button>
          )}
          {whole ? null : <span className={styles.where}>{where(hunk)}</span>}
        </div>
      )}
      <div className={styles.rows} role="list" aria-label={`${where(hunk)} de ${fileName(file.path)}`}>
        {gapLines.map((line, index) => (
          <div key={`gap-${index}`} className={styles.row} data-kind="context" data-gap="" role="listitem">
            {mode === 'split' ? (
              <>
                <div className={styles.side}>{cell(line, undefined, 'old')}</div>
                <div className={styles.side}>{cell(line, undefined, 'new')}</div>
              </>
            ) : (
              cell(line, undefined)
            )}
          </div>
        ))}
        {mode === 'split'
          ? splitRows(hunk.lines).map((row, index) => {
              const left = row.left != null ? hunk.lines[row.left] : undefined;
              const right = row.right != null ? hunk.lines[row.right] : undefined;
              const selected = isSelected(row.left) || isSelected(row.right);
              return (
                <Fragment key={index}>
                  <div className={styles.row} data-split="" data-selected={selected || undefined} role="listitem">
                    <div className={styles.side} data-kind={left?.kind ?? 'empty'}>
                      {cell(left, row.left, 'old')}
                    </div>
                    <div className={styles.side} data-kind={right?.kind ?? 'empty'}>
                      {cell(right, row.right, 'new')}
                    </div>
                  </div>
                  {after([row.left, row.right])}
                </Fragment>
              );
            })
          : hunk.lines.map((line, index) => (
              <Fragment key={index}>
                <div className={styles.row} data-kind={line.kind} data-selected={isSelected(index) || undefined} role="listitem">
                  {cell(line, index)}
                </div>
                {after([index])}
              </Fragment>
            ))}
      </div>
    </div>
  );
}
