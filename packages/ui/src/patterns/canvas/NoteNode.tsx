import { memo, useEffect, useRef, useState } from 'react';
import { TextArea as AriaTextArea, TextField as AriaTextField } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Spinner } from '../../components/Spinner/Spinner';
import type { MenuEntry } from '../../components/Menu/Menu';
import { Markdown } from './markdown';
import { ObjectNode, type ObjectNodeProps, type ThreadHandlers } from './ObjectNode';
import { ASK_TONE, ASK_WORD, ASKABLE_WORD, noteTasks, noteTitle, type NoteObject } from './objects';
import type { CanvasDetail } from './types';
import * as styles from './NoteNode.css';

export type NoteAction = 'edit' | 'detach' | 'attach' | 'go-owner' | 'go-about' | 'retry-ask' | 'copy' | 'close' | 'delete';

export interface NoteNodeProps extends Pick<ObjectNodeProps, 'selected' | 'onLink' | 'threadsOpen' | 'onThreadsOpenChange' | 'activeThread' | 'onAsk' | 'defaultAsking'> {
  note: NoteObject;
  detail?: CanvasDetail;
  /** Empieza editando (recién creada con N). */
  defaultEditing?: boolean;
  onChange?: (markdown: string) => void;
  onAction?: (action: NoteAction) => void;
  threadHandlers?: ThreadHandlers;
}

function menuFor(note: NoteObject): MenuEntry[] {
  const ask = note.ask;
  return [
    ...(ask
      ? [
          {
            id: 'asked',
            items: [
              { id: 'go-about', label: `Ir a ${ask.about.title}`, icon: 'eye' as const },
              ...(ask.state === 'failed' ? [{ id: 'retry-ask', label: 'Volver a preguntar', icon: 'refresh' as const }] : []),
            ],
          },
        ]
      : []),
    {
      id: 'note',
      items: [
        { id: 'edit', label: 'Editar', icon: 'edit', shortcut: '↵' },
        { id: 'copy', label: 'Copiar como Markdown', icon: 'copy' },
      ],
    },
    {
      id: 'owner',
      items: note.owner
        ? [
            { id: 'go-owner', label: `Ir a ${note.owner.title}`, icon: 'bot' },
            { id: 'detach', label: 'Soltar de la sesión', icon: 'x' },
          ]
        : [{ id: 'attach', label: 'Colgar de una sesión…', icon: 'bot' }],
    },
    {
      id: 'end',
      items: [
        { id: 'close', label: 'Cerrar', icon: 'x' },
        { id: 'delete', label: 'Borrar', icon: 'trash', tone: 'danger' },
      ],
    },
  ];
}

/**
 * Una nota en el lienzo: Markdown sobre plano opaco. Suelta, la lee Titi; colgada de una sesión, se mueve
 * con ella, lleva la línea hasta su nodo y entra en su contexto. Cerrar la oculta; Borrar la destruye con
 * deshacer, nunca de golpe.
 *
 * @status alpha
 */
export const NoteNode = memo(function NoteNode({ note, detail = 'near', defaultEditing = false, onChange, onAction, threadHandlers, ...rest }: NoteNodeProps) {
  const [editing, setEditing] = useState(defaultEditing);
  const [draft, setDraft] = useState(note.markdown);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setDraft(note.markdown), [note.markdown]);
  useEffect(() => {
    if (editing) area.current?.focus();
  }, [editing]);
  const near = detail === 'near';
  const tasks = noteTasks(note.markdown);
  const ask = note.ask;
  /* Una respuesta se titula con su pregunta: así se reconoce desde lejos y al colgarla de una sesión. */
  const title = ask ? ask.question : noteTitle(note.markdown);
  /* El título ya va en la cabecera: el cuerpo empieza en lo siguiente. */
  const rest_ = note.markdown.replace(/^\s*#{1,3}\s+.*\n?/, '');

  const finish = () => {
    setEditing(false);
    if (draft !== note.markdown) onChange?.(draft);
  };

  const body = ask && ask.state !== 'answered' ? (
    <div className={styles.read} data-detail={detail} role="status">
      {ask.state === 'asking' ? (
        <p className={styles.askingline}>
          <Spinner size={near ? 'sm' : 'lg'} />
          Preguntando sobre {ASKABLE_WORD[ask.about.kind]} «{ask.about.title}»…
        </p>
      ) : (
        <div className={styles.asking} data-failed="">
          <p className={styles.askreason}>{ask.reason ?? 'El turno falló.'}</p>
          {near ? (
            <Button size="sm" variant="secondary" icon="refresh" onPress={() => onAction?.('retry-ask')}>
              Volver a preguntar
            </Button>
          ) : null}
        </div>
      )}
    </div>
  ) : editing && near ? (
    <AriaTextField className={styles.editor} aria-label={`Nota ${title}`} value={draft} onChange={setDraft}>
      <AriaTextArea
        ref={area}
        className={styles.textarea}
        data-canvas-scroll=""
        onKeyDown={(event) => {
          if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) {
            event.preventDefault();
            finish();
          }
        }}
      />
    </AriaTextField>
  ) : (
    <div className={styles.read} data-detail={detail} data-canvas-scroll={near ? '' : undefined} tabIndex={near ? 0 : undefined} aria-label={near ? `Texto de ${title}` : undefined}>
      <Markdown source={rest_} limit={detail === 'far' ? 1 : detail === 'mid' ? 4 : undefined} className={styles.md} />
    </div>
  );

  return (
    <ObjectNode
      {...rest}
      kind="note"
      icon="note"
      title={title}
      description={ask ? 'Respuesta' : 'Nota'}
      detail={detail}
      bodyPlane="surface"
      state={
        ask
          ? { tone: ASK_TONE[ask.state], word: ASK_WORD[ask.state], live: ask.state === 'asking', reason: ask.state === 'answered' && ask.by ? `sobre «${ask.about.title}» · ${ask.by}` : `sobre «${ask.about.title}»` }
          : note.owner
            ? { word: 'Colgada', reason: 'entra en su contexto' }
            : { word: 'Suelta', reason: 'la lee Titi' }
      }
      age={note.updated}
      owner={note.owner}
      onOwnerPress={() => onAction?.('go-owner')}
      threads={note.threads}
      threadHandlers={threadHandlers}
      menu={menuFor(note)}
      onMenuAction={(id) => (id === 'edit' ? setEditing(true) : onAction?.(id as NoteAction))}
      toolbar={
        ask && ask.state !== 'answered' ? null : (
        <div className={styles.bar}>
          {tasks ? (
            <span className={styles.tasks}>
              {tasks.done} de {tasks.total} hechas
            </span>
          ) : (
            <span className={styles.tasks}>Markdown</span>
          )}
          {editing ? (
            <Button size="sm" variant="secondary" onPress={finish}>
              Listo
            </Button>
          ) : (
            <Button size="sm" variant="ghost" icon="edit" onPress={() => setEditing(true)}>
              Editar
            </Button>
          )}
        </div>
        )
      }
      footer={tasks && !near ? <span>{`${tasks.done} de ${tasks.total} hechas`}</span> : null}
    >
      {body}
    </ObjectNode>
  );
});
