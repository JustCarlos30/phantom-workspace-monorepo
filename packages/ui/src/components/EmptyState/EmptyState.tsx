import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import styles from './EmptyState.module.css';

export type EmptyStateSize = 'compact' | 'panel';

export interface EmptyStateProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  /** `panel`: llena un panel o una vista, con el icono en una ficha. `compact`: dentro de una lista o barra lateral. */
  size?: EmptyStateSize;
  /** Icono neutro que nombra lo que falta. */
  icon?: IconName;
  /** Qué falta, en pocas palabras. */
  title: ReactNode;
  /** Una línea de contexto: por qué está vacío o qué hacer ahora. */
  children?: ReactNode;
  /** Acciones (`Button`): como mucho una principal y una secundaria. */
  actions?: ReactNode;
  /** Nivel del encabezado del título. */
  headingLevel?: 2 | 3 | 4;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Hueco vacío: dice qué falta y qué hacer ahora. Neutro, sin color de estado.
 *
 * @status alpha
 */
export function EmptyState({ size = 'panel', icon, title, children, actions, headingLevel = 3, className, ...rest }: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div {...rest} className={cx(styles.root, className)} data-size={size}>
      {icon && (
        <span className={styles.mark}>
          <Icon name={icon} size={size === 'panel' ? 'lg' : 'md'} />
        </span>
      )}
      <div className={styles.copy}>
        <Heading className={styles.title}>{title}</Heading>
        {children != null && <p className={styles.text}>{children}</p>}
      </div>
      {actions != null && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}
