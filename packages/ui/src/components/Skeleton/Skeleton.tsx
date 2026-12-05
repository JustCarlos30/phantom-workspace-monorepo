import type { CSSProperties, HTMLAttributes, Ref } from 'react';
import { cx } from '../../internal/cx';
import { skeleton, type SkeletonVariants, stack } from './Skeleton.css';

export type SkeletonShape = NonNullable<SkeletonVariants['shape']>;

export interface SkeletonProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** `line`: una línea de texto. `block`: una caja (tarjeta, miniatura, terminal). `circle`: avatar o icono. */
  shape?: SkeletonShape;
  /** Ancho como longitud CSS o token (`'60%'`, `'var(--ph-space-48)'`). Por defecto ocupa el ancho disponible. */
  width?: string;
  /** Alto como longitud CSS o token. En `circle` es también el ancho. */
  height?: string;
  /** Solo `line`: número de líneas apiladas; la última queda más corta. */
  lines?: number;
  ref?: Ref<HTMLSpanElement>;
}

/**
 * Hueso de carga: ocupa el sitio del contenido que viene. Decorativo; marca la región con `aria-busy`.
 *
 * @status alpha
 */
export function Skeleton({ shape = 'line', width, height, lines = 1, className, style, ...rest }: SkeletonProps) {
  const size: CSSProperties = { ...style };
  if (width != null) size.width = width;
  if (height != null) size.height = height;
  if (shape === 'circle' && height != null && width == null) size.width = height;

  if (shape === 'line' && lines > 1) {
    return (
      <span {...rest} className={cx(stack, className)} style={width != null ? { ...style, width } : style} aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => {
          const last = i === lines - 1;
          return (
            <span
              key={i}
              className={skeleton({ shape: 'line', last })}
              data-shape="line"
              data-last={last ? '' : undefined}
              style={height != null ? { height } : undefined}
            />
          );
        })}
      </span>
    );
  }

  return <span {...rest} className={cx(skeleton({ shape }), className)} data-shape={shape} style={size} aria-hidden="true" />;
}
