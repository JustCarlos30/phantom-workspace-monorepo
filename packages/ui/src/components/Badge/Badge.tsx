import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { graphicLabel } from '../../internal/a11y';
import { cx } from '../../internal/cx';
import { badge, type BadgeVariants } from './Badge.css';

export type BadgeTone = NonNullable<BadgeVariants['tone']>;
export type BadgeVariant = NonNullable<BadgeVariants['variant']>;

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
  /** Nombre accesible. Sin él, el punto es decorativo y el conteo se lee como texto. */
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
  // Un conteo sin `label` sigue siendo texto legible; solo el punto sin nombre es decoración.
  const a11y = label || variant === 'dot' ? graphicLabel(label) : null;
  return (
    <span {...rest} {...a11y} className={cx(badge({ variant, tone }), className)} data-variant={variant} data-tone={tone}>
      {variant === 'count' && text}
    </span>
  );
}
