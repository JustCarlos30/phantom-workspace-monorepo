import type { HTMLAttributes, Ref, RefObject } from 'react';
import { Button as AriaButton, type Selection } from 'react-aria-components';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Menu } from '../../components/Menu/Menu';
import { ProjectMark, type ProjectMarkVariant } from '../../components/ProjectMark/ProjectMark';
import { Separator } from '../../components/Separator/Separator';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import { cx } from '../../components/cx';
import { CANVAS_ZOOM_STEP, type CanvasHandle } from '../canvas/Canvas';
import { MAX_Z, MIN_Z } from '../canvas/engine/camera';
import type { SidebarProject } from './model';
import instrument from './Instrument.module.css';
import styles from './TopBar.module.css';

/** Lo que se puede hacer con la vista del lienzo. Las teclas son las del lienzo con foco: la barra no las registra. */
export type TopBarViewAction = 'zoom-in' | 'zoom-out' | 'fit' | 'actual-size';

const VIEW: Record<TopBarViewAction, { label: string; shortcut: string }> = {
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
  /** Zoom del lienzo (1 = 100 %). Llega de `Canvas` con `onZoomChange`. */
  zoom?: number;
  /** Con ella se pinta la vista del lienzo. Para un `Canvas`, `bindCanvasView(ref)`. */
  onViewAction?: (action: TopBarViewAction) => void;
  /** Cómo se marca cada proyecto: iniciales (por defecto), carpeta teñida o avatar del repositorio. */
  mark?: ProjectMarkVariant;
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

/** La marca del proyecto: su color en un cuadro con algo que se lee sin color (iniciales, carpeta o avatar). */
function Mark({ project, variant }: { project: SidebarProject; variant: ProjectMarkVariant }) {
  return <ProjectMark name={project.name} tone={project.ambient} initials={project.initials} src={project.avatar} variant={variant} />;
}

const OPEN_FOLDER = ':abrir-carpeta';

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
  zoom,
  onViewAction,
  mark = 'monogram',
  className,
  ref,
  ...rest
}: TopBarProps) {
  const project = projects.find((item) => item.id === activeProjectId) ?? projects[0];
  const zoomText = zoom == null ? '—' : percent.format(zoom);
  const onSelect = (keys: Selection) => {
    const id = keys === 'all' ? undefined : [...keys][0];
    if (id != null && String(id) !== project?.id) onProjectChange?.(String(id));
  };

  return (
    <header data-density="compact" {...rest} ref={ref} className={cx(instrument.instrument, styles.root, className)} data-sheet="">
      {project && (
        <Menu
          aria-label="Proyectos"
          placement="bottom start"
          onAction={(key) => key === OPEN_FOLDER && onOpenFolder?.()}
          trigger={
            <AriaButton className={styles.place} aria-label={`${project.name}, rama ${project.branch}. Cambiar de proyecto`}>
              <Mark project={project} variant={mark} />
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
                  <Mark project={item} variant={mark} />
                  <span className={styles.name}>{item.name}</span>
                  <span className={cx(styles.branch, styles.trail)}>{item.branch}</span>
                </span>
              </Menu.Item>
            ))}
          </Menu.Section>
          {onOpenFolder && <Menu.Separator />}
          {onOpenFolder && (
            <Menu.Section aria-label="Carpeta">
              <Menu.Item id={OPEN_FOLDER} icon="folder">
                Abrir carpeta…
              </Menu.Item>
            </Menu.Section>
          )}
        </Menu>
      )}
      {onViewAction && (
        <>
          <Separator orientation="vertical" className={styles.sep} />
          <div className={styles.view} role="group" aria-label="Vista del lienzo">
            <Tooltip content={VIEW['zoom-out'].label} shortcut={VIEW['zoom-out'].shortcut} placement="bottom">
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
                    ...VIEW[id],
                    isDisabled: zoom != null && (id === 'zoom-in' ? zoom >= MAX_Z : zoom <= MIN_Z),
                  })),
                },
                { id: 'encuadre', items: (['fit', 'actual-size'] as const).map((id) => ({ id, ...VIEW[id] })) },
              ]}
            />
            <Tooltip content={VIEW['zoom-in'].label} shortcut={VIEW['zoom-in'].shortcut} placement="bottom">
              <IconButton icon="plus" size="sm" aria-label="Acercar" isDisabled={zoom != null && zoom >= MAX_Z} onPress={() => onViewAction('zoom-in')} />
            </Tooltip>
          </div>
        </>
      )}
    </header>
  );
}
