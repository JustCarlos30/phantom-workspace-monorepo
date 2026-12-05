import type { ReactNode, Ref } from 'react';
import { ToggleButton as AriaToggleButton, type ToggleButtonProps as AriaToggleButtonProps } from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { toggleButton, type ToggleButtonVariants } from './ToggleButton.css';

export type ToggleButtonVariant = NonNullable<ToggleButtonVariants['variant']>;
export type ToggleButtonSize = NonNullable<ToggleButtonVariants['size']>;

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
      className={cx(toggleButton({ variant, size, iconOnly: children == null }), className)}
      data-variant={variant}
      data-size={size}
      data-icon-only={children == null ? '' : undefined}
    >
      {icon && <Icon name={icon} />}
      {children}
    </AriaToggleButton>
  );
}
