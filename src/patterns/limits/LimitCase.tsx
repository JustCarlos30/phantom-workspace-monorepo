import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '../../components/cx';
import { Status, type StatusKey } from '../../components/Status/Status';
import styles from './LimitCase.module.css';

/** Gravedad de lo que se rompe: `blocks` impide usar la mesa, `misleads` dice algo falso, `noise` molesta. */
export type Severity = 'blocks' | 'misleads' | 'noise';

export const SEVERITY_WORD: Record<Severity, string> = { blocks: 'Bloquea', misleads: 'Engaña', noise: 'Ruido' };
const SEVERITY_TONE: Record<Severity, StatusKey> = { blocks: 'error', misleads: 'attention', noise: 'paused' };

export interface Finding {
  /** Qué se rompe. */
  what: string;
  /** En qué pieza. */
  where: string;
  severity: Severity;
  /** Qué pieza lo arreglaría. */
  fix: string;
}

export interface LimitCaseProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** Número del caso (1–9); 0 es el resumen. */
  index: number;
  title: string;
  /** El dato real que lo provoca, en una frase con su número. */
  datum: ReactNode;
  /** De dónde sale el dato. */
  source: string;
  /** Lo que pinta la pieza de hoy con ese dato. */
  today: ReactNode;
  /** Lo mismo con la regla aplicada por el modelo. Sin ella, el caso no tiene arreglo en este repo. */
  rule?: ReactNode;
  /** Nombre de la regla. */
  ruleName?: string;
  findings: readonly Finding[];
}

/**
 * Un límite de la mesa: el dato real, lo que hoy se pinta con él, lo que pintaría la regla y lo que se rompe.
 *
 * @status alpha
 */
export function LimitCase({ index, title, datum, source, today, rule, ruleName, findings, className, ...rest }: LimitCaseProps) {
  const headingId = `limite-${index}`;
  return (
    <article {...rest} className={cx(styles.root, className)} aria-labelledby={headingId}>
      <header className={styles.head}>
        <p className={styles.index}>{index ? `Límite ${index}` : 'Resumen'}</p>
        <h2 id={headingId} className={styles.title}>
          {title}
        </h2>
        <p className={styles.datum}>{datum}</p>
        <p className={styles.source}>Dato: {source}</p>
      </header>
      <div className={styles.panes} data-split={rule ? '' : undefined}>
        <section className={styles.pane} aria-label="Hoy">
          <h3 className={styles['pane-title']}>Hoy</h3>
          {today}
        </section>
        {rule && (
          <section className={styles.pane} aria-label={ruleName ?? 'Con la regla'}>
            <h3 className={styles['pane-title']}>{ruleName ?? 'Con la regla'}</h3>
            {rule}
          </section>
        )}
      </div>
      {findings.length > 0 && (
        <section className={styles.findings} aria-label="Qué se rompe">
          <h3 className={styles['pane-title']}>Qué se rompe</h3>
          <ul className={styles.list}>
            {findings.map((finding) => (
              <li key={finding.what} className={styles.finding}>
                <Status status={SEVERITY_TONE[finding.severity]}>{SEVERITY_WORD[finding.severity]}</Status>
                <span className={styles.what}>{finding.what}</span>
                <span className={styles.meta}>
                  <code>{finding.where}</code> · lo arregla {finding.fix}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

/** Una tabla corta de números, para lo que no tiene pieza propia todavía. */
export function Figures({ rows, label }: { rows: readonly (readonly [ReactNode, ReactNode])[]; label: string }) {
  return (
    <dl className={styles.figures} aria-label={label}>
      {rows.map(([term, value], i) => (
        <div key={i} className={styles.figure} data-text={typeof value === 'number' || (typeof value === 'string' && value.length <= 16) ? undefined : ''}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Una línea de tiempo de estados: cada evento con su hora y su palabra. */
export function Timeline({ items, label }: { items: readonly { at: string; word: string; status?: StatusKey; muted?: boolean }[]; label: string }) {
  return (
    <ol className={styles.timeline} aria-label={label}>
      {items.map((item, i) => (
        <li key={i} className={styles.tick} data-muted={item.muted ? '' : undefined}>
          <time className={styles.time}>{item.at}</time>
          {item.status ? <Status status={item.status}>{item.word}</Status> : <span>{item.word}</span>}
        </li>
      ))}
    </ol>
  );
}
