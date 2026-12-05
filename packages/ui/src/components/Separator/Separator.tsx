import type { Ref } from 'react';
import { Separator as AriaSeparator, type SeparatorProps as AriaSeparatorProps } from 'react-aria-components';
import { cx } from '../../internal/cx';
import { separator, type SeparatorVariants } from './Separator.css';

export type SeparatorOrientation = NonNullable<SeparatorVariants['orientation']>;
export type SeparatorTone = NonNullable<SeparatorVariants['tone']>;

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
      className={cx(separator({ orientation, tone }), className)}
      data-orientation={orientation}
      data-tone={tone}
    />
  );
}
