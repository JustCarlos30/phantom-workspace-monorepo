import type { HTMLAttributes, Ref } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Menu } from '../../components/Menu/Menu';
import { Separator } from '../../components/Separator/Separator';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import { cx } from '../../components/cx';
import { commandsFor, type CommandId } from './commands';
import { useRunCommand } from './CommandProvider';
import type { SidebarProject } from './model';
import instrument from './Instrument.module.css';
import styles from './TopBar.module.css';

export interface TopBarProps extends HTMLAttributes<HTMLElement> {
  projects: SidebarProject[];
  activeProjectId: string;
  onProjectChange?: (id: string) => void;
  onOpenFolder?: () => void;
  /**
   * Comando de la vista pulsado (`view.zoom-out`, `view.zoom-in`, `view.fit`). Sin él, dentro de un
   * `CommandProvider` se ejecuta en el registro. Nombre, icono y atajo salen de `commands.ts`.
   */
  onCommand?: (id: CommandId) => void;
  ref?: Ref<HTMLElement>;
}

/**
 * Barra superior de la mesa: responde «¿dónde estoy?». Es el único sitio con el proyecto y su rama;
 * a la derecha, la vista del lienzo.
 *
 * @status alpha
 */
export function TopBar({ projects, activeProjectId, onProjectChange, onOpenFolder, onCommand, className, ref, ...rest }: TopBarProps) {
  const run = useRunCommand(onCommand);
  const project = projects.find((item) => item.id === activeProjectId) ?? projects[0];
  return (
    <header {...rest} ref={ref} className={cx(instrument.instrument, instrument.pill, styles.root, className)} data-sheet="">
      {project && (
        <Menu
          aria-label="Proyectos"
          placement="bottom"
          onAction={(key) => (key === 'abrir' ? onOpenFolder?.() : onProjectChange?.(String(key)))}
          trigger={
            <AriaButton className={styles.place} aria-label={`${project.name}, rama ${project.branch}. Cambiar de proyecto`}>
              <span className={styles.dot} data-ambient-mark={project.ambient} aria-hidden="true" />
              <span className={styles.name}>{project.name}</span>
              <span className={styles.branch}>
                <Icon name="branch" size="sm" />
                {project.branch}
              </span>
              <Icon name="chevron-down" size="sm" className={styles.chev} />
            </AriaButton>
          }
          items={[
            { id: 'proyectos', title: 'Proyectos', items: projects.map((item) => ({ id: item.id, label: item.name, icon: item.id === project.id ? 'check' : 'folder' })) },
            { id: 'carpeta', items: [{ id: 'abrir', label: 'Abrir carpeta…', icon: 'plus' }] },
          ]}
        />
      )}
      <Separator orientation="vertical" className={styles.sep} />
      <div className={styles.view} role="group" aria-label="Vista del lienzo">
        {commandsFor('top-bar').map((command) => (
          <Tooltip key={command.id} content={command.label} shortcut={command.shortcut}>
            {command.icon ? (
              <IconButton icon={command.icon} size="sm" aria-label={command.label} onPress={() => run?.(command.id)} />
            ) : (
              <Button variant="ghost" size="sm" shape="pill" onPress={() => run?.(command.id)}>
                {command.label}
              </Button>
            )}
          </Tooltip>
        ))}
      </div>
    </header>
  );
}
