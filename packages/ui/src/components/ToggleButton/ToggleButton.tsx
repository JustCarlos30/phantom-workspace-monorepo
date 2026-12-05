import type { ReactNode, Ref } from 'react';
import { ToggleButton as AriaToggleButton, type ToggleButtonProps as AriaToggleButtonProps } from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import styles from './ToggleButton.module.css';

export type ToggleButtonVariant = 'secondary' | 'ghost';
export type ToggleButtonSize = 'sm' | 'md' | 'lg';

export interface ToggleButtonProps extends Omit<AriaToggleButtonProps, 'className' | 'style' | 'children'> {
  /** `secondary`: con relleno, suelto en un formulario o panel. `ghost`: sin relleno, en barras de herramientas. */
  variant?: ToggleButtonVariant;
  size?: ToggleButtonSize;
  /** Icono antes del texto. Sin `children`, el botón es cuadrado y necesita `aria-label`. */
  icon?: IconName;
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * Botón que queda pulsado: filtros y vistas que se encienden y apagan.
 * Seleccionado toma el tinte del proyecto y pierde el relieve.
 *
 * @status alpha
 */
export function ToggleButton({ variant = 'secondary', size = 'md', icon, className, children, ...rest }: ToggleButtonProps) {
  return (
    <AriaToggleButton
      {...rest}
      className={cx(styles.root, className)}
      data-variant={variant}
      data-size={size}
      data-icon-only={children == null ? '' : undefined}
    >
      {icon && <Icon name={icon} />}
      {children}
    </AriaToggleButton>
  );
}
