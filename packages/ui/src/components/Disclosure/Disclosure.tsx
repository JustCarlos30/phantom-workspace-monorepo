import type { ReactNode, Ref } from 'react';
import {
  Button as AriaButton,
  Disclosure as AriaDisclosure,
  DisclosureGroup as AriaDisclosureGroup,
  DisclosurePanel,
  Heading,
  type DisclosureGroupProps as AriaDisclosureGroupProps,
  type DisclosureProps as AriaDisclosureProps,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import * as styles from './Disclosure.css';

export type DisclosureInset = 'title' | 'none';

export interface DisclosureProps extends Omit<AriaDisclosureProps, 'className' | 'style' | 'children' | 'title'> {
  /** Texto de la cabecera. */
  title: ReactNode;
  /** Icono entre el chevron y el título. */
  icon?: IconName;
  /** Dato secundario al final de la cabecera: conteo, estado, hora. No interactivo. */
  meta?: ReactNode;
  /** Nivel del encabezado que envuelve la cabecera. */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  /** `title`: el contenido se alinea con el título. `none`: ocupa todo el ancho, para listas de filas. */
  inset?: DisclosureInset;
  className?: string;
  /** Contenido que se despliega. */
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Sección plegable: cabecera con chevron que gira y contenido que se despliega con altura animada.
 *
 * @status alpha
 */
export function Disclosure({ title, icon, meta, headingLevel = 3, inset = 'title', className, children, ...rest }: DisclosureProps) {
  return (
    <AriaDisclosure {...rest} className={cx(styles.root, className)} data-inset={inset}>
      <Heading level={headingLevel} className={styles.heading}>
        <AriaButton slot="trigger" className={styles.trigger}>
          <Icon name="chevron-right" className={styles.chevron} />
          {icon && <Icon name={icon} />}
          <span className={styles.title}>{title}</span>
          {meta != null && <span className={styles.meta}>{meta}</span>}
        </AriaButton>
      </Heading>
      <DisclosurePanel className={styles.panel}>
        <div className={styles.content}>{children}</div>
      </DisclosurePanel>
    </AriaDisclosure>
  );
}

export type DisclosureGroupVariant = 'plain' | 'divided' | 'contained' | 'sidebar';

export interface DisclosureGroupProps extends Omit<AriaDisclosureGroupProps, 'className' | 'style' | 'children'> {
  /**
   * `plain`: secciones sueltas apiladas. `divided`: separadas por una línea fina, sin plano propio (dentro de
   * un panel o instrumento que ya lo tiene). `contained`: acordeón dentro de un plano con borde. `sidebar`:
   * secciones de barra lateral (como Finder): separadas por aire, cabecera pequeña en gris y el chevron al final,
   * visible en hover, con foco o con la sección cerrada.
   */
  variant?: DisclosureGroupVariant;
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Acordeón: agrupa `Disclosure`. Por defecto solo una abierta a la vez; `allowsMultipleExpanded` permite varias.
 *
 * @status alpha
 */
export function DisclosureGroup({ variant = 'contained', className, children, ...rest }: DisclosureGroupProps) {
  return (
    <AriaDisclosureGroup {...rest} className={cx(styles.group({ variant }), className)} data-variant={variant}>
      {children}
    </AriaDisclosureGroup>
  );
}
