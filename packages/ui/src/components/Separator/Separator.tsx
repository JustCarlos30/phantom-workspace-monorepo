import type { Ref } from 'react';
import { Separator as AriaSeparator, type SeparatorProps as AriaSeparatorProps } from 'react-aria-components';
import { cx } from '../../internal/cx';
import styles from './Separator.module.css';

export type SeparatorOrientation = 'horizontal' | 'vertical';
export type SeparatorTone = 'default' | 'strong';

export interface SeparatorProps extends Omit<AriaSeparatorProps, 'className' | 'orientation'> {
  /** `horizontal` entre bloques apilados; `vertical` entre grupos de una barra. */
  orientation?: SeparatorOrientation;
  /** `default`: `--ph-border`. `strong`: sobre rellenos donde la línea normal se pierde. */
  tone?: SeparatorTone;
  className?: string;
  ref?: Ref<HTMLElement>;
}

/**
 * Línea fina entre dos zonas del mismo plano. El contenedor pone el aire; la línea no lleva margen.
 *
 * @status alpha
 */
export function Separator({ orientation = 'horizontal', tone = 'default', className, ...rest }: SeparatorProps) {
  return (
    <AriaSeparator
      {...rest}
      orientation={orientation}
      className={cx(styles.root, className)}
      data-orientation={orientation}
      data-tone={tone}
    />
  );
}
