import type { HTMLAttributes, Ref, RefObject } from 'react';
import { Autocomplete, Button as AriaButton, Dialog, DialogTrigger, useFilter, type Selection } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Menu } from '../../components/Menu/Menu';
import { PopoverPanel } from '../../components/Popover/Popover';
import { ProjectMark } from '../../components/ProjectMark/ProjectMark';
import { SearchField } from '../../components/SearchField/SearchField';
import { Separator } from '../../components/Separator/Separator';
import { StatusDot } from '../../components/Status/Status';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import { cx } from '../../internal/cx';
import { CANVAS_ZOOM_STEP, type CanvasHandle } from '../canvas/Canvas';
import { MAX_Z, MIN_Z } from '../canvas/engine/camera';
import { commandOf, commandsFor, SPACE_COMMANDS } from './commands';
import { useCommands } from './CommandProvider';
import { spaceSummary, type MesaSpace, type SidebarProject } from './model';
import { instrument } from './Instrument.css';
import * as styles from './TopBar.css';

/** Lo que se puede hacer con la vista del lienzo. Las teclas son las del lienzo con foco: la barra no las registra. */
export type TopBarViewAction = 'zoom-in' | 'zoom-out' | 'fit' | 'actual-size';

export const CANVAS_VIEW_KEYS: Record<TopBarViewAction, { label: string; shortcut: string }> = {
  'zoom-in': { label: 'Acercar', shortcut: '+' },
  'zoom-out': { label: 'Alejar', shortcut: '−' },
  fit: { label: 'Ajustar todo', shortcut: '1' },
  'actual-size': { label: 'Tamaño real', shortcut: '0' },
};

export interface TopBarProps extends HTMLAttributes<HTMLElement> {
  /** Proyectos abiertos, en el orden del menú. */
  projects: SidebarProject[];
  /** Proyecto en pantalla. Si no está en `projects`, se muestra el primero. */
  activeProjectId: string;
  /** Proyecto elegido en el menú. Nunca recibe otra cosa que el id de un proyecto de `projects`. */
  onProjectChange?: (id: string) => void;
  /** Con él, el menú ofrece «Abrir carpeta…». */
  onOpenFolder?: () => void;
  /** Con él, el menú ofrece «Renombrar proyecto…» para el proyecto en pantalla. El nombre lo pide quien monta la barra. */
  onRenameProject?: () => void;
  /** Zoom del lienzo (1 = 100 %). Llega de `Canvas` con `onZoomChange`. */
  zoom?: number;
  /** Con ella se pinta la vista del lienzo. Para un `Canvas`, `bindCanvasView(ref)`. */
  onViewAction?: (action: TopBarViewAction) => void;
  /** Espacios del proyecto activo, en orden: los nueve primeros van con Alt 1–9. Sin ellos no hay selector. */
  spaces?: MesaSpace[];
  /** Espacio en pantalla. Si no está en `spaces`, se muestra el primero. */
  activeSpaceId?: string;
  /** Espacio elegido en el selector. */
  onSpaceChange?: (id: string) => void;
  /** Con él, el selector ofrece «Nuevo espacio». */
  onNewSpace?: () => void;
  /** Con él, el selector ofrece «Renombrar espacio…» para el espacio en pantalla. */
  onRenameSpace?: () => void;
  /** Con él, el selector ofrece «Borrar espacio…» para el espacio en pantalla. La confirmación la pide quien monta la barra. */
  onRemoveSpace?: () => void;
  /** Con ellos, el selector ofrece mover el espacio en pantalla un puesto antes o después. */
  onSpaceBefore?: () => void;
  onSpaceAfter?: () => void;
  ref?: Ref<HTMLElement>;
}

const percent = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 0 });

/** Conecta la vista de la barra con un `Canvas`: `onViewAction={bindCanvasView(canvasRef)}`. */
export function bindCanvasView(canvas: RefObject<CanvasHandle | null>) {
  return (action: TopBarViewAction) => {
    const handle = canvas.current;
    if (!handle) return;
    if (action === 'zoom-in') handle.zoomBy(CANVAS_ZOOM_STEP);
    else if (action === 'zoom-out') handle.zoomBy(1 / CANVAS_ZOOM_STEP);
    else if (action === 'fit') handle.fit();
    else handle.zoomTo(1);
  };
}


const OPEN_FOLDER = ':abrir-carpeta';
const RENAME_PROJECT = ':renombrar-proyecto';

/**
 * Barra superior de la mesa: responde «¿dónde estoy?». A la izquierda, el proyecto con su color y su
 * rama (el único sitio donde están); a la derecha, a qué distancia miras el lienzo.
 *
 * @status alpha
 */
export function TopBar({
  projects,
  activeProjectId,
  onProjectChange,
  onOpenFolder,
  onRenameProject,
  zoom,
  onViewAction,
  spaces,
  activeSpaceId,
  onSpaceChange,
  onNewSpace,
  onRenameSpace,
  onRemoveSpace,
  onSpaceBefore,
  onSpaceAfter,
  className,
  ref,
  ...rest
}: TopBarProps) {
  const project = projects.find((item) => item.id === activeProjectId) ?? projects[0];
  /* Las hojas (Entorno, Historial) salen del registro y solo si quien monta la mesa les puso manejador. */
  const commands = useCommands();
  const sheets = commands ? commandsFor('top-bar').filter((command) => commands.can(command.id)) : [];
  const zoomText = zoom == null ? '—' : percent.format(zoom);
  const onSelect = (keys: Selection) => {
    const id = keys === 'all' ? undefined : [...keys][0];
    if (id != null && String(id) !== project?.id) onProjectChange?.(String(id));
  };

  return (
    <header data-density="compact" {...rest} ref={ref} className={cx(instrument, styles.root, className)} data-sheet="">
      {project && (
        <Menu
          aria-label="Proyectos"
          placement="bottom start"
          onAction={(key) => (key === OPEN_FOLDER ? onOpenFolder?.() : key === RENAME_PROJECT ? onRenameProject?.() : undefined)}
          trigger={
            <AriaButton className={styles.place} aria-label={`${project.name}, rama ${project.branch}. Cambiar de proyecto`}>
              <ProjectMark tone={project.ambient} />
              <span className={styles.name}>{project.name}</span>
              <span className={styles.branch}>
                <Icon name="branch" size="sm" />
                <span className={styles.clip}>{project.branch}</span>
              </span>
              <Icon name="chevron-down" size="sm" className={styles.chev} />
            </AriaButton>
          }
        >
          <Menu.Section
            title="Proyectos"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={[project.id]}
            onSelectionChange={onSelect}
          >
            {projects.map((item) => (
              <Menu.Item key={item.id} id={item.id} textValue={`${item.name}, rama ${item.branch}`}>
                <span className={styles.option}>
                  <ProjectMark tone={item.ambient} />
                  <span className={styles.name}>{item.name}</span>
                  <span className={cx(styles.branch, styles.trail)}>{item.branch}</span>
                </span>
              </Menu.Item>
            ))}
          </Menu.Section>
          {(onOpenFolder || onRenameProject) && <Menu.Separator />}
          {(onOpenFolder || onRenameProject) && (
            <Menu.Section aria-label="Carpeta">
              {onRenameProject && (
                <Menu.Item id={RENAME_PROJECT} icon="edit">
                  Renombrar proyecto…
                </Menu.Item>
              )}
              {onOpenFolder && (
                <Menu.Item id={OPEN_FOLDER} icon="plus">
                  Abrir carpeta…
                </Menu.Item>
              )}
            </Menu.Section>
          )}
        </Menu>
      )}
      {spaces && spaces.length > 0 && (
        <SpaceSwitcher spaces={spaces} activeSpaceId={activeSpaceId} onSpaceChange={onSpaceChange} onNewSpace={onNewSpace} onRenameSpace={onRenameSpace} onRemoveSpace={onRemoveSpace} onSpaceBefore={onSpaceBefore} onSpaceAfter={onSpaceAfter} />
      )}
      {sheets.length > 0 && (
        <>
          <Separator orientation="vertical" className={styles.sep} />
          <div className={styles.view} role="group" aria-label="Hojas">
            {sheets.map((sheet) => (
              <Tooltip key={sheet.id} content={sheet.label} shortcut={sheet.shortcut} placement="bottom">
                <IconButton icon={sheet.icon!} size="sm" aria-label={sheet.label} onPress={() => commands?.run(sheet.id)} />
              </Tooltip>
            ))}
          </div>
        </>
      )}
      {onViewAction && (
        <>
          <Separator orientation="vertical" className={styles.sep} />
          <div className={styles.view} role="group" aria-label="Vista del lienzo">
            <Tooltip content={CANVAS_VIEW_KEYS['zoom-out'].label} shortcut={CANVAS_VIEW_KEYS['zoom-out'].shortcut} placement="bottom">
              <IconButton icon="minus" size="sm" aria-label="Alejar" isDisabled={zoom != null && zoom <= MIN_Z} onPress={() => onViewAction('zoom-out')} />
            </Tooltip>
            <Menu
              aria-label="Vista del lienzo"
              placement="bottom"
              onAction={(key) => onViewAction(key as TopBarViewAction)}
              trigger={
                <Button variant="ghost" size="sm" aria-label={`Zoom ${zoomText}. Opciones de vista`}>
                  <span className={styles.zoom}>{zoomText}</span>
                </Button>
              }
              items={[
                {
                  id: 'zoom',
                  items: (['zoom-in', 'zoom-out'] as const).map((id) => ({
                    id,
                    ...CANVAS_VIEW_KEYS[id],
                    isDisabled: zoom != null && (id === 'zoom-in' ? zoom >= MAX_Z : zoom <= MIN_Z),
                  })),
                },
                { id: 'encuadre', items: (['fit', 'actual-size'] as const).map((id) => ({ id, ...CANVAS_VIEW_KEYS[id] })) },
              ]}
            />
            <Tooltip content={CANVAS_VIEW_KEYS['zoom-in'].label} shortcut={CANVAS_VIEW_KEYS['zoom-in'].shortcut} placement="bottom">
              <IconButton icon="plus" size="sm" aria-label="Acercar" isDisabled={zoom != null && zoom >= MAX_Z} onPress={() => onViewAction('zoom-in')} />
            </Tooltip>
          </div>
        </>
      )}
    </header>
  );
}

interface SpaceSwitcherProps {
  spaces: MesaSpace[];
  activeSpaceId?: string;
  onSpaceChange?: (id: string) => void;
  onNewSpace?: () => void;
  onRenameSpace?: () => void;
  onRemoveSpace?: () => void;
  onSpaceBefore?: () => void;
  onSpaceAfter?: () => void;
}

/**
 * Selector de espacios: las páginas del lienzo del proyecto, después del proyecto como en una ruta
 * («proyecto / espacio»). Se abre con la búsqueda enfocada; cada fila dice lo más urgente que tiene dentro
 * y su atajo (Alt 1–9). Los atajos los escucha el registro, no la barra.
 */
function SpaceSwitcher({ spaces, activeSpaceId, onSpaceChange, onNewSpace, onRenameSpace, onRemoveSpace, onSpaceBefore, onSpaceAfter }: SpaceSwitcherProps) {
  const { contains } = useFilter({ sensitivity: 'base' });
  const active = spaces.find((space) => space.id === activeSpaceId) ?? spaces[0]!;
  const position = spaces.indexOf(active) + 1;
  return (
    <>
      <span className={styles.slash} aria-hidden="true">
        /
      </span>
      <DialogTrigger>
        <AriaButton className={styles.place} aria-label={`Espacio ${active.name}, ${position} de ${spaces.length}. Cambiar de espacio`}>
          <span className={styles.name}>{active.name}</span>
          <Icon name="chevron-down" size="sm" className={styles.chev} />
        </AriaButton>
        <PopoverPanel placement="bottom start" className={styles.spaces}>
          <Dialog aria-label="Espacios" className={styles.spacesBody}>
            {({ close }) => (
              <>
                <Autocomplete filter={contains}>
                  <SearchField autoFocus aria-label="Buscar espacio" placeholder="Buscar espacio" size="sm" className={styles.search} />
                  <Menu
                    aria-label="Espacios"
                    selectionMode="single"
                    selectedKeys={[active.id]}
                    className={styles.spaceList}
                    onAction={(key) => {
                      if (String(key) !== active.id) onSpaceChange?.(String(key));
                      close();
                    }}
                    renderEmptyState={() => <p className={styles.none}>Ningún espacio se llama así.</p>}
                  >
                    {spaces.map((space, index) => {
                      const summary = spaceSummary(space);
                      const command = SPACE_COMMANDS[index];
                      return (
                        <Menu.Item
                          key={space.id}
                          id={space.id}
                          textValue={summary ? `${space.name}, ${summary.word}` : space.name}
                          shortcut={command ? commandOf(command).shortcut : undefined}
                        >
                          <span className={styles.option}>
                            <span className={styles.name}>{space.name}</span>
                            {summary && (
                              <span className={styles.state}>
                                <StatusDot status={summary.status} />
                                {summary.word}
                              </span>
                            )}
                          </span>
                        </Menu.Item>
                      );
                    })}
                  </Menu>
                </Autocomplete>
                {(onNewSpace || onRenameSpace || onRemoveSpace || onSpaceBefore || onSpaceAfter) && <Separator />}
                {onRenameSpace && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="edit"
                    className={styles.newSpace}
                    onPress={() => {
                      close();
                      onRenameSpace();
                    }}
                  >
                    Renombrar «{active.name}»…
                  </Button>
                )}
                {/* Mover no cierra el selector: se ve el orden nuevo y se puede seguir moviendo. */}
                {onSpaceBefore && (
                  <Button variant="ghost" size="sm" icon="chevron-up" className={styles.newSpace} onPress={onSpaceBefore}>
                    Mover «{active.name}» antes
                  </Button>
                )}
                {onSpaceAfter && (
                  <Button variant="ghost" size="sm" icon="chevron-down" className={styles.newSpace} onPress={onSpaceAfter}>
                    Mover «{active.name}» después
                  </Button>
                )}
                {onRemoveSpace && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="trash"
                    className={styles.newSpace}
                    onPress={() => {
                      close();
                      onRemoveSpace();
                    }}
                  >
                    Borrar «{active.name}»…
                  </Button>
                )}
                {onNewSpace && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="plus"
                    className={styles.newSpace}
                    onPress={() => {
                      close();
                      onNewSpace();
                    }}
                  >
                    Nuevo espacio
                  </Button>
                )}
              </>
            )}
          </Dialog>
        </PopoverPanel>
      </DialogTrigger>
    </>
  );
}
