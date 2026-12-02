import { useMemo, useState, type HTMLAttributes, type Ref } from 'react';
import { IconButton } from '../../components/IconButton/IconButton';
import { RowItem, RowList, RowSection } from '../../components/Row/Row';
import { Tooltip } from '../../components/Tooltip/Tooltip';
import { cx } from '../../components/cx';
import { groupByProject, needsYou, sessionWord, stateGroupOf, type SidebarProject, type SidebarSession } from '../sidebar/model';
import instrument from './Instrument.module.css';
import styles from './SessionRail.module.css';

export interface SessionRailProps extends Omit<HTMLAttributes<HTMLElement>, 'onSelect'> {
  projects: SidebarProject[];
  sessions: SidebarSession[];
  activeProjectId: string;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onNewSession?: () => void;
  /** Filas de sesión que caben sin scroll; lo que sobra se resume en «N más». */
  maxRows?: number;
  /** Abre la búsqueda con todas las sesiones. */
  onShowAll?: () => void;
  ref?: Ref<HTMLElement>;
}

type Line =
  | { kind: 'session'; session: SidebarSession }
  | { kind: 'rest'; projectId: string; count: number; open: boolean };

const REST_SUFFIX = ':reposo';
const MORE_KEY = 'mas';

/**
 * Barra de sesiones de la mesa: responde «¿quién trabaja y quién me necesita?». Una línea por sesión
 * (punto, título y, solo si te necesita, su palabra), agrupada por proyecto; lo que reposa se resume.
 * Sin scroll: lo que no cabe se cuenta y se abre en la búsqueda.
 *
 * @status alpha
 */
export function SessionRail({
  projects,
  sessions,
  activeProjectId,
  selectedId,
  onSelect,
  onNewSession,
  maxRows = 14,
  onShowAll,
  className,
  ref,
  ...rest
}: SessionRailProps) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const groups = useMemo(() => groupByProject(sessions, projects, activeProjectId), [sessions, projects, activeProjectId]);

  let budget = maxRows;
  let hidden = 0;
  const sections = groups
    .map((group) => {
      const resting = group.sessions.filter((session) => stateGroupOf(session.status) === 'rest');
      const lines: Line[] = group.sessions
        .filter((session) => stateGroupOf(session.status) !== 'rest')
        .map((session) => ({ kind: 'session', session }));
      if (resting.length) {
        const isOpen = open.has(group.id);
        lines.push({ kind: 'rest', projectId: group.id, count: resting.length, open: isOpen });
        if (isOpen) lines.push(...resting.map((session): Line => ({ kind: 'session', session })));
      }
      const shown = lines.slice(0, Math.max(budget, 0));
      budget -= shown.length;
      const cut = lines.slice(shown.length);
      hidden += cut.reduce((sum, line) => sum + (line.kind === 'session' ? 1 : line.open ? 0 : line.count), 0);
      return { group, lines: shown };
    })
    .filter((section) => section.lines.length > 0);

  const toggle = (projectId: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      return next;
    });

  return (
    <nav {...rest} ref={ref} className={cx(instrument.instrument, styles.root, className)} aria-label="Sesiones">
      <div className={styles.head}>
        <span className={styles.label}>Sesiones</span>
        <Tooltip content="Nueva sesión">
          <IconButton icon="plus" size="sm" aria-label="Nueva sesión" onPress={onNewSession} />
        </Tooltip>
      </div>
      {sessions.length === 0 ? (
        <p className={styles.empty}>Todavía no hay sesiones.</p>
      ) : (
        <RowList
          aria-label="Sesiones por proyecto"
          selectionMode="single"
          selectedKeys={selectedId ? [selectedId] : []}
          onSelectionChange={(keys) => {
            const [key] = keys === 'all' ? [] : [...keys];
            if (key == null) return;
            const id = String(key);
            if (id === MORE_KEY) onShowAll?.();
            else if (id.endsWith(REST_SUFFIX)) toggle(id.slice(0, -REST_SUFFIX.length));
            else onSelect?.(id);
          }}
          className={styles.list}
        >
          {sections.map(({ group, lines }) => (
            <RowSection key={group.id} id={group.id} aria-label={group.label} title={group.label}>
              {lines.map((line) =>
                line.kind === 'rest' ? (
                  <RowItem
                    key={`${line.projectId}${REST_SUFFIX}`}
                    id={`${line.projectId}${REST_SUFFIX}`}
                    icon={line.open ? 'chevron-down' : 'chevron-right'}
                    textValue={`${line.count} en reposo`}
                    className={styles.rest}
                  >
                    {line.count} en reposo
                  </RowItem>
                ) : (
                  <RowItem
                    key={line.session.id}
                    id={line.session.id}
                    status={line.session.status}
                    live={line.session.status === 'working'}
                    textValue={`${line.session.title}, ${sessionWord(line.session)}`}
                    meta={needsYou(line.session) ? <span className={styles.need}>{sessionWord(line.session)}</span> : undefined}
                  >
                    {line.session.title}
                  </RowItem>
                ),
              )}
            </RowSection>
          ))}
          {hidden > 0 ? (
            <RowSection id="desborde" aria-label="Más sesiones">
              <RowItem id={MORE_KEY} icon="search" textValue={`${hidden} más`} className={styles.rest}>
                {hidden} más
              </RowItem>
            </RowSection>
          ) : null}
        </RowList>
      )}
    </nav>
  );
}
