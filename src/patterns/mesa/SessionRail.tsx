import { useMemo, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { Badge } from '../../components/Badge/Badge';
import { Disclosure, DisclosureGroup } from '../../components/Disclosure/Disclosure';
import { Meter } from '../../components/ProgressBar/ProgressBar';
import { RowItem, RowList } from '../../components/Row/Row';
import { Status } from '../../components/Status/Status';
import { cx } from '../../components/cx';
import type { IconName } from '../../components/Icon/icons';
import { groupByState, needsYou, sessionWord, type SidebarProject, type SidebarSession } from '../sidebar/model';
import { MAP_KIND, type MapItem, type Provider } from './fixtures';
import instrument from './Instrument.module.css';
import styles from './SessionRail.module.css';

export type RailBlock = 'attention' | 'working' | 'rest' | 'map' | 'providers';

export interface SessionRailProps extends Omit<HTMLAttributes<HTMLElement>, 'onSelect'> {
  projects: SidebarProject[];
  sessions: SidebarSession[];
  /** Lo demás que hay en el lienzo: navegadores, notas, editores, terminales sueltas. */
  mapItems?: MapItem[];
  providers?: Provider[];
  selectedId?: string | null;
  /** Sesión o elemento del mapa elegido: el lienzo vuela hasta él. */
  onSelect?: (id: string) => void;
  /** Bloques abiertos al montar. */
  defaultExpanded?: RailBlock[];
  /** Filas por bloque antes de resumir el resto en «N más». */
  rowsPerBlock?: number;
  /** Abre la búsqueda con todo. */
  onShowAll?: () => void;
  ref?: Ref<HTMLElement>;
}

const MORE = ':mas';

const BLOCK: Record<'attention' | 'working' | 'rest', { label: string; icon: IconName }> = {
  attention: { label: 'Te necesitan', icon: 'bell' },
  working: { label: 'Trabajando', icon: 'activity' },
  rest: { label: 'En reposo', icon: 'pause' },
};

function List({ label, rowsPerBlock, selectedId, onSelect, onShowAll, items }: {
  label: string;
  rowsPerBlock: number;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onShowAll?: () => void;
  items: { id: string; text: string; node: ReactNode; meta?: ReactNode; status?: SidebarSession['status']; icon?: IconName }[];
}) {
  const shown = items.slice(0, rowsPerBlock);
  const extra = items.length - shown.length;
  return (
    <RowList
      aria-label={label}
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
        <RowItem key={item.id} id={item.id} status={item.status} icon={item.icon} textValue={item.text} meta={item.meta}>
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

/**
 * Barra de la mesa: el resumen de todo lo que pasa. Bloques que se abren y se cierran: lo que te
 * necesita, lo que trabaja, lo que reposa, lo que hay en el mapa y los proveedores con su uso. Agrupa
 * por estado: sesiones de varios repositorios conviven y el repositorio es un dato de la fila.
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
  defaultExpanded = ['attention', 'working'],
  rowsPerBlock = 6,
  onShowAll,
  className,
  ref,
  ...rest
}: SessionRailProps) {
  const repoOf = useMemo(() => new Map(projects.map((project) => [project.id, project.name])), [projects]);
  const groups = new Map(groupByState(sessions).map((group) => [group.id, group.sessions]));
  const connected = providers.filter((provider) => provider.connected);
  const worst = connected.reduce<Provider | undefined>((top, item) => ((item.percent ?? 0) > (top?.percent ?? -1) ? item : top), undefined);
  const repo = (id: string) => <span className={styles.repo}>{repoOf.get(id)}</span>;

  const sessionItems = (list: SidebarSession[]) =>
    list.map((session) => ({
      id: session.id,
      status: session.status,
      text: `${session.title}, ${sessionWord(session)}, ${repoOf.get(session.projectId) ?? ''}`,
      node: session.title,
      meta: needsYou(session) ? <span className={styles.need}>{sessionWord(session)}</span> : repo(session.projectId),
    }));

  return (
    <nav
      {...rest}
      ref={ref}
      className={cx(instrument.instrument, styles.root, className)}
      aria-label="Resumen del espacio"
      data-sheet=""
      data-dots="plain"
    >
      <DisclosureGroup variant="divided" allowsMultipleExpanded defaultExpandedKeys={defaultExpanded} className={styles.blocks}>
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
                <p className={styles.none}>{key === 'attention' ? 'Nada te espera.' : 'Ninguna.'}</p>
              ) : (
                <List label={BLOCK[key].label} rowsPerBlock={rowsPerBlock} selectedId={selectedId} onSelect={onSelect} onShowAll={onShowAll} items={sessionItems(list)} />
              )}
            </Disclosure>
          );
        })}

        <Disclosure
          id="map"
          icon="layers"
          title="En el mapa"
          headingLevel={2}
          inset={mapItems.length > 0 ? 'none' : 'title'}
          meta={<span className={styles.count}>{mapItems.length}</span>}>
          {mapItems.length === 0 ? (
            <p className={styles.none}>Solo sesiones por ahora.</p>
          ) : (
            <List
              label="En el mapa"
              rowsPerBlock={rowsPerBlock}
              selectedId={selectedId}
              onSelect={onSelect}
              onShowAll={onShowAll}
              items={mapItems.map((item) => ({
                id: item.id,
                icon: MAP_KIND[item.kind].icon,
                text: `${MAP_KIND[item.kind].label}: ${item.title}`,
                node: item.title,
                meta: repo(item.projectId),
              }))}
            />
          )}
        </Disclosure>

        <Disclosure
          id="providers"
          icon="gauge"
          title="Proveedores"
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
