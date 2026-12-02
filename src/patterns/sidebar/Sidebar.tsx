import { useMemo, useState, type HTMLAttributes, type Ref } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { Badge } from '../../components/Badge/Badge';
import { Button } from '../../components/Button/Button';
import { cx } from '../../components/cx';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Kbd } from '../../components/Kbd/Kbd';
import { Menu } from '../../components/Menu/Menu';
import { Meter } from '../../components/ProgressBar/ProgressBar';
import { Row, RowItem, RowList, RowSection } from '../../components/Row/Row';
import { SegmentedControl } from '../../components/SegmentedControl/SegmentedControl';
import { Status } from '../../components/Status/Status';
import { Titi } from '../../components/Titi/Titi';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import {
  groupSessions,
  needsYou,
  projectInitials,
  SIDEBAR_AGENT_LABEL,
  sessionWord,
  type SidebarGrouping,
  type SidebarProject,
  type SidebarSession,
  type SidebarUsage,
} from './model';
import styles from './Sidebar.module.css';

export type SidebarHost = 'connected' | 'reconnecting' | 'offline';

const HOST: Record<SidebarHost, { status: 'done' | 'paused' | 'error'; label: string }> = {
  connected: { status: 'done', label: 'Conectado' },
  reconnecting: { status: 'paused', label: 'Reconectando…' },
  offline: { status: 'error', label: 'Sin conexión' },
};

/** Sesiones que caben en el riel antes de resumirse en «+N». */
const RAIL_LIMIT = 8;

export interface SidebarProps extends Omit<HTMLAttributes<HTMLElement>, 'onSelect'> {
  projects: SidebarProject[];
  sessions: SidebarSession[];
  activeProjectId: string;
  /** Agrupación de las sesiones. Controlada o no controlada. */
  grouping?: SidebarGrouping;
  defaultGrouping?: SidebarGrouping;
  onGroupingChange?: (grouping: SidebarGrouping) => void;
  /** Sesión abierta. */
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Riel contraído. Controlado o no controlado. */
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  onProjectChange?: (id: string) => void;
  onNewSession?: () => void;
  onSearch?: () => void;
  onInbox?: () => void;
  onSettings?: () => void;
  /** Límites de uso de los proveedores; se muestra el más cargado en el riel. */
  usage?: SidebarUsage[];
  host?: SidebarHost;
  /** Vista abierta desde la barra: queda marcada su fila. */
  view?: 'search' | 'inbox' | null;
  ref?: Ref<HTMLElement>;
}

function ProjectMark({ project, size = 'md' }: { project: SidebarProject; size?: 'sm' | 'md' }) {
  return (
    <span className={styles.mark} data-size={size} data-ambient-mark={project.ambient} aria-hidden="true">
      {projectInitials(project.name)}
    </span>
  );
}

function useControlled<T>(value: T | undefined, initial: T, onChange?: (next: T) => void) {
  const [inner, setInner] = useState(initial);
  const current = value ?? inner;
  const set = (next: T) => {
    if (value === undefined) setInner(next);
    onChange?.(next);
  };
  return [current, set] as const;
}

/**
 * Barra lateral flotante de Phantom Workspace: proyecto, búsqueda, bandeja y sesiones agrupadas por
 * estado o por proyecto, con Titi como la presencia de cada agente. Contraída queda como riel.
 *
 * @status deprecated
 * @deprecated Usar `SessionRail` (Patterns/Mesa/SessionRail) con `TopBar` y `Dock`: la mesa reparte
 * proyecto, sesiones y acciones en tres instrumentos. Se retira en la siguiente major. Ver ADR 0006.
 */
export function Sidebar({
  projects,
  sessions,
  activeProjectId,
  grouping: groupingProp,
  defaultGrouping = 'state',
  onGroupingChange,
  selectedId,
  onSelect,
  collapsed: collapsedProp,
  defaultCollapsed = false,
  onCollapsedChange,
  onProjectChange,
  onNewSession,
  onSearch,
  onInbox,
  onSettings,
  usage = [],
  host = 'connected',
  view = null,
  className,
  ref,
  ...rest
}: SidebarProps) {
  const [grouping, setGrouping] = useControlled(groupingProp, defaultGrouping, onGroupingChange);
  const [collapsed, setCollapsed] = useControlled(collapsedProp, defaultCollapsed, onCollapsedChange);
  const project = projects.find((item) => item.id === activeProjectId) ?? projects[0];
  const projectById = useMemo(() => new Map(projects.map((item) => [item.id, item])), [projects]);
  const groups = useMemo(
    () => groupSessions(grouping, sessions, projects, activeProjectId),
    [grouping, sessions, projects, activeProjectId],
  );
  const pending = sessions.filter(needsYou).length;
  const worst = usage.reduce<SidebarUsage | undefined>((top, item) => (!top || item.percent > top.percent ? item : top), undefined);
  const hostInfo = HOST[host];

  if (collapsed) {
    const ordered = groupSessions('state', sessions, projects).flatMap((group) => group.sessions);
    const shown = ordered.slice(0, RAIL_LIMIT);
    const extra = ordered.length - shown.length;
    return (
      <aside {...rest} ref={ref} className={cx(styles.root, className)} data-collapsed="" aria-label="Navegación del espacio">
        <div className={styles.rail}>
          {project && (
            <Tooltip content={`${project.name} · Expandir`} placement="right">
              <AriaButton className={styles.tile} aria-label={`${project.name}. Expandir barra lateral`} onPress={() => setCollapsed(false)}>
                <ProjectMark project={project} />
              </AriaButton>
            </Tooltip>
          )}
          <Tooltip content="Buscar" shortcut="Ctrl K" placement="right">
            <IconButton icon="search" aria-label="Buscar" onPress={onSearch} />
          </Tooltip>
          <span className={styles.badged}>
            <Tooltip content={pending ? `Bandeja · ${pending} te necesitan` : 'Bandeja · sin pendientes'} placement="right">
              <IconButton icon="inbox" aria-label={pending ? `Bandeja: ${pending} te necesitan` : 'Bandeja: sin pendientes'} onPress={onInbox} />
            </Tooltip>
            {pending > 0 && <Badge tone="attention" count={pending} className={styles.badge} aria-hidden="true" />}
          </span>
          <span className={styles['rail-line']} aria-hidden="true" />
          <nav className={styles['rail-sessions']} aria-label="Sesiones">
            {shown.map((session) => (
              <Tooltip key={session.id} content={`${session.title} · ${sessionWord(session)}`} placement="right">
                <AriaButton
                  className={styles.tile}
                  aria-label={`${session.title}, ${sessionWord(session)}`}
                  aria-current={selectedId === session.id ? 'true' : undefined}
                  onPress={() => onSelect?.(session.id)}
                >
                  <Titi size="md" mood={session.status} live={session.status === 'working'} />
                </AriaButton>
              </Tooltip>
            ))}
            {extra > 0 && (
              <AriaButton className={cx(styles.tile, styles.more)} aria-label={`${extra} sesiones más. Expandir`} onPress={() => setCollapsed(false)}>
                +{extra}
              </AriaButton>
            )}
          </nav>
          <div className={styles['rail-foot']}>
            {worst && (
              <Tooltip content={`Límite más cargado · ${worst.label}`} placement="right">
                <AriaButton className={styles.tile} data-tone={worst.percent >= 90 ? 'danger' : worst.percent >= 75 ? 'attention' : undefined} aria-label={`Límite más cargado: ${worst.label}, ${worst.percent} %`} onPress={() => setCollapsed(false)}>
                  <span className={styles.percent}>{worst.percent}%</span>
                </AriaButton>
              </Tooltip>
            )}
            <Tooltip content={`Configuración · ${hostInfo.label}`} placement="right">
              <IconButton icon="settings" aria-label="Configuración" onPress={onSettings} />
            </Tooltip>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside {...rest} ref={ref} className={cx(styles.root, className)} aria-label="Navegación del espacio">
      <header className={styles.head}>
        {project && (
          <Menu
            aria-label="Proyectos"
            placement="bottom start"
            onAction={(key) => onProjectChange?.(String(key))}
            trigger={
              <AriaButton className={styles.switch} aria-label={`${project.name}, rama ${project.branch}. Cambiar de proyecto`}>
                <ProjectMark project={project} />
                <span className={styles['switch-text']}>
                  <span className={styles['switch-name']}>{project.name}</span>
                  <span className={styles['switch-branch']}>
                    <Icon name="branch" size="sm" /> {project.branch}
                  </span>
                </span>
                <Icon name="chevron-down" size="sm" className={styles['switch-chev']} />
              </AriaButton>
            }
            items={[
              { id: 'proyectos', title: 'Proyectos', items: projects.map((item) => ({ id: item.id, label: item.name, icon: item.id === project.id ? 'check' : 'folder' })) },
              { id: 'abrir', items: [{ id: 'open-folder', label: 'Abrir carpeta…', icon: 'plus' }] },
            ]}
          />
        )}
        <IconButton icon="sidebar" size="sm" aria-label="Contraer barra lateral" onPress={() => setCollapsed(true)} />
      </header>

      <div className={styles.quick}>
        <Row icon="search" meta={<Kbd keys={['Ctrl', 'K']} size="sm" />} isSelected={view === 'search'} onChange={() => onSearch?.()}>
          Buscar
        </Row>
        <Row
          icon="inbox"
          meta={pending > 0 ? <Badge tone="attention" count={pending} label={`${pending} te necesitan`} /> : undefined}
          isSelected={view === 'inbox'}
          onChange={() => onInbox?.()}
        >
          Bandeja
        </Row>
      </div>

      <div className={styles['sessions-head']}>
        <SegmentedControl
          aria-label="Agrupar sesiones"
          size="sm"
          className={styles.grouping}
          options={[
            { id: 'state', label: 'Estado' },
            { id: 'project', label: 'Proyecto' },
          ]}
          value={grouping}
          onChange={setGrouping}
        />
        <Tooltip content="Nueva sesión">
          <IconButton icon="plus" size="sm" aria-label="Nueva sesión" onPress={onNewSession} />
        </Tooltip>
      </div>

      <div className={styles.scroll}>
        {sessions.length === 0 ? (
          <EmptyState
            size="compact"
            icon="terminal"
            title="Sin sesiones"
            actions={<Button size="sm" icon="plus" onPress={onNewSession}>Nueva sesión</Button>}
          >
            Abre una para darle un encargo a un agente.
          </EmptyState>
        ) : (
          <RowList
            aria-label="Sesiones"
            selectionMode="single"
            selectedKeys={selectedId ? [selectedId] : []}
            onSelectionChange={(keys) => {
              const [key] = keys === 'all' ? [] : [...keys];
              if (key != null) onSelect?.(String(key));
            }}
            className={styles.list}
          >
            {groups.map((group) => (
              <RowSection
                key={group.id}
                id={group.id}
                aria-label={group.label}
                title={
                  <span className={styles['group-title']}>
                    {group.project && <ProjectMark project={group.project} size="sm" />}
                    <span className={styles['group-name']}>{group.label}</span>
                    {group.needs > 0 && <Badge tone="attention" count={group.needs} label={`${group.needs} te necesitan`} />}
                    <span className={styles['group-count']}>{group.sessions.length || ''}</span>
                  </span>
                }
              >
                {group.sessions.length === 0 ? (
                  <RowItem id={`${group.id}-empty`} isDisabled textValue="Sin sesiones">
                    <span className={styles.none}>Sin sesiones</span>
                  </RowItem>
                ) : (
                  group.sessions.map((session) => {
                    const origin = grouping === 'state' ? projectById.get(session.projectId)?.name : undefined;
                    const word = sessionWord(session);
                    return (
                      <RowItem key={session.id} id={session.id} textValue={`${session.title}, ${word}`} className={styles.session}>
                        <span className={styles['session-body']}>
                          <Titi size="sm" mood={session.status} live={session.status === 'working'} />
                          <span className={styles.lines}>
                            <span className={styles['title-line']}>
                              <span className={styles.title}>{session.title}</span>
                              {session.updated && <span className={styles.time}>{session.updated}</span>}
                            </span>
                            <span className={styles.sub}>
                              <span className={styles.word} data-status={session.status}>{word}</span>
                              <span aria-hidden="true">·</span>
                              <span>{SIDEBAR_AGENT_LABEL[session.agent]}</span>
                              {session.plan && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Plan {session.plan.done}/{session.plan.total}</span>
                                </>
                              )}
                              {origin && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className={styles.origin}>{origin}</span>
                                </>
                              )}
                            </span>
                          </span>
                        </span>
                      </RowItem>
                    );
                  })
                )}
              </RowSection>
            ))}
          </RowList>
        )}
      </div>

      <footer className={styles.foot}>
        {usage.length > 0 && (
          <div className={styles.usage}>
            {usage.map((item) => (
              <Meter key={item.id} size="sm" label={item.label} value={item.percent} showValue />
            ))}
          </div>
        )}
        <div className={styles['foot-row']}>
          <Status status={hostInfo.status}>{hostInfo.label}</Status>
          <Tooltip content="Configuración">
            <IconButton icon="settings" size="sm" aria-label="Configuración" onPress={onSettings} />
          </Tooltip>
        </div>
      </footer>
    </aside>
  );
}
