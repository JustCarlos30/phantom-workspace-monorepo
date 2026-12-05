import { Fragment, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { Dialog, DialogTrigger, ToggleButtonGroup, type Key } from 'react-aria-components';
import { IconButton } from '../../components/IconButton/IconButton';
import { Kbd } from '../../components/Kbd/Kbd';
import { PopoverPanel } from '../../components/Popover/Popover';
import { Separator } from '../../components/Separator/Separator';
import { ToggleButton } from '../../components/ToggleButton/ToggleButton';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import { cx } from '../../components/cx';
import { commandOf, SPACE_COMMANDS, TOOL_COMMANDS, type CanvasTool, type CommandId } from './commands';
import { useCommands, useRunCommand } from './CommandProvider';
import instrument from './Instrument.module.css';
import { CANVAS_VIEW_KEYS } from './TopBar';
import styles from './CanvasBar.module.css';

export interface CanvasBarProps extends HTMLAttributes<HTMLElement> {
  /** Herramienta del puntero en uso. La pone quien monta la mesa con los comandos `tool.*`. */
  tool?: CanvasTool;
  /** El minimapa (`Minimap`). Sin él, la barra no ofrece el botón. */
  minimap?: ReactNode;
  /** Minimapa a la vista (`view.minimap`, tecla M). */
  minimapOpen?: boolean;
  /** Ayuda abierta (controlada). `help.shortcuts` (tecla ?) la abre desde el teclado. */
  helpOpen?: boolean;
  onHelpOpenChange?: (open: boolean) => void;
  /**
   * Comando pulsado. Sin él, dentro de un `CommandProvider` se ejecuta en el registro y solo se ofrece lo
   * que tiene manejador.
   */
  onCommand?: (id: CommandId) => void;
  ref?: Ref<HTMLElement>;
}

const TOOLS: readonly CanvasTool[] = ['select', 'hand', 'comment'];

/** Teclas de un atajo para `Kbd`: «Ctrl K» → [Ctrl, K]; una secuencia («G, N») se pinta paso a paso. */
function Shortcut({ value }: { value: string }) {
  const steps = value.split(',').map((step) => step.trim().split(/\s+/));
  return (
    <span className={styles.keys}>
      {steps.map((keys, index) => (
        <Fragment key={keys.join('+')}>
          {index > 0 && <span className={styles.then}>luego</span>}
          <Kbd keys={keys} size="sm" />
        </Fragment>
      ))}
    </span>
  );
}

interface HelpRow {
  label: string;
  shortcut: string;
}

/** La ayuda sale del registro: lo que se ofrece en esta mesa, con su nombre y su tecla. */
function helpGroups(can: (id: CommandId) => boolean): { title: string; rows: HelpRow[] }[] {
  const rows = (ids: readonly CommandId[]) =>
    ids.filter(can).flatMap((id) => {
      const command = commandOf(id);
      return command.shortcut ? [{ label: command.label, shortcut: command.shortcut }] : [];
    });
  const view = Object.values(CANVAS_VIEW_KEYS).map(({ label, shortcut }) => ({ label, shortcut }));
  const spaces = SPACE_COMMANDS.some(can) ? [{ label: 'Ir a un espacio', shortcut: 'Alt 1–9' }] : [];
  return [
    {
      title: 'Lienzo',
      rows: [
        ...rows(['tool.select', 'tool.hand', 'tool.comment']),
        { label: 'Mover mientras la pulsas', shortcut: 'Espacio' },
        ...view,
        ...rows(['view.minimap']),
      ],
    },
    { title: 'Crear', rows: rows(['canvas.terminal', 'canvas.browser', 'canvas.note', 'session.new']) },
    { title: 'Phantom', rows: rows(['palette.open', 'voice.toggle', 'inbox.next']) },
    { title: 'Espacios', rows: spaces },
  ].filter((group) => group.rows.length > 0);
}

/**
 * Barra del lienzo: con qué actúa el puntero (Seleccionar, Mano, Comentario), el minimapa y la ayuda. Vive
 * en la esquina de abajo a la derecha, como en Figma y Miro; el minimapa crece hacia arriba desde ella.
 * El zoom no está aquí: es la distancia al lienzo y la enseña la barra superior.
 *
 * @status alpha
 */
export function CanvasBar({
  tool = 'select',
  minimap,
  minimapOpen = false,
  helpOpen,
  onHelpOpenChange,
  onCommand,
  className,
  ref,
  ...rest
}: CanvasBarProps) {
  const run = useRunCommand(onCommand);
  const commands = useCommands();
  const can = (id: CommandId) => onCommand != null || commands == null || commands.can(id);
  const tools = TOOLS.filter((id) => can(TOOL_COMMANDS[id]));
  const map = commandOf('view.minimap');
  const help = commandOf('help.shortcuts');
  /* El lienzo en una columna; crear, Phantom y espacios en la otra. */
  const groups = helpGroups(can);
  const helpColumns = [groups.slice(0, 1), groups.slice(1)];
  const onTool = (keys: Set<Key>) => {
    const next = [...keys][0] as CanvasTool | undefined;
    if (next && next !== tool) run?.(TOOL_COMMANDS[next]);
  };

  return (
    <section {...rest} ref={ref} aria-label="Lienzo" className={cx(styles.root, className)}>
      {minimap != null && minimapOpen && <div className={cx(instrument.instrument, styles.map)} data-sheet="">{minimap}</div>}
      <div className={cx(instrument.instrument, styles.bar)} data-density="compact" data-sheet="">
        {tools.length > 0 && (
          <ToggleButtonGroup
            aria-label="Herramientas"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[tool]}
            onSelectionChange={onTool}
            className={styles.tools}
          >
            {tools.map((id) => {
              const command = commandOf(TOOL_COMMANDS[id]);
              return (
                <Tooltip key={id} content={command.label} shortcut={command.shortcut}>
                  <ToggleButton id={id} icon={command.icon} variant="ghost" size="sm" aria-label={command.label} />
                </Tooltip>
              );
            })}
          </ToggleButtonGroup>
        )}
        {tools.length > 0 && <Separator orientation="vertical" className={styles.sep} />}
        {minimap != null && can('view.minimap') && (
          <Tooltip content={minimapOpen ? 'Ocultar minimapa' : 'Mostrar minimapa'} shortcut={map.shortcut}>
            <ToggleButton
              icon={map.icon}
              variant="ghost"
              size="sm"
              aria-label={map.label}
              isSelected={minimapOpen}
              onChange={() => run?.('view.minimap')}
            />
          </Tooltip>
        )}
        <DialogTrigger isOpen={helpOpen} onOpenChange={onHelpOpenChange}>
          <Tooltip content={help.label} shortcut={help.shortcut}>
            <IconButton icon={help.icon!} size="sm" aria-label={help.label} />
          </Tooltip>
          <PopoverPanel placement="top end" className={styles.help}>
            <Dialog aria-label="Atajos de la mesa" className={styles['help-body']}>
              {helpColumns.map((column, index) => (
                <div key={index} className={styles.column}>
                  {column.map((group) => (
                <section key={group.title} className={styles.group} aria-label={group.title}>
                  <span className={styles.title} aria-hidden="true">
                    {group.title}
                  </span>
                  <dl className={styles.rows}>
                    {group.rows.map((row) => (
                      <div key={row.label} className={styles.row}>
                        <dt>{row.label}</dt>
                        <dd>
                          <Shortcut value={row.shortcut} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
                  ))}
                </div>
              ))}
              <p className={styles.note}>Con una terminal enfocada, el teclado es suyo: la mesa no escucha nada.</p>
            </Dialog>
          </PopoverPanel>
        </DialogTrigger>
      </div>
    </section>
  );
}
