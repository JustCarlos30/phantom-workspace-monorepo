import { useEffect, useRef, useState } from 'react';
import { TextArea as AriaTextArea, TextField as AriaTextField } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import type { MenuEntry } from '../../components/Menu/Menu';
import { Markdown } from './markdown';
import { ObjectNode, type ObjectNodeProps, type ThreadHandlers } from './ObjectNode';
import { noteTasks, noteTitle, type NoteObject } from './objects';
import type { CanvasDetail } from './types';
import styles from './NoteNode.module.css';

export type NoteAction = 'edit' | 'detach' | 'attach' | 'go-owner' | 'copy' | 'close' | 'delete';

export interface NoteNodeProps extends Pick<ObjectNodeProps, 'selected' | 'onLink' | 'threadsOpen' | 'onThreadsOpenChange' | 'activeThread'> {
  note: NoteObject;
  detail?: CanvasDetail;
  /** Empieza editando (recién creada con N). */
  defaultEditing?: boolean;
  onChange?: (markdown: string) => void;
  onAction?: (action: NoteAction) => void;
  threadHandlers?: ThreadHandlers;
}

function menuFor(note: NoteObject): MenuEntry[] {
  return [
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
export function NoteNode({ note, detail = 'near', defaultEditing = false, onChange, onAction, threadHandlers, ...rest }: NoteNodeProps) {
  const [editing, setEditing] = useState(defaultEditing);
  const [draft, setDraft] = useState(note.markdown);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setDraft(note.markdown), [note.markdown]);
  useEffect(() => {
    if (editing) area.current?.focus();
  }, [editing]);
  const near = detail === 'near';
  const tasks = noteTasks(note.markdown);
  const title = noteTitle(note.markdown);
  /* El título ya va en la cabecera: el cuerpo empieza en lo siguiente. */
  const rest_ = note.markdown.replace(/^\s*#{1,3}\s+.*\n?/, '');

  const finish = () => {
    setEditing(false);
    if (draft !== note.markdown) onChange?.(draft);
  };

  const body = editing && near ? (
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
      description="Nota"
      detail={detail}
      bodyPlane="surface"
      state={note.owner ? { word: 'Colgada', reason: 'entra en su contexto' } : { word: 'Suelta', reason: 'la lee Titi' }}
      age={note.updated}
      owner={note.owner}
      onOwnerPress={() => onAction?.('go-owner')}
      threads={note.threads}
      threadHandlers={threadHandlers}
      menu={menuFor(note)}
      onMenuAction={(id) => (id === 'edit' ? setEditing(true) : onAction?.(id as NoteAction))}
      toolbar={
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
      }
      footer={tasks && !near ? <span>{`${tasks.done} de ${tasks.total} hechas`}</span> : null}
    >
      {body}
    </ObjectNode>
  );
}
