import type { Ref, SVGProps } from 'react';
import { graphicLabel } from '../../internal/a11y';
import { cx } from '../../internal/cx';
import { iconBox, type IconBoxVariants } from '../../internal/iconBox.css';
import * as styles from './Spinner.css';

export type SpinnerSize = NonNullable<IconBoxVariants['size']>;

export interface SpinnerProps extends Omit<SVGProps<SVGSVGElement>, 'children' | 'ref'> {
  /** Mismos tamaños que Icon (`--ph-size-icon-*`). */
  size?: SpinnerSize;
  /** Nombre accesible. Sin él, el giro es decorativo: la palabra de al lado dice el estado. */
  label?: string;
  ref?: Ref<SVGSVGElement>;
}

/**
 * Giro lento de actividad en curso. Con movimiento reducido queda quieto.
 *
 * @status alpha
 */
export function Spinner({ size = 'md', label, className, ...rest }: SpinnerProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      {...rest}
      {...graphicLabel(label)}
      className={cx(iconBox({ size }), styles.root, className)}
      data-size={size}
    >
      <circle className={styles.track} cx="8" cy="8" r="6.25" />
      <path d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25" />
    </svg>
  );
}
