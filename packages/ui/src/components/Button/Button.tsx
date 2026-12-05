import type { ReactNode, Ref } from 'react';
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { Spinner } from '../Spinner/Spinner';
import { button, type ButtonVariants } from './Button.css';

export type ButtonVariant = NonNullable<ButtonVariants['variant']>;
export type ButtonShape = NonNullable<ButtonVariants['shape']>;
export type ButtonSize = NonNullable<ButtonVariants['size']>;

export interface ButtonProps extends Omit<AriaButtonProps, 'className' | 'style' | 'children'> {
  /**
   * `primary`: la acción principal, en tinta. `secondary`: el resto. `tinted`: acción propia del proyecto.
   * `ghost`: sin relleno. `glass`: sobre lo que flota. `danger`: destruye algo.
   */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** `pill` para barras flotantes y acciones sueltas; `rounded` dentro de paneles y formularios. */
  shape?: ButtonShape;
  /** Icono antes del texto. */
  icon?: IconName;
  /** Icono después del texto. */
  iconEnd?: IconName;
  /** Cuadrado y sin texto. Úsalo a través de `IconButton`, que exige `aria-label`. */
  iconOnly?: boolean;
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * Botón de acción. La acción principal va en tinta, no en color.
 *
 * @status beta
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  shape = 'rounded',
  iconOnly = false,
  icon,
  iconEnd,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <AriaButton
      {...rest}
      className={cx(button({ variant, size, shape, iconOnly }), className)}
      data-variant={variant}
      data-size={size}
    >
      {({ isPending }) => (
        <>
          {isPending ? <Spinner /> : icon && <Icon name={icon} />}
          {children}
          {iconEnd && <Icon name={iconEnd} />}
        </>
      )}
    </AriaButton>
  );
}
