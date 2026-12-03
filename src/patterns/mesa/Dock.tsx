import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { Badge } from '../../components/Badge/Badge';
import { Button } from '../../components/Button/Button';
import { IconButton } from '../../components/IconButton/IconButton';
import { Titi, type TitiMood } from '../../components/Titi/Titi';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import { cx } from '../../components/cx';
import { commandOf, type CommandId } from './commands';
import { useRunCommand } from './CommandProvider';
import instrument from './Instrument.module.css';
import styles from './Dock.module.css';

export interface DockProps extends HTMLAttributes<HTMLElement> {
  /** Ánimo de Titi: el de lo más urgente (te necesita › trabajando › reposo). */
  mood?: TitiMood;
  /** Muestra a Titi. Va en falso cuando la escena ya tiene su Titi (el lienzo vacío): uno por escena. */
  titi?: boolean;
  /** La voz: qué pasa ahora, en una frase («Leyendo Sidebar.tsx», «Todo en orden»). */
  voice?: ReactNode;
  /** Sesiones que te necesitan: cuenta de la bandeja. */
  pending?: number;
  /**
   * Comando pulsado (`inbox.next`, `palette.open`, `session.new`). Sin él, dentro de un `CommandProvider` se
   * ejecuta en el registro. Nombre, icono y atajo de cada botón salen del registro (`commands.ts`).
   */
  onCommand?: (id: CommandId) => void;
  /**
   * El campo «Pide o busca…» (`Composer`). Con él, el dock es el centro de mandos: el campo sustituye a la
   * búsqueda y lo escrito va a Phantom.
   */
  composer?: ReactNode;
  /** Titi abre o repliega la conversación con Phantom. Sin él, Titi solo acompaña. */
  onPresencePress?: () => void;
  /** La conversación está abierta. */
  presenceExpanded?: boolean;
  ref?: Ref<HTMLElement>;
}

/**
 * Dock de la mesa: responde «¿qué hago ahora?». Lleva el único Titi de la escena y su voz, la bandeja
 * con lo que te necesita, la búsqueda y la acción principal.
 *
 * @status alpha
 */
export function Dock({
  mood = 'idle',
  titi = true,
  voice,
  pending = 0,
  onCommand,
  composer,
  onPresencePress,
  presenceExpanded,
  className,
  ref,
  ...rest
}: DockProps) {
  const run = useRunCommand(onCommand);
  const inbox = commandOf('inbox.next');
  const search = commandOf('palette.open');
  const create = commandOf('session.new');
  const inboxName = pending ? `${inbox.label}: ${pending}` : `${inbox.label}: nada pendiente`;
  return (
    <section {...rest} ref={ref} aria-label="Dock" className={cx(instrument.instrument, instrument.pill, styles.root, className)} data-sheet="" data-composer={composer ? '' : undefined} data-mood={mood}>
      {titi && (
        <span className={styles.presence}>
          {onPresencePress ? (
            <button
              type="button"
              className={styles['titi-button']}
              aria-label={presenceExpanded ? 'Replegar Phantom' : 'Abrir Phantom'}
              aria-expanded={presenceExpanded}
              onClick={onPresencePress}
            >
              <Titi size="md" mood={mood} live={mood === 'working'} dot={false} />
            </button>
          ) : (
            <Titi size="md" mood={mood} live={mood === 'working'} dot={false} />
          )}
          {voice != null && (
            <span className={styles.voice} role="status">
              {voice}
            </span>
          )}
        </span>
      )}
      {composer}
      <span className={styles.actions}>
        {!composer && (
        <span className={styles.badged}>
          <Tooltip content={pending ? `${inbox.label} · ${pending}` : `${inbox.label} · nada pendiente`} shortcut={inbox.shortcut}>
            <IconButton icon={inbox.icon!} shape="pill" aria-label={inboxName} onPress={() => run?.(inbox.id)} />
          </Tooltip>
          {pending > 0 && <Badge tone="attention" count={pending} className={styles.badge} aria-hidden="true" />}
        </span>
        )}
        {!composer && (
          <Tooltip content={search.label} shortcut={search.shortcut}>
            <IconButton icon={search.icon!} shape="pill" aria-label={search.label} onPress={() => run?.(search.id)} />
          </Tooltip>
        )}
        <Tooltip content={create.label} shortcut={create.shortcut}>
          <Button variant="primary" shape="pill" icon={create.icon} onPress={() => run?.(create.id)}>
            {create.label}
          </Button>
        </Tooltip>
      </span>
    </section>
  );
}
