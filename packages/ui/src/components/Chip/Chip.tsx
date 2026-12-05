import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { StatusDot, type StatusKey } from '../Status/Status';
import styles from './Chip.module.css';

export type ChipVariant = 'fill' | 'outline' | 'tinted' | 'glass';

export interface ChipProps extends HTMLAttributes<HTMLSpanElement> {
  /** `fill`: por defecto. `outline`: dato secundario. `tinted`: filtro activo. `glass`: sobre lo que flota. */
  variant?: ChipVariant;
  /** Icono antes del texto. */
  icon?: IconName;
  /** Punto de estado antes del texto. El color va en el punto, nunca en el fondo. */
  status?: StatusKey;
  /** Si se pasa, el chip lleva un botón para quitarlo. */
  onRemove?: () => void;
  /** Nombre accesible del botón de quitar. */
  removeLabel?: string;
  children?: ReactNode;
  ref?: Ref<HTMLSpanElement>;
}

/**
 * Etiqueta compacta y neutra: rama, modelo, filtro, conteo. No es un botón.
 *
 * @status alpha
 */
export function Chip({ variant = 'fill', icon, status, onRemove, removeLabel = 'Quitar', className, children, ...rest }: ChipProps) {
  return (
    <span {...rest} className={cx(styles.root, className)} data-variant={variant} data-removable={onRemove ? '' : undefined}>
      {status && <StatusDot status={status} />}
      {icon && <Icon name={icon} size="sm" />}
      <span className={styles.label}>{children}</span>
      {onRemove && (
        <AriaButton className={styles.remove} aria-label={removeLabel} onPress={onRemove}>
          <Icon name="x" size="sm" />
        </AriaButton>
      )}
    </span>
  );
}
