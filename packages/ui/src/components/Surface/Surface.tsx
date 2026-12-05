import type { ElementType, HTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from '../../internal/cx';
import * as styles from './Surface.css';

export type SurfacePlane = NonNullable<styles.SurfaceVariants['plane']>;
export type SurfaceRadius = NonNullable<styles.SurfaceVariants['radius']>;
export type SurfaceInset = NonNullable<styles.SurfaceVariants['inset']>;

export interface SurfaceProps extends HTMLAttributes<HTMLElement> {
  /**
   * `well`: hundido, para contenido que se lee (terminal, código). `flat`: plano con borde, el panel normal.
   * `raised`: elevado con sombra corta. `float`: vidrio con sombra larga, solo para lo que flota sobre contenido.
   */
  plane?: SurfacePlane;
  /** Radio según el nivel de la caja. Lo anidado sigue la regla concéntrica: interior = exterior − relleno. */
  radius?: SurfaceRadius;
  /** Relleno según el nivel de la caja. `none` cuando el contenido llega al borde (listas, terminal). */
  inset?: SurfaceInset;
  /** Elemento que se pinta: `section`, `aside`, `article`, `nav`… */
  as?: ElementType;
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
}

/**
 * Contenedor de los cuatro planos: hundido, plano, elevado y flotante.
 *
 * @status alpha
 */
export function Surface({ plane = 'flat', radius = 'panel', inset = 'panel', as: Tag = 'div', className, children, ...rest }: SurfaceProps) {
  return (
    <Tag {...rest} className={cx(styles.surface({ plane, radius, inset }), className)} data-plane={plane} data-radius={radius} data-inset={inset}>
      {children}
    </Tag>
  );
}

export interface SurfaceHeaderProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** Título de la superficie. */
  title?: ReactNode;
  /** Dato secundario junto al título: conteo, rama, estado. */
  meta?: ReactNode;
  /** Acciones al final de la cabecera. */
  actions?: ReactNode;
  /** Nivel del encabezado, según el lugar en la página. */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  /** Contenido libre en lugar de `title`. */
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
}

/** Cabecera de una superficie. También como `Surface.Header`. */
export function SurfaceHeader({ title, meta, actions, headingLevel = 3, className, children, ...rest }: SurfaceHeaderProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <header {...rest} className={cx(styles.header, className)}>
      <div className={styles.heading}>
        {title != null && <Heading className={styles.title}>{title}</Heading>}
        {children}
        {meta != null && <span className={styles.meta}>{meta}</span>}
      </div>
      {actions != null && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}

export interface SurfaceBodyProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/** Cuerpo de una superficie. También como `Surface.Body`. */
export function SurfaceBody({ className, children, ...rest }: SurfaceBodyProps) {
  return <div {...rest} className={cx(styles.body, className)}>{children}</div>;
}

Surface.Header = SurfaceHeader;
Surface.Body = SurfaceBody;
