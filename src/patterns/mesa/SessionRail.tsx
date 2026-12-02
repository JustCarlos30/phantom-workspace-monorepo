import { useMemo, useState, type HTMLAttributes, type Ref } from 'react';
import { RowItem, RowList, RowSection } from '../../components/Row/Row';
import { cx } from '../../components/cx';
import { groupByState, needsYou, sessionWord, type SidebarProject, type SidebarSession } from '../sidebar/model';
import instrument from './Instrument.module.css';
import styles from './SessionRail.module.css';

export interface SessionRailProps extends Omit<HTMLAttributes<HTMLElement>, 'onSelect'> {
  projects: SidebarProject[];
  sessions: SidebarSession[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Filas que caben sin scroll; lo que sobra se resume en «N más». */
  maxRows?: number;
  /** Abre la búsqueda con todas las sesiones. */
  onShowAll?: () => void;
  ref?: Ref<HTMLElement>;
}

const REST_KEY = 'reposo';
const MORE_KEY = 'mas';

/**
 * Barra de sesiones de la mesa: responde «¿quién me necesita y quién trabaja?». Agrupa por estado, no por
 * proyecto: las sesiones de varios repositorios conviven y el repositorio es un dato de la fila. Una línea
 * por sesión: punto, título y, a la derecha, la palabra si te necesita o el repositorio si no. Lo que reposa
 * se resume en una fila. Sin scroll ni pulso: la actividad la cuenta la voz del dock.
 *
 * @status alpha
 */
export function SessionRail({ projects, sessions, selectedId, onSelect, maxRows = 14, onShowAll, className, ref, ...rest }: SessionRailProps) {
  const [restOpen, setRestOpen] = useState(false);
  const repoOf = useMemo(() => new Map(projects.map((project) => [project.id, project.name])), [projects]);
  const groups = groupByState(sessions);

  let budget = maxRows;
  let hidden = 0;
  const sections = groups.map((group) => {
    const isRest = group.id === 'rest';
    const open = !isRest || restOpen;
    const rows = open ? group.sessions : [];
    const shown = rows.slice(0, Math.max(budget, 0));
    budget -= shown.length + (isRest ? 1 : 0);
    hidden += rows.length - shown.length;
    return { group, isRest, open, shown };
  });

  return (
    <nav {...rest} ref={ref} className={cx(instrument.instrument, styles.root, className)} aria-label="Sesiones">
      {sessions.length === 0 ? (
        <p className={styles.empty}>Sin sesiones. Empieza una desde el dock.</p>
      ) : (
        <RowList
          aria-label="Sesiones por estado"
          selectionMode="single"
          selectedKeys={selectedId ? [selectedId] : []}
          onSelectionChange={(keys) => {
            const [key] = keys === 'all' ? [] : [...keys];
            if (key == null) return;
            const id = String(key);
            if (id === MORE_KEY) onShowAll?.();
            else if (id === REST_KEY) setRestOpen((open) => !open);
            else onSelect?.(id);
          }}
          className={styles.list}
        >
          {sections.map(({ group, isRest, open, shown }) => (
            <RowSection
              key={group.id}
              id={group.id}
              aria-label={group.label}
              title={
                isRest ? undefined : (
                  <span className={styles.heading}>
                    {group.label}
                    <span className={styles.count}>{group.sessions.length}</span>
                  </span>
                )
              }
            >
              {isRest ? (
                <RowItem
                  key={REST_KEY}
                  id={REST_KEY}
                  icon={open ? 'chevron-down' : 'chevron-right'}
                  textValue={`${group.sessions.length} en reposo`}
                  className={styles.quiet}
                >
                  {group.sessions.length} en reposo
                </RowItem>
              ) : null}
              {shown.map((session: SidebarSession) => {
                const need = needsYou(session);
                return (
                  <RowItem
                    key={session.id}
                    id={session.id}
                    status={session.status}
                    textValue={`${session.title}, ${sessionWord(session)}, ${repoOf.get(session.projectId) ?? ''}`}
                    meta={
                      need ? (
                        <span className={styles.need}>{sessionWord(session)}</span>
                      ) : (
                        <span className={styles.repo}>{repoOf.get(session.projectId)}</span>
                      )
                    }
                  >
                    {session.title}
                  </RowItem>
                );
              })}
            </RowSection>
          ))}
          {hidden > 0 ? (
            <RowSection id="desborde" aria-label="Más sesiones">
              <RowItem id={MORE_KEY} icon="search" textValue={`${hidden} más`} className={styles.quiet}>
                {hidden} más
              </RowItem>
            </RowSection>
          ) : null}
        </RowList>
      )}
    </nav>
  );
}
