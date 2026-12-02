import { useMemo, useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { Badge } from '../../components/Badge/Badge';
import { Disclosure, DisclosureGroup } from '../../components/Disclosure/Disclosure';
import { IconButton } from '../../components/IconButton/IconButton';
import { Menu, type MenuItemData } from '../../components/Menu/Menu';
import { Meter } from '../../components/ProgressBar/ProgressBar';
import { RowItem, RowList } from '../../components/Row/Row';
import { SearchField } from '../../components/SearchField/SearchField';
import { Status } from '../../components/Status/Status';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import { cx } from '../../components/cx';
import type { IconName } from '../../components/Icon/icons';
import {
  groupByState,
  needsYou,
  sessionWord,
  SIDEBAR_AGENT_LABEL,
  type SidebarProject,
  type SidebarSession,
} from '../sidebar/model';
import { MAP_KIND, type MapItem, type Provider } from './fixtures';
import instrument from './Instrument.module.css';
import styles from './SessionRail.module.css';

export type RailBlock = 'attention' | 'working' | 'rest' | 'map' | 'providers';

/** Lo que se puede hacer con una sesión desde su fila. */
export type SessionAction = 'open' | 'stop' | 'resume' | 'rename' | 'archive';

export interface SessionRailProps extends Omit<HTMLAttributes<HTMLElement>, 'onSelect'> {
  projects: SidebarProject[];
  sessions: SidebarSession[];
  /** Lo demás que hay en el lienzo: navegadores, notas, editores, terminales sueltas. */
  mapItems?: MapItem[];
  providers?: Provider[];
  selectedId?: string | null;
  /** Sesión o elemento del mapa elegido: el lienzo vuela hasta él. */
  onSelect?: (id: string) => void;
  /** Acción de la fila (menú «Más»). Sin ella, las filas no llevan acciones. */
  onSessionAction?: (id: string, action: SessionAction) => void;
  /** Bloques abiertos al montar. */
  defaultExpanded?: RailBlock[];
  /** Filas por bloque antes de resumir el resto en «N más». */
  rowsPerBlock?: number;
  /** Abre la búsqueda con todo. */
  onShowAll?: () => void;
  /** Contraída a riel: solo los bloques con su cuenta. Controlada si se pasa. */
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Texto inicial del filtro. */
  defaultFilter?: string;
  ref?: Ref<HTMLElement>;
}

const MORE = ':mas';

const BLOCK: Record<'attention' | 'working' | 'rest', { label: string; icon: IconName; empty: string }> = {
  attention: { label: 'Te necesitan', icon: 'bell', empty: 'Nada te espera.' },
  working: { label: 'Trabajando', icon: 'activity', empty: 'Ninguna.' },
  rest: { label: 'En reposo', icon: 'pause', empty: 'Ninguna.' },
};

const MAP_BLOCK = { label: 'En el mapa', icon: 'layers' as IconName };
const PROVIDERS_BLOCK = { label: 'Proveedores', icon: 'gauge' as IconName };

interface ListEntry {
  id: string;
  text: string;
  node: ReactNode;
  meta?: ReactNode;
  status?: SidebarSession['status'];
  live?: boolean;
  icon?: IconName;
  actions?: ReactNode;
}

function List({ label, rowsPerBlock, selectedId, onSelect, onShowAll, items, size }: {
  label: string;
  rowsPerBlock: number;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onShowAll?: () => void;
  items: ListEntry[];
  size?: 'default' | 'comfortable';
}) {
  const shown = items.slice(0, rowsPerBlock);
  const extra = items.length - shown.length;
  return (
    <RowList
      aria-label={label}
      size={size}
      selectionMode="single"
      selectedKeys={selectedId ? [selectedId] : []}
      onSelectionChange={(keys) => {
        const [key] = keys === 'all' ? [] : [...keys];
        if (key == null) return;
        const id = String(key);
        if (id.endsWith(MORE)) onShowAll?.();
        else onSelect?.(id);
      }}
    >
      {shown.map((item) => (
        <RowItem
          key={item.id}
          id={item.id}
          status={item.status}
          live={item.live}
          icon={item.icon}
          textValue={item.text}
          meta={item.meta}
          actions={item.actions}
        >
          {item.node}
        </RowItem>
      ))}
      {extra > 0 ? (
        <RowItem key={`${label}${MORE}`} id={`${label}${MORE}`} icon="search" textValue={`${extra} más`} className={styles.quiet}>
          {extra} más
        </RowItem>
      ) : null}
    </RowList>
  );
}

function actionsFor(session: SidebarSession): MenuItemData[] {
  const running = session.status === 'working' || session.status === 'attention';
  return [
    { id: 'open', label: 'Abrir', icon: 'external' },
    running ? { id: 'stop', label: 'Detener', icon: 'stop' } : { id: 'resume', label: 'Reanudar', icon: 'play' },
    { id: 'rename', label: 'Renombrar' },
    { id: 'archive', label: 'Archivar', icon: 'trash', tone: 'danger' },
  ];
}

/** Lo que se lee a la derecha: la palabra si te necesita, el plan si trabaja con uno, si no el tiempo. */
function sessionMeta(session: SidebarSession) {
  if (needsYou(session)) return <span className={styles.need}>{sessionWord(session)}</span>;
  if (session.status === 'working' && session.plan) {
    return (
      <span className={styles.plan} aria-hidden="true">
        {session.plan.done}/{session.plan.total}
      </span>
    );
  }
  return session.updated;
}

const matches = (query: string, ...fields: (string | undefined)[]) =>
  fields.some((field) => field?.toLocaleLowerCase().includes(query));

/**
 * Barra de la mesa: el resumen de todo lo que pasa. Un filtro arriba y bloques que se abren y se
 * cierran: lo que te necesita, lo que trabaja, lo que reposa, lo que hay en el mapa y los proveedores
 * con su uso. Agrupa por estado: sesiones de varios repositorios conviven y el repositorio, el agente y
 * el tiempo son datos de la fila. Se contrae a un riel con la cuenta de cada bloque.
 *
 * @status alpha
 */
export function SessionRail({
  projects,
  sessions,
  mapItems = [],
  providers = [],
  selectedId,
  onSelect,
  onSessionAction,
  defaultExpanded = ['attention', 'working'],
  rowsPerBlock = 6,
  onShowAll,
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
  const setCollapsed = (next: boolean) => {
    if (collapsedProp === undefined) setCollapsedState(next);
    onCollapsedChange?.(next);
  };
  const [expanded, setExpanded] = useState<Set<RailBlock>>(() => new Set(defaultExpanded));
  const [filter, setFilter] = useState(defaultFilter);
  const query = filter.trim().toLocaleLowerCase();

  const repoOf = useMemo(() => new Map(projects.map((project) => [project.id, project.name])), [projects]);
  const shownSessions = query
    ? sessions.filter((s) => matches(query, s.title, repoOf.get(s.projectId), SIDEBAR_AGENT_LABEL[s.agent], sessionWord(s)))
    : sessions;
  const shownMap = query
    ? mapItems.filter((item) => matches(query, item.title, repoOf.get(item.projectId), MAP_KIND[item.kind].label))
    : mapItems;
  const groups = new Map(groupByState(shownSessions).map((group) => [group.id, group.sessions]));
  const connected = providers.filter((provider) => provider.connected);
  const worst = connected.reduce<Provider | undefined>((top, item) => ((item.percent ?? 0) > (top?.percent ?? -1) ? item : top), undefined);
  const attentionCount = groups.get('attention')?.length ?? 0;

  const sessionItems = (list: SidebarSession[]): ListEntry[] =>
    list.map((session) => {
      const repo = repoOf.get(session.projectId) ?? '';
      const agent = SIDEBAR_AGENT_LABEL[session.agent];
      const plan = session.plan ? `, plan ${session.plan.done} de ${session.plan.total}` : '';
      return {
        id: session.id,
        status: session.status,
        live: session.status === 'working',
        text: `${session.title}, ${sessionWord(session)}, ${repo}, ${agent}${plan}${session.updated ? `, hace ${session.updated}` : ''}`,
        node: (
          <span className={styles.lines}>
            <span className={styles.title}>{session.title}</span>
            <span className={styles.detail}>
              <span className={styles.repo}>{repo}</span>
              <span aria-hidden="true">·</span>
              <span className={styles.agent}>{agent}</span>
            </span>
          </span>
        ),
        meta: sessionMeta(session),
        actions: onSessionAction ? (
          <Menu
            aria-label={`Acciones de ${session.title}`}
            placement="bottom end"
            onAction={(key) => onSessionAction(session.id, String(key) as SessionAction)}
            trigger={<IconButton icon="more" size="sm" aria-label={`Más acciones de ${session.title}`} />}
            items={actionsFor(session)}
          />
        ) : undefined,
      };
    });

  /* Riel: un botón por bloque con su cuenta; al pulsarlo se abre la barra con ese bloque abierto. */
  if (collapsed) {
    const openOn = (key: RailBlock) => {
      setExpanded((prev) => new Set(prev).add(key));
      setCollapsed(false);
    };
    const railButton = (key: RailBlock, label: string, icon: IconName, count: number, badge?: ReactNode) => (
      <span key={key} className={styles['rail-item']}>
        <Tooltip content={`${label} · ${count}`} placement="right">
          <IconButton icon={icon} aria-label={`${label}: ${count}. Abrir barra`} onPress={() => openOn(key)} />
        </Tooltip>
        {badge}
      </span>
    );
    return (
      <nav
        {...rest}
        ref={ref}
        className={cx(instrument.instrument, styles.root, styles.collapsed, className)}
        aria-label="Resumen del espacio"
        data-sheet=""
        data-dots="plain"
      >
        <Tooltip content="Expandir barra" placement="right">
          <IconButton icon="sidebar" aria-label="Expandir barra" aria-expanded={false} onPress={() => setCollapsed(false)} />
        </Tooltip>
        <span className={styles['rail-blocks']}>
          {(['attention', 'working', 'rest'] as const).map((key) =>
            railButton(
              key,
              BLOCK[key].label,
              BLOCK[key].icon,
              groups.get(key)?.length ?? 0,
              key === 'attention' && attentionCount > 0 ? (
                <Badge tone="attention" count={attentionCount} className={styles['rail-badge']} aria-hidden="true" />
              ) : undefined,
            ),
          )}
          {railButton('map', MAP_BLOCK.label, MAP_BLOCK.icon, shownMap.length)}
        </span>
        <span className={styles['rail-foot']}>
          {railButton('providers', PROVIDERS_BLOCK.label, PROVIDERS_BLOCK.icon, connected.length)}
        </span>
      </nav>
    );
  }

  return (
    <nav
      {...rest}
      ref={ref}
      className={cx(instrument.instrument, styles.root, className)}
      aria-label="Resumen del espacio"
      data-sheet=""
      data-dots="plain"
    >
      <div className={styles.head}>
        <SearchField
          aria-label="Filtrar sesiones y mapa"
          placeholder="Filtrar"
          size="sm"
          value={filter}
          onChange={setFilter}
          className={styles.filter}
        />
        <Tooltip content="Contraer barra">
          <IconButton icon="sidebar" size="sm" aria-label="Contraer barra" aria-expanded onPress={() => setCollapsed(true)} />
        </Tooltip>
      </div>

      <DisclosureGroup
        variant="divided"
        allowsMultipleExpanded
        expandedKeys={expanded}
        onExpandedChange={(keys) => setExpanded(new Set([...keys].map(String) as RailBlock[]))}
        className={styles.blocks}
      >
        {(['attention', 'working', 'rest'] as const).map((key) => {
          const list = groups.get(key) ?? [];
          return (
            <Disclosure
              key={key}
              id={key}
              icon={BLOCK[key].icon}
              title={BLOCK[key].label}
              headingLevel={2}
              inset={list.length > 0 ? 'none' : 'title'}
              meta={
                key === 'attention' && list.length > 0 ? (
                  <Badge tone="attention" count={list.length} label={`${list.length} te necesitan`} />
                ) : (
                  <span className={styles.count}>{list.length}</span>
                )
              }
            >
              {list.length === 0 ? (
                <p className={styles.none}>{query ? 'Nada coincide.' : BLOCK[key].empty}</p>
              ) : (
                <List
                  label={BLOCK[key].label}
                  size="comfortable"
                  rowsPerBlock={rowsPerBlock}
                  selectedId={selectedId}
                  onSelect={onSelect}
                  onShowAll={onShowAll}
                  items={sessionItems(list)}
                />
              )}
            </Disclosure>
          );
        })}

        <Disclosure
          id="map"
          icon={MAP_BLOCK.icon}
          title={MAP_BLOCK.label}
          headingLevel={2}
          inset={shownMap.length > 0 ? 'none' : 'title'}
          meta={<span className={styles.count}>{shownMap.length}</span>}
        >
          {shownMap.length === 0 ? (
            <p className={styles.none}>{query ? 'Nada coincide.' : 'Solo sesiones por ahora.'}</p>
          ) : (
            <List
              label={MAP_BLOCK.label}
              rowsPerBlock={rowsPerBlock}
              selectedId={selectedId}
              onSelect={onSelect}
              onShowAll={onShowAll}
              items={shownMap.map((item) => ({
                id: item.id,
                icon: MAP_KIND[item.kind].icon,
                text: `${MAP_KIND[item.kind].label}: ${item.title}`,
                node: item.title,
                meta: <span className={styles.repo}>{repoOf.get(item.projectId)}</span>,
              }))}
            />
          )}
        </Disclosure>

        <Disclosure
          id="providers"
          icon={PROVIDERS_BLOCK.icon}
          title={PROVIDERS_BLOCK.label}
          headingLevel={2}
          className={styles.providers}
          meta={worst?.percent != null ? <span className={styles.count}>{worst.percent} %</span> : <span className={styles.count}>{connected.length}</span>}
        >
          <ul className={styles['provider-list']}>
            {providers.map((provider) => (
              <li key={provider.id} className={styles.provider}>
                <span className={styles['provider-head']}>
                  <span className={styles['provider-name']}>{provider.label}</span>
                  <Status status={provider.connected ? 'done' : 'paused'}>{provider.connected ? 'Conectado' : 'Sin conectar'}</Status>
                </span>
                {provider.connected && provider.percent != null ? (
                  <Meter size="sm" label={`Uso · ${provider.window}`} value={provider.percent} showValue />
                ) : null}
              </li>
            ))}
          </ul>
        </Disclosure>
      </DisclosureGroup>
    </nav>
  );
}
