import { useEffect, useMemo, useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { Badge } from '../../components/Badge/Badge';
import { Button } from '../../components/Button/Button';
import { EmptyState } from '../../components/EmptyState/EmptyState';
import { Disclosure, DisclosureGroup } from '../../components/Disclosure/Disclosure';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Menu, type MenuItemData } from '../../components/Menu/Menu';
import { Meter, ProgressBar } from '../../components/ProgressBar/ProgressBar';
import { RowItem, RowList } from '../../components/Row/Row';
import { SearchField } from '../../components/SearchField/SearchField';
import { Status, StatusDot, type StatusKey } from '../../components/Status/Status';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import { cx } from '../../internal/cx';
import type { IconName } from '../../components/Icon/icons';
import {
  groupByState,
  sessionWord,
  SIDEBAR_AGENT_ICON,
  SIDEBAR_AGENT_LABEL,
  MAP_KIND,
  activeNotice,
  windowLabel,
  type MapItem,
  type Provider,
  type SidebarProject,
  type SidebarSession,
} from './model';
import { commandsFor, type CommandContext, type CommandId } from './commands';
import { useCommands } from './CommandProvider';
import { HoverCard, HoverCardHead, useHoverCard } from './HoverCard';
import { instrument } from './Instrument.css';
import * as styles from './SessionRail.css';

/** Secciones plegables de la barra. */
export type RailBlock = 'attention' | 'working' | 'rest' | 'map';

/** Lo que se puede hacer con una sesión desde su fila: los comandos `session.*` del registro, sin prefijo. */
export type SessionAction = 'open' | 'stop' | 'close' | 'resume' | 'rename' | 'archive';

/** Conexión con el host que da las sesiones. `off` lleva el motivo que ya trae el host. */
export type RailHost = { state: 'connecting' } | { state: 'connected' } | { state: 'off'; message?: string };

const HOST: Record<RailHost['state'], { status: StatusKey; live: boolean; word: string }> = {
  connecting: { status: 'working', live: true, word: 'Conectando con el host' },
  connected: { status: 'done', live: false, word: 'Host conectado' },
  off: { status: 'error', live: false, word: 'Host sin conexión' },
};

const hostWord = (host: RailHost) => (host.state === 'off' && host.message ? `${HOST.off.word}: ${host.message}` : HOST[host.state].word);

/** Sesiones que el riel contraído muestra una a una; el resto se cuenta en «+N». */
const RAIL_SESSIONS = 6;

export interface SessionRailProps extends Omit<HTMLAttributes<HTMLElement>, 'onSelect'> {
  projects: SidebarProject[];
  sessions: SidebarSession[];
  /** Lo demás que hay en el lienzo: navegadores, notas, editores, terminales sueltas. */
  mapItems?: MapItem[];
  providers?: Provider[];
  /** Por qué no hay uso que mostrar («Sin dato del harness»): se dice al pie cuando `providers` va vacío. Sin ella, el pie calla. */
  usageNote?: string;
  /** Estado de la conexión con el host: se dice al pie, y en el riel contraído como un punto. Sin él no se pinta. */
  host?: RailHost;
  /** «Nueva sesión» del estado vacío. Sin él, dentro de un `CommandProvider` lanza `session.new`; fuera, no hay botón. */
  onNewSession?: () => void;
  selectedId?: string | null;
  /** Sesión o elemento del mapa elegido: el lienzo vuela hasta él. */
  onSelect?: (id: string) => void;
  /**
   * Acción de la fila (menú «Más»). Sin ella, dentro de un `CommandProvider` las filas ejecutan los comandos
   * del registro; fuera de él, no llevan acciones.
   */
  onSessionAction?: (id: string, action: SessionAction) => void;
  /** Secciones abiertas al montar. */
  defaultExpanded?: RailBlock[];
  /** Filas por sección antes de «Mostrar N más». */
  rowsPerBlock?: number;
  /** Contraída a riel: solo un botón por sección. Controlada si se pasa. */
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Texto inicial del filtro. */
  defaultFilter?: string;
  ref?: Ref<HTMLElement>;
}

/**
 * Píxeles que ocupa la barra flotando a la izquierda: su ancho (abierta o contraída) y su margen a cada lado.
 * Es lo que se pasa a `Canvas occludeLeft`. Lee los tokens ya resueltos; están en rem.
 */
export function sessionRailOcclusion(collapsed = false): number {
  if (typeof document === 'undefined') return 0;
  const root = getComputedStyle(document.documentElement);
  const rem = parseFloat(root.fontSize) || 16;
  const px = (token: string) => (parseFloat(root.getPropertyValue(token)) || 0) * rem;
  return px(collapsed ? '--ph-width-rail' : '--ph-width-nav') + 2 * px('--ph-inset-float');
}

const SESSION_BLOCKS = ['attention', 'working', 'rest'] as const;

/** Marca de cada proveedor en el pie de uso. */
const PROVIDER_ICON: Record<string, IconName> = { claude: 'claude', codex: 'codex', opencode: 'opencode' };

const BLOCK: Record<RailBlock, { label: string; icon: IconName }> = {
  attention: { label: 'Te necesitan', icon: 'bell' },
  working: { label: 'Trabajando', icon: 'activity' },
  rest: { label: 'En reposo', icon: 'pause' },
  map: { label: 'En el mapa', icon: 'layers' },
};

const MORE = ':mas';

interface ListEntry {
  id: string;
  /** Nombre completo para lectores de pantalla: lo que la fila calla a la vista. */
  label: string;
  text: string;
  icon?: IconName;
  status?: SidebarSession['status'];
  actions?: ReactNode;
}

function List({ label, rowsPerBlock, showAll, onToggleAll, selectedId, onSelect, items }: {
  label: string;
  rowsPerBlock: number;
  showAll: boolean;
  onToggleAll: () => void;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  items: ListEntry[];
}) {
  const shown = showAll ? items : items.slice(0, rowsPerBlock);
  const hidden = items.length - shown.length;
  const toggle = hidden > 0 ? `Mostrar ${hidden} más` : showAll && items.length > rowsPerBlock ? 'Mostrar menos' : null;
  return (
    <RowList
      aria-label={label}
      size="md"
      selectionMode="single"
      selectedKeys={selectedId ? [selectedId] : []}
      onSelectionChange={(keys) => {
        const [key] = keys === 'all' ? [] : [...keys];
        if (key == null) return;
        const id = String(key);
        if (id.endsWith(MORE)) onToggleAll();
        else onSelect?.(id);
      }}
    >
      {shown.map((item) => (
        <RowItem
          key={item.id}
          id={item.id}
          aria-label={item.label}
          icon={item.icon}
          status={item.status}
          live={item.status === 'working'}
          textValue={item.text}
          actions={item.actions}
          data-hovercard={item.id}
        >
          {item.text}
        </RowItem>
      ))}
      {toggle ? (
        <RowItem key={`${label}${MORE}`} id={`${label}${MORE}`} icon={hidden > 0 ? 'chevron-down' : 'chevron-up'} textValue={toggle}>
          <span className={styles.quiet}>{toggle}</span>
        </RowItem>
      ) : null}
    </RowList>
  );
}

/** Acciones de la fila: los comandos del registro con superficie «row-menu» que valen para esta sesión. */
function actionsFor(session: SidebarSession, usable: (id: CommandId) => boolean): MenuItemData[] {
  return commandsFor('row-menu', contextOf(session))
    .filter((command) => usable(command.id))
    .map(({ id, label, icon, shortcut, tone }) => ({ id, label, icon, shortcut, tone }));
}

const contextOf = (session: SidebarSession): CommandContext => ({ session: { id: session.id, status: session.status, ...(session.agent === 'terminal' ? { terminal: true } : {}) } });

const since = (updated?: string) => (updated ? (updated === 'ahora' ? 'ahora' : `hace ${updated}`) : '');

/** «Lleva 1 h 12 min» mientras sigue abierta; «Duró 40 min» si terminó. */
const lasted = (session: SidebarSession) => (session.status === 'done' ? 'Duró' : 'Lleva');

const matches = (query: string, ...fields: (string | undefined)[]) =>
  fields.some((field) => field?.toLocaleLowerCase().includes(query));

/** Lo que la fila de una sesión calla: estado y su motivo, dónde, quién, cuánto lleva y el plan. */
function SessionDetail({ session, project }: { session: SidebarSession; project?: SidebarProject }) {
  const where = project ? `${project.name} · ${project.branch}` : '';
  return (
    <>
      <HoverCardHead title={session.title} subtitle={where} />
      <dl className={styles.facts}>
        <dt className={styles.factLabel}>Estado</dt>
        <dd className={styles.factValue}>
          <Status status={session.status} live={session.status === 'working'}>
            {sessionWord(session)}
          </Status>
        </dd>
        <dt className={styles.factLabel}>Agente</dt>
        <dd className={cx(styles.factValue, styles.factAgent)}>
          <Icon name={SIDEBAR_AGENT_ICON[session.agent]} size="sm" className={styles.factIcon} />
          {SIDEBAR_AGENT_LABEL[session.agent]}
        </dd>
        {session.duration ? (
          <>
            <dt className={styles.factLabel}>{lasted(session)}</dt>
            <dd className={styles.factValue}>{session.duration}</dd>
          </>
        ) : null}
        {session.updated ? (
          <>
            <dt className={styles.factLabel}>Cambió</dt>
            <dd className={styles.factValue}>{since(session.updated)}</dd>
          </>
        ) : null}
        {session.plan ? (
          <>
            <dt className={styles.factLabel}>Plan</dt>
            <dd className={cx(styles.factValue, styles.factPlan)}>
              <ProgressBar aria-label="Plan" size="sm" value={session.plan.done} maxValue={session.plan.total} className={styles.planBar} />
              <span className={styles.planCount}>{`${session.plan.done} de ${session.plan.total}`}</span>
            </dd>
          </>
        ) : null}
      </dl>
    </>
  );
}

function MapDetail({ item, project }: { item: MapItem; project?: SidebarProject }) {
  return (
    <HoverCardHead title={item.title} subtitle={project ? `${MAP_KIND[item.kind].label} · ${project.name}` : MAP_KIND[item.kind].label} />
  );
}

/**
 * Barra de la mesa, con la forma de la barra lateral de Finder: secciones con título pequeño en gris y su
 * conteo (Te necesitan, Trabajando, En reposo, En el mapa), filas de una línea con la marca del agente y el
 * título, un filtro arriba y el uso de los proveedores al pie. El estado va en la marca: una señal en la
 * esquina si te necesita, un respiro si trabaja. El resto (motivo, repositorio, cuánto lleva, plan) sale en
 * una tarjeta al dejar el puntero sobre la fila o al llegar con el teclado. Se contrae a un riel con un botón
 * por sección.
 *
 * @status alpha
 */
export function SessionRail({
  projects,
  sessions,
  mapItems = [],
  providers = [],
  usageNote,
  host,
  onNewSession,
  selectedId,
  onSelect,
  onSessionAction,
  defaultExpanded = ['attention', 'working'],
  rowsPerBlock = 6,
  collapsed: collapsedProp,
  defaultCollapsed = false,
  onCollapsedChange,
  defaultFilter = '',
  className,
  ref,
  ...rest
}: SessionRailProps) {
  const [collapsedState, setCollapsedState] = useState(defaultCollapsed);
  const collapsed = collapsedProp ?? collapsedState;
  const preview = useHoverCard();
  const commands = useCommands();
  /* La fila manda el id del comando: al callback de la barra si lo hay, si no al registro montado. */
  const rowAction: ((session: SidebarSession, id: CommandId) => void) | undefined = onSessionAction
    ? (session, id) => onSessionAction(session.id, id.replace(/^session\./, '') as SessionAction)
    : commands
      ? (session, id) => commands.run(id, contextOf(session))
      : undefined;
  const usable = (session: SidebarSession) => (id: CommandId) => onSessionAction != null || (commands?.can(id, contextOf(session)) ?? false);
  const newSession = onNewSession ?? (commands?.can('session.new') ? () => commands.run('session.new') : undefined);
  const { hide } = preview;
  const setCollapsed = (next: boolean) => {
    hide();
    if (collapsedProp === undefined) setCollapsedState(next);
    onCollapsedChange?.(next);
  };
  const [expanded, setExpanded] = useState<Set<RailBlock>>(() => new Set(defaultExpanded));
  const [showAll, setShowAll] = useState<Set<RailBlock>>(() => new Set());
  const [filter, setFilter] = useState(defaultFilter);
  const query = filter.trim().toLocaleLowerCase();

  /* Si cambian las sesiones, la fila de la tarjeta puede haber cambiado de sección o desaparecido. */
  useEffect(hide, [sessions, mapItems, collapsed, hide]);

  const projectOf = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);
  const repoOf = (projectId: string) => projectOf.get(projectId)?.name ?? '';
  const shownSessions = query
    ? sessions.filter((s) => matches(query, s.title, repoOf(s.projectId), SIDEBAR_AGENT_LABEL[s.agent], sessionWord(s)))
    : sessions;
  const shownMap = query
    ? mapItems.filter((item) => matches(query, item.title, repoOf(item.projectId), MAP_KIND[item.kind].label))
    : mapItems;
  const groups = new Map(groupByState(shownSessions).map((group) => [group.id, group.sessions]));
  const count = (key: RailBlock) => (key === 'map' ? shownMap.length : (groups.get(key)?.length ?? 0));
  const toggleAll = (key: RailBlock) => {
    hide();
    setShowAll((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const sessionItems = (list: SidebarSession[]): ListEntry[] =>
    list.map((session) => {
      const repo = repoOf(session.projectId);
      const agent = SIDEBAR_AGENT_LABEL[session.agent];
      const plan = session.plan ? `, plan ${session.plan.done} de ${session.plan.total}` : '';
      const duration = session.duration ? `, ${lasted(session).toLocaleLowerCase()} ${session.duration}` : '';
      const when = since(session.updated);
      return {
        id: session.id,
        icon: SIDEBAR_AGENT_ICON[session.agent],
        status: session.status,
        label: `${session.title}, ${sessionWord(session)}, ${repo}, ${agent}${plan}${duration}${when ? `, cambió ${when}` : ''}`,
        text: session.title,
        actions: rowAction ? (
          <Menu
            aria-label={`Acciones de ${session.title}`}
            placement="bottom end"
            onAction={(key) => rowAction(session, String(key) as CommandId)}
            trigger={<IconButton icon="more" size="sm" aria-label={`Más acciones de ${session.title}`} />}
            items={[{ id: 'sesion', title: `${repo} · ${agent}`, items: actionsFor(session, usable(session)) }]}
          />
        ) : undefined,
      };
    });

  const mapEntries: ListEntry[] = shownMap.map((item) => ({
    id: item.id,
    icon: MAP_KIND[item.kind].icon,
    label: `${MAP_KIND[item.kind].label}: ${item.title}, ${repoOf(item.projectId)}`,
    text: item.title,
  }));

  /* Riel: una ficha por sesión (las que te necesitan primero) y «+N» para el resto; pulsarla va a la sesión. */
  if (collapsed) {
    const ordered = (['attention', 'working', 'rest'] as const).flatMap((key) => groups.get(key) ?? []);
    const railSessions = ordered.slice(0, RAIL_SESSIONS);
    const openOn = (key?: RailBlock) => {
      if (key) setExpanded((prev) => new Set(prev).add(key));
      setCollapsed(false);
    };
    return (
      <nav
        data-density="compact"
        {...rest}
        ref={ref}
        className={cx(instrument, styles.root, styles.collapsed, className)}
        aria-label="Resumen del espacio"
        data-sheet=""
        data-dots="plain"
      >
        <Tooltip content="Expandir barra" placement="right">
          <IconButton icon="sidebar" size="sm" aria-label="Expandir barra" aria-expanded={false} onPress={() => openOn()} />
        </Tooltip>
        <span className={styles.railBlocks}>
          {railSessions.map((session) => (
            <span key={session.id} className={styles.railItem}>
              <Tooltip content={`${session.title} · ${sessionWord(session)}`} placement="right">
                <IconButton
                  icon={SIDEBAR_AGENT_ICON[session.agent]}
                  size="sm"
                  aria-label={`${session.title}, ${sessionWord(session)}`}
                  aria-pressed={selectedId === session.id}
                  onPress={() => onSelect?.(session.id)}
                />
              </Tooltip>
              {session.status === 'attention' ? <Badge tone="attention" variant="dot" className={styles.railBadge} aria-hidden="true" /> : null}
              {session.status === 'working' ? <StatusDot status="working" live className={styles.railLive} /> : null}
            </span>
          ))}
          {shownSessions.length > railSessions.length ? (
            <Tooltip content={`${shownSessions.length - railSessions.length} sesiones más`} placement="right">
              <IconButton icon="more" size="sm" aria-label={`${shownSessions.length - railSessions.length} sesiones más. Abrir barra`} onPress={() => openOn()} />
            </Tooltip>
          ) : null}
          {shownMap.length > 0 ? (
            <Tooltip content={`${BLOCK.map.label} · ${count('map')}`} placement="right">
              <IconButton icon={BLOCK.map.icon} size="sm" aria-label={`${BLOCK.map.label}: ${count('map')}. Abrir barra`} onPress={() => openOn('map')} />
            </Tooltip>
          ) : null}
        </span>
        {providers.length > 0 || host ? (
          <span className={styles.railFoot}>
            {providers.length > 0 ? (
              <Tooltip content="Uso de proveedores" placement="right">
                <IconButton icon="gauge" size="sm" aria-label="Uso de proveedores. Abrir barra" onPress={() => openOn()} />
              </Tooltip>
            ) : null}
            {host ? (
              <Tooltip content={hostWord(host)} placement="right">
                <span role="status" aria-label={hostWord(host)} className={styles.railHost} data-state={host.state}>
                  <StatusDot status={HOST[host.state].status} live={HOST[host.state].live} />
                </span>
              </Tooltip>
            ) : null}
          </span>
        ) : null}
      </nav>
    );
  }

  const visible = ([...SESSION_BLOCKS, 'map'] as const).filter((key) => count(key) > 0);
  /* Al filtrar se abren todas las secciones con resultados: lo que coincide no se queda escondido. */
  const expandedKeys = query ? new Set<RailBlock>([...expanded, ...visible]) : expanded;
  const nothing = visible.length === 0;

  const previewId = preview.id;
  const previewSession = previewId ? sessions.find((s) => s.id === previewId) : undefined;
  const previewMap = previewId && !previewSession ? mapItems.find((item) => item.id === previewId) : undefined;

  return (
    <nav
      data-density="compact"
      {...rest}
      ref={ref}
      className={cx(instrument, styles.root, className)}
      aria-label="Resumen del espacio"
      data-sheet=""
      data-dots="plain"
    >
      <div className={styles.head}>
        <SearchField
          aria-label="Filtrar sesiones y mapa"
          placeholder="Filtrar"
          size="sm"
          variant="fill"
          value={filter}
          onChange={(value) => {
            hide();
            setFilter(value);
          }}
          className={styles.filter}
        />
        <Tooltip content="Contraer barra">
          <IconButton icon="sidebar" size="sm" aria-label="Contraer barra" aria-expanded onPress={() => setCollapsed(true)} />
        </Tooltip>
      </div>

      <div className={styles.body} {...preview.handlers}>
        {nothing ? (
          query ? (
            <p className={styles.empty}>{`Nada coincide con «${filter.trim()}».`}</p>
          ) : (
            <EmptyState
              size="sm"
              icon="layers"
              title="Aún no hay sesiones"
              headingLevel={2}
              actions={newSession ? <Button size="sm" variant="secondary" icon="plus" onPress={newSession}>Nueva sesión</Button> : undefined}
            >
              Las que abras aparecen aquí, primero las que te necesitan.
            </EmptyState>
          )
        ) : (
          <DisclosureGroup
            variant="sidebar"
            allowsMultipleExpanded
            expandedKeys={expandedKeys}
            onExpandedChange={(keys) => {
              hide();
              setExpanded(new Set([...keys].map(String) as RailBlock[]));
            }}
          >
            {visible.map((key) => (
              <Disclosure key={key} id={key} title={BLOCK[key].label} meta={count(key)} headingLevel={2} inset="none">
                <List
                  label={BLOCK[key].label}
                  rowsPerBlock={rowsPerBlock}
                  showAll={showAll.has(key) || query !== ''}
                  onToggleAll={() => toggleAll(key)}
                  selectedId={selectedId}
                  onSelect={onSelect}
                  items={key === 'map' ? mapEntries : sessionItems(groups.get(key) ?? [])}
                />
              </Disclosure>
            ))}
          </DisclosureGroup>
        )}
      </div>

      {providers.length > 0 || usageNote ? (
        <section className={styles.usage} aria-label="Uso de proveedores">
          {providers.length === 0 ? (
            <p className={styles.offline}>
              <span>Uso de proveedores</span>
              <span>{usageNote}</span>
            </p>
          ) : null}
          {providers.map((provider) => (
            <div key={provider.id} className={styles.usageRow}>
              {provider.id in PROVIDER_ICON ? <Icon name={PROVIDER_ICON[provider.id]!} size="sm" className={styles.usageIcon} /> : null}
              {provider.connected && provider.usedPercent != null ? (
                <Meter
                  size="sm"
                  label={provider.windowMinutes != null ? `${provider.label} · ${windowLabel(provider.windowMinutes)}` : provider.label}
                  value={provider.usedPercent}
                />
              ) : (
                <p className={styles.offline}>
                  <span>{provider.label}</span>
                  <span>{provider.connected ? (activeNotice(provider) ?? 'Conectado') : 'Sin conectar'}</span>
                </p>
              )}
            </div>
          ))}
        </section>
      ) : null}

      {host ? (
        <p className={styles.host} role="status" data-state={host.state}>
          <Status status={HOST[host.state].status} live={HOST[host.state].live}>
            {hostWord(host)}
          </Status>
        </p>
      ) : null}

      <HoverCard
        target={previewSession || previewMap ? preview.target : null}
        swapped={preview.swapped}
        onClose={hide}
        edge={`.${styles.root}`}
      >
        {previewSession ? <SessionDetail session={previewSession} project={projectOf.get(previewSession.projectId)} /> : null}
        {previewMap ? <MapDetail item={previewMap} project={projectOf.get(previewMap.projectId)} /> : null}
      </HoverCard>
    </nav>
  );
}
