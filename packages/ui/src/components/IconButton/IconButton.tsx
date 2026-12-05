import { Button, type ButtonProps } from '../Button/Button';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';

export interface IconButtonProps extends Omit<ButtonProps, 'children' | 'icon' | 'iconEnd' | 'iconOnly' | 'aria-label'> {
  icon: IconName;
  /** Obligatorio: sin texto visible, el nombre accesible dice qué hace. */
  'aria-label': string;
}

/**
 * Botón cuadrado de solo icono. Mismas variantes y tamaños que `Button`.
 *
 * @status alpha
 */
export function IconButton({ icon, variant = 'ghost', size = 'md', ...rest }: IconButtonProps) {
  return (
    <Button {...rest} variant={variant} size={size} iconOnly>
      <Icon name={icon} size={size === 'lg' ? 'lg' : size === 'xs' ? 'sm' : 'md'} />
    </Button>
  );
}
