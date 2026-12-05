import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { StatusDot } from '../Status/Status';
import type { StatusKey } from '../Status/status';
import * as styles from './Chip.css';

export type ChipVariant = NonNullable<styles.ChipVariants['variant']>;

export interface ChipProps extends HTMLAttributes<HTMLSpanElement> {
  /** `fill`: por defecto. `outline`: dato secundario. `tinted`: filtro activo. `glass`: sobre lo que flota. */
  variant?: ChipVariant;
  /** Icono antes del texto. */
  icon?: IconName;
  /** Punto de estado antes del texto. El color va en el punto, nunca en el fondo. */
  status?: StatusKey;
  /** Si se pasa, el chip lleva un botón para quitarlo. */
  onDismiss?: () => void;
  /** Nombre accesible del botón de quitar. */
  dismissLabel?: string;
  children?: ReactNode;
  ref?: Ref<HTMLSpanElement>;
}

/**
 * Etiqueta compacta y neutra: rama, modelo, filtro, conteo. No es un botón.
 *
 * @status alpha
 */
export function Chip({ variant = 'fill', icon, status, onDismiss, dismissLabel = 'Quitar', className, children, ...rest }: ChipProps) {
  const dismissible = onDismiss != null;
  return (
    <span
      {...rest}
      className={cx(styles.chip({ variant, dismissible }), className)}
      data-variant={variant}
      data-dismissible={dismissible ? '' : undefined}
    >
      {status && <StatusDot status={status} />}
      {icon && <Icon name={icon} size="sm" />}
      <span className={styles.label}>{children}</span>
      {onDismiss && (
        <AriaButton className={styles.dismiss} aria-label={dismissLabel} onPress={onDismiss}>
          <Icon name="x" size="sm" />
        </AriaButton>
      )}
    </span>
  );
}
