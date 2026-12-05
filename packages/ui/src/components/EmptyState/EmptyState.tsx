import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import * as styles from './EmptyState.css';

export type EmptyStateSize = NonNullable<styles.EmptyStateVariants['size']>;

export interface EmptyStateProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  /** `md`: llena un panel o una vista, con el icono en una ficha. `sm`: dentro de una lista o barra lateral. */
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
export function EmptyState({ size = 'md', icon, title, children, actions, headingLevel = 3, className, ...rest }: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div {...rest} className={cx(styles.root({ size }), className)} data-size={size}>
      {icon && (
        <span className={styles.mark({ size })}>
          <Icon name={icon} size={size === 'md' ? 'lg' : 'md'} />
        </span>
      )}
      <div className={styles.copy({ size })}>
        <Heading className={styles.title({ size })}>{title}</Heading>
        {children != null && <p className={styles.text({ size })}>{children}</p>}
      </div>
      {actions != null && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}
