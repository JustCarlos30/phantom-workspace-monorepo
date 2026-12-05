import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Input as AriaInput, TextField as AriaTextField } from 'react-aria-components';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Menu, type MenuEntry } from '../../components/Menu/Menu';
import { StatusDot } from '../../components/Status/Status';
import { cx } from '../../components/cx';
import './canvas.tokens.css';
import { ASK_MENU, AskField } from './ObjectNode';
import { GROUP_TONE_LABEL, GROUP_TONES, groupSummary, type CanvasGroup, type GroupTone } from './group';
import styles from './GroupNode.module.css';
import type { CanvasDetail } from './types';

export interface GroupNodeProps extends Omit<ComponentProps<'div'>, 'children' | 'title' | 'onToggle'> {
  group: CanvasGroup;
  /** Banda de zoom del lienzo. */
  detail?: CanvasDetail;
  /** Es el destino de lo que dices o escribes en Phantom (por ejemplo, «Agrúpame todo esto aquí»). */
  selected?: boolean;
  /** Plegar o desplegar. También con Intro sobre la cabecera, en cualquier banda (el doble clic es del lienzo: vuela al grupo). */
  onToggle?: (collapsed: boolean) => void;
  onRename?: (title: string) => void;
  onTone?: (tone: GroupTone) => void;
  /** Quita el marco y deja sus objetos donde están: dejan de ser de la misión. */
  onUngroup?: () => void;
  /** «Preguntar…» sobre la misión: un turno en solo lectura; la respuesta nace como nota colgada del grupo. */
  onAsk?: (question: string) => void;
  /** Acciones de más en la cabecera (cerca). */
  actions?: ReactNode;
}

/** El nombre de la misión, editable en su sitio: Intro guarda, Escape deja el que había. */
function TitleField({ title, onDone }: { title: string; onDone: (value?: string) => void }) {
  const [value, setValue] = useState(title);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.select();
  }, []);
  return (
    <AriaTextField className={styles.rename} aria-label="Nombre de la misión" value={value} onChange={setValue} autoFocus>
      <AriaInput
        ref={ref}
        className={styles.renameinput}
        onBlur={() => onDone(value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onDone(value);
          if (event.key === 'Escape') onDone();
          event.stopPropagation();
        }}
      />
    </AriaTextField>
  );
}

/**
 * Nodo de grupo: la misión dibujada. Desplegado es un marco con su cabecera arriba a la izquierda; plegado,
 * un chip con la misma cabecera. La cabecera es la de `SessionNode`: título, línea de estado y menú.
 * Solo la cabecera (o el chip) es nodo: el interior del marco deja pasar el arrastre al lienzo.
 *
 * Estado: alpha.
 */
export function GroupNode({ group, detail = 'near', selected, onToggle, onRename, onTone, onUngroup, onAsk, actions, className, ...rest }: GroupNodeProps) {
  const titleId = useId();
  const [renaming, setRenaming] = useState(false);
  const [asking, setAsking] = useState(false);
  const summary = groupSummary(group.members);
  const collapsed = group.collapsed === true;

  /* El pliegue se anima solo cuando cambia, no al montar el nodo al pasar por la vista. */
  const previous = useRef(collapsed);
  const motion = previous.current !== collapsed ? (collapsed ? 'fold' : 'unfold') : undefined;
  useEffect(() => {
    previous.current = collapsed;
  }, [collapsed]);

  const toggle = () => onToggle?.(!collapsed);
  const label = [group.title, summary.word, summary.contents, collapsed ? 'plegado' : null].filter(Boolean).join(', ');

  const items: MenuEntry[] = [
    ...(onAsk ? [ASK_MENU] : []),
    {
      id: 'mission',
      items: [
        ...(onToggle ? [{ id: 'toggle', label: collapsed ? 'Desplegar' : 'Plegar', icon: collapsed ? ('chevron-down' as const) : ('chevron-up' as const) }] : []),
        ...(onRename ? [{ id: 'rename', label: 'Renombrar misión', icon: 'edit' as const }] : []),
      ],
    },
    ...(onTone ? [{ id: 'tones', title: 'Tono', items: GROUP_TONES.map((tone) => ({ id: `tone:${tone}`, label: tone === group.tone ? `${GROUP_TONE_LABEL[tone]} (actual)` : GROUP_TONE_LABEL[tone] })) }] : []),
    ...(onUngroup ? [{ id: 'out', items: [{ id: 'ungroup', label: 'Desagrupar', icon: 'layers' as const }] }] : []),
  ].filter((entry) => !('items' in entry) || entry.items.length > 0);

  const menu =
    items.length > 0 ? (
      <Menu
        placement="bottom end"
        items={items}
        onAction={(key) => {
          const id = String(key);
          if (id === 'ask') setAsking(true);
          else if (id === 'toggle') toggle();
          else if (id === 'rename') setRenaming(true);
          else if (id === 'ungroup') onUngroup?.();
          else if (id.startsWith('tone:')) onTone?.(id.slice(5) as GroupTone);
        }}
        trigger={<IconButton icon="more" variant="ghost" size="sm" aria-label={`Más acciones de ${group.title}`} />}
      />
    ) : null;

  const near = detail === 'near';

  const head = (
    <header
      className={styles.head}
      data-canvas-node=""
      data-task-id={group.id}
      tabIndex={0}
      role="group"
      aria-label={label}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target === event.currentTarget) {
          event.preventDefault();
          toggle();
        }
        if (event.key === 'F2' && onRename) setRenaming(true);
        if (event.key === '?' && onAsk && event.target === event.currentTarget) setAsking(true);
      }}
    >
      <div className={styles.titleline}>
        <span className={styles.swatch} aria-hidden="true" />
        {renaming ? (
          <TitleField
            title={group.title}
            onDone={(value) => {
              setRenaming(false);
              const clean = value?.trim();
              if (clean && clean !== group.title) onRename?.(clean);
            }}
          />
        ) : (
          <h3 id={titleId} className={styles.title}>
            {group.title}
          </h3>
        )}
        {near && !renaming ? (
          <span className={styles.tools}>
            {actions}
            {onToggle ? (
              <IconButton
                icon={collapsed ? 'chevron-down' : 'chevron-up'}
                variant="ghost"
                size="sm"
                aria-label={collapsed ? `Desplegar ${group.title}` : `Plegar ${group.title}`}
                onPress={toggle}
              />
            ) : null}
            {menu}
          </span>
        ) : null}
      </div>
      <div className={styles.stateline}>
        {summary.word ? (
          <span className={styles.state} data-tone={summary.needsYou ? summary.tone : undefined}>
            {summary.tone === 'error' ? <Icon name="error" size={near ? 'sm' : 'lg'} className={styles.bad} /> : <StatusDot status={summary.tone ?? 'paused'} live className={styles.mark} />}
            {summary.word}
          </span>
        ) : null}
        {detail !== 'far' || !summary.word ? <span className={styles.contents}>{summary.contents}</span> : null}
      </div>
      {group.next && !collapsed && detail !== 'far' ? (
        <p className={styles.next}>
          <span className={styles.nextlabel}>Próximo</span>
          <span className={styles.nexttext}>{group.next}</span>
        </p>
      ) : null}
      {asking && onAsk && near ? (
        <AskField
          kind="group"
          title={group.title}
          className={styles.ask}
          onCancel={() => setAsking(false)}
          onAsk={(question) => {
            setAsking(false);
            onAsk(question);
          }}
        />
      ) : null}
    </header>
  );

  if (collapsed) {
    return (
      <div
        {...rest}
        role="group"
        aria-labelledby={renaming ? undefined : titleId}
        aria-label={renaming ? group.title : undefined}
        data-tone={group.tone}
        data-detail={detail}
        data-selected={selected || undefined}
        data-needs={summary.needsYou || undefined}
        data-motion={motion}
        className={cx(styles.group, styles.chip, className)}
      >
        {head}
      </div>
    );
  }

  return (
    <div
      {...rest}
      role="group"
      aria-labelledby={renaming ? undefined : titleId}
      aria-label={renaming ? group.title : undefined}
      data-tone={group.tone}
      data-detail={detail}
      data-selected={selected || undefined}
      data-motion={motion}
      className={cx(styles.group, styles.frame, className)}
    >
      {head}
      {group.members.length === 0 ? (
        <div className={styles.empty}>
          <Icon name="layers" size="lg" className={styles.emptyicon} />
          <p className={styles.emptytext}>Arrastra aquí sesiones, notas o navegadores: lo que quede dentro es de esta misión.</p>
        </div>
      ) : null}
    </div>
  );
}
