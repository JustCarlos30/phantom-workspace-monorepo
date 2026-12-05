import type { ReactNode, Ref } from 'react';
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components';
import { cx } from '../cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { Spinner } from '../Spinner/Spinner';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'tinted' | 'ghost' | 'glass' | 'danger';
export type ButtonShape = 'rounded' | 'pill';
export type ButtonSize = 'sm' | 'md' | 'lg';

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
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * Botón de acción. La acción principal va en tinta, no en color.
 *
 * @status alpha
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  shape = 'rounded',
  icon,
  iconEnd,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <AriaButton {...rest} className={cx(styles.root, className)} data-variant={variant} data-size={size} data-shape={shape}>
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
