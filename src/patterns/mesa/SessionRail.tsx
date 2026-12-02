import { useMemo, useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { Badge } from '../../components/Badge/Badge';
import { Disclosure, DisclosureGroup } from '../../components/Disclosure/Disclosure';
import { IconButton } from '../../components/IconButton/IconButton';
import { Menu, type MenuItemData } from '../../components/Menu/Menu';
import { Meter } from '../../components/ProgressBar/ProgressBar';
import { RowItem, RowList } from '../../components/Row/Row';
import { SearchField } from '../../components/SearchField/SearchField';
import { STATUS_LABEL } from '../../components/Status/Status';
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

/** Secciones plegables de la barra. */
export type RailBlock = 'attention' | 'working' | 'rest' | 'map';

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

const SESSION_BLOCKS = ['attention', 'working', 'rest'] as const;

const BLOCK: Record<RailBlock, { label: string; icon: IconName }> = {
  attention: { label: 'Te necesitan', icon: 'bell' },
  working: { label: 'Trabajando', icon: 'activity' },
  rest: { label: 'En reposo', icon: 'pause' },
  map: { label: 'En el mapa', icon: 'layers' },
};

/** Una palabra de estado más larga que esto cede su sitio a la del estado («Error»): el título manda. */
const SHORT_WORD = 12;

const MORE = ':mas';

interface ListEntry {
  id: string;
  /** Nombre completo para lectores de pantalla: lo que la fila calla a la vista. */
  label: string;
  text: string;
  node: ReactNode;
  meta?: ReactNode;
  status?: SidebarSession['status'];
  icon?: IconName;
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
          status={item.status}
          icon={item.icon}
          textValue={item.text}
          meta={item.meta}
          actions={item.actions}
        >
          {item.node}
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

function actionsFor(session: SidebarSession): MenuItemData[] {
  const running = session.status === 'working' || session.status === 'attention';
  return [
    { id: 'open', label: 'Abrir', icon: 'external' },
    running ? { id: 'stop', label: 'Detener', icon: 'stop' } : { id: 'resume', label: 'Reanudar', icon: 'play' },
    { id: 'rename', label: 'Renombrar' },
    { id: 'archive', label: 'Archivar', icon: 'trash', tone: 'danger' },
  ];
}

const since = (updated?: string) => (updated ? (updated === 'ahora' ? 'ahora' : `hace ${updated}`) : '');

/** El dato de la derecha, uno solo: el motivo si te necesita, el plan si trabaja con uno, si no el tiempo. */
function sessionMeta(session: SidebarSession): ReactNode {
  if (needsYou(session)) {
    const word = sessionWord(session);
    return <span className={styles.reason}>{word.length <= SHORT_WORD ? word : STATUS_LABEL[session.status]}</span>;
  }
  if (session.status === 'working' && session.plan) return `${session.plan.done}/${session.plan.total}`;
  return session.updated;
}

const matches = (query: string, ...fields: (string | undefined)[]) =>
  fields.some((field) => field?.toLocaleLowerCase().includes(query));

/**
 * Barra de la mesa, con la forma de la barra lateral de Finder: secciones con título pequeño en gris
 * (Te necesitan, Trabajando, En reposo, En el mapa), filas de una línea con un solo dato a la derecha,
 * un filtro arriba y el uso de los proveedores al pie. Agrupa por estado: sesiones de varios
 * repositorios conviven; el repositorio y el agente van en el nombre accesible y en el menú de la fila.
 * Se contrae a un riel con un botón por sección.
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
  const [showAll, setShowAll] = useState<Set<RailBlock>>(() => new Set());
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
  const count = (key: RailBlock) => (key === 'map' ? shownMap.length : (groups.get(key)?.length ?? 0));
  const attentionCount = count('attention');
  const toggleAll = (key: RailBlock) =>
    setShowAll((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const sessionItems = (list: SidebarSession[]): ListEntry[] =>
    list.map((session) => {
      const repo = repoOf.get(session.projectId) ?? '';
      const agent = SIDEBAR_AGENT_LABEL[session.agent];
      const plan = session.plan ? `, plan ${session.plan.done} de ${session.plan.total}` : '';
      const when = since(session.updated);
      return {
        id: session.id,
        status: session.status,
        label: `${session.title}, ${sessionWord(session)}, ${repo}, ${agent}${plan}${when ? `, ${when}` : ''}`,
        text: session.title,
        node: session.title,
        meta: sessionMeta(session),
        actions: onSessionAction ? (
          <Menu
            aria-label={`Acciones de ${session.title}`}
            placement="bottom end"
            onAction={(key) => onSessionAction(session.id, String(key) as SessionAction)}
            trigger={<IconButton icon="more" size="sm" aria-label={`Más acciones de ${session.title}`} />}
            items={[{ id: 'sesion', title: `${repo} · ${agent}`, items: actionsFor(session) }]}
          />
        ) : undefined,
      };
    });

  const mapEntries: ListEntry[] = shownMap.map((item) => ({
    id: item.id,
    icon: MAP_KIND[item.kind].icon,
    label: `${MAP_KIND[item.kind].label}: ${item.title}, ${repoOf.get(item.projectId) ?? ''}`,
    text: item.title,
    node: item.title,
  }));

  /* Riel: un botón por sección; al pulsarlo se abre la barra con esa sección abierta. */
  if (collapsed) {
    const openOn = (key?: RailBlock) => {
      if (key) setExpanded((prev) => new Set(prev).add(key));
      setCollapsed(false);
    };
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
          <IconButton icon="sidebar" size="sm" aria-label="Expandir barra" aria-expanded={false} onPress={() => openOn()} />
        </Tooltip>
        <span className={styles['rail-blocks']}>
          {(['attention', 'working', 'rest', 'map'] as const).map((key) => (
            <span key={key} className={styles['rail-item']}>
              <Tooltip content={`${BLOCK[key].label} · ${count(key)}`} placement="right">
                <IconButton icon={BLOCK[key].icon} size="sm" aria-label={`${BLOCK[key].label}: ${count(key)}. Abrir barra`} onPress={() => openOn(key)} />
              </Tooltip>
              {key === 'attention' && attentionCount > 0 ? (
                <Badge tone="attention" variant="dot" className={styles['rail-badge']} aria-hidden="true" />
              ) : null}
            </span>
          ))}
        </span>
        {providers.length > 0 ? (
          <span className={styles['rail-foot']}>
            <Tooltip content="Uso de proveedores" placement="right">
              <IconButton icon="gauge" size="sm" aria-label="Uso de proveedores. Abrir barra" onPress={() => openOn()} />
            </Tooltip>
          </span>
        ) : null}
      </nav>
    );
  }

  const visible = ([...SESSION_BLOCKS, 'map'] as const).filter((key) => count(key) > 0);
  /* Al filtrar se abren todas las secciones con resultados: lo que coincide no se queda escondido. */
  const expandedKeys = query ? new Set<RailBlock>([...expanded, ...visible]) : expanded;
  const nothing = visible.length === 0;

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
          variant="fill"
          value={filter}
          onChange={setFilter}
          className={styles.filter}
        />
        <Tooltip content="Contraer barra">
          <IconButton icon="sidebar" size="sm" aria-label="Contraer barra" aria-expanded onPress={() => setCollapsed(true)} />
        </Tooltip>
      </div>

      <div className={styles.body}>
        {nothing ? (
          <p className={styles.empty}>
            {query
              ? `Nada coincide con «${filter.trim()}».`
              : 'Aún no hay sesiones. Las que abras aparecen aquí, primero las que te necesitan.'}
          </p>
        ) : (
          <DisclosureGroup
            variant="sidebar"
            allowsMultipleExpanded
            expandedKeys={expandedKeys}
            onExpandedChange={(keys) => setExpanded(new Set([...keys].map(String) as RailBlock[]))}
          >
            {visible.map((key) => (
              <Disclosure key={key} id={key} title={BLOCK[key].label} headingLevel={2} inset="none">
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

      {providers.length > 0 ? (
        <section className={styles.usage} aria-label="Uso de proveedores">
          {providers.map((provider) =>
            provider.connected && provider.percent != null ? (
              <Meter key={provider.id} size="sm" label={`${provider.label} · ${provider.window}`} value={provider.percent} />
            ) : (
              <p key={provider.id} className={styles.offline}>
                <span>{provider.label}</span>
                <span>{provider.connected ? 'Conectado' : 'Sin conectar'}</span>
              </p>
            ),
          )}
        </section>
      ) : null}
    </nav>
  );
}
