import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from '../../internal/cx';
import styles from './Badge.module.css';

export type BadgeTone = 'neutral' | 'attention' | 'danger';
export type BadgeVariant = 'count' | 'dot';

export interface BadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** `count`: número compacto. `dot`: solo el punto, sin número. */
  variant?: BadgeVariant;
  /** `neutral` por defecto. `attention` y `danger` son número o punto fuerte; nunca un fondo lavado. */
  tone?: BadgeTone;
  /** Conteo. Por encima de `max` se pinta «max+». */
  count?: number;
  /** Tope visible del conteo. */
  max?: number;
  /** Marca corta en lugar de un conteo (p. ej. «+12»). */
  children?: ReactNode;
  /** Nombre accesible. Sin él, el punto es decorativo. */
  label?: string;
  ref?: Ref<HTMLSpanElement>;
}

/**
 * Conteo o marca numérica compacta, y su variante de punto sin número.
 *
 * @status alpha
 */
export function Badge({ variant = 'count', tone = 'neutral', count, max = 99, children, label, className, ...rest }: BadgeProps) {
  const text = children ?? (count != null ? (count > max ? `${max}+` : String(count)) : null);
  return (
    <span
      {...rest}
      className={cx(styles.root, className)}
      data-variant={variant}
      data-tone={tone}
      {...(label ? { role: 'img', 'aria-label': label } : variant === 'dot' ? { 'aria-hidden': true } : {})}
    >
      {variant === 'count' && text}
    </span>
  );
}
