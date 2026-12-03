import type { HTMLAttributes, Ref } from 'react';
import { Button } from '../../components/Button/Button';
import { IconButton } from '../../components/IconButton/IconButton';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import { cx } from '../../components/cx';
import { commandOf, commandsFor, type CommandId } from './commands';
import { useCommands, useRunCommand } from './CommandProvider';
import instrument from './Instrument.module.css';
import styles from './Dock.module.css';

export interface DockProps extends HTMLAttributes<HTMLElement> {
  /**
   * Comando pulsado (`canvas.terminal`, `session.new`…). Sin él, dentro de un `CommandProvider` se ejecuta en
   * el registro y solo se ofrecen las herramientas que tienen manejador.
   */
  onCommand?: (id: CommandId) => void;
  ref?: Ref<HTMLElement>;
}

/** La acción principal de la mesa: la única en tinta. */
const PRIMARY: CommandId = 'session.new';

/**
 * Dock de la mesa: las herramientas de crear, como la barra inferior de Figma. Terminal, navegador y nota
 * en el lienzo, y «Nueva sesión» como única acción principal. Pedir y lo que te necesita no van aquí: son
 * de Phantom, que vive a su lado.
 *
 * @status alpha
 */
export function Dock({ onCommand, className, ref, ...rest }: DockProps) {
  const run = useRunCommand(onCommand);
  const commands = useCommands();
  const tools = commandsFor('dock').filter((command) => command.id !== PRIMARY && (onCommand != null || commands == null || commands.can(command.id)));
  const primary = commandOf(PRIMARY);
  return (
    <section {...rest} ref={ref} aria-label="Crear" className={cx(instrument.instrument, instrument.pill, styles.root, className)} data-sheet="">
      {tools.map((tool) => (
        <Tooltip key={tool.id} content={tool.label} shortcut={tool.shortcut}>
          <IconButton icon={tool.icon!} shape="pill" aria-label={tool.label} onPress={() => run?.(tool.id)} />
        </Tooltip>
      ))}
      <Tooltip content={primary.label} shortcut={primary.shortcut}>
        <Button variant="primary" shape="pill" icon={primary.icon} onPress={() => run?.(primary.id)}>
          {primary.label}
        </Button>
      </Tooltip>
    </section>
  );
}
