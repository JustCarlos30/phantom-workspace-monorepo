import { createContext, use, type ReactNode, type Ref } from 'react';
import {
  SelectionIndicator,
  Tab as AriaTab,
  TabList as AriaTabList,
  TabPanel as AriaTabPanel,
  Tabs as AriaTabs,
  type TabListProps as AriaTabListProps,
  type TabPanelProps as AriaTabPanelProps,
  type TabProps as AriaTabProps,
  type TabsProps as AriaTabsProps,
} from 'react-aria-components';
import { Badge, type BadgeTone } from '../Badge/Badge';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import * as styles from './Tabs.css';

export type TabsVariant = 'underline' | 'pill';

const VariantContext = createContext<TabsVariant>('underline');

export interface TabsProps extends Omit<AriaTabsProps, 'className' | 'style' | 'children' | 'orientation'> {
  /** `underline`: secciones de un panel, con indicador en el tinte del proyecto. `pill`: conmutador de vistas, como un control segmentado. */
  variant?: TabsVariant;
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Pestañas: cambian de vista dentro del mismo panel sin navegar.
 *
 * @status alpha
 */
export function Tabs({ variant = 'underline', className, children, ...rest }: TabsProps) {
  return (
    <VariantContext value={variant}>
      <AriaTabs {...rest} className={cx(styles.root, className)} data-variant={variant}>
        {children}
      </AriaTabs>
    </VariantContext>
  );
}

export interface TabListProps<T extends object> extends Omit<AriaTabListProps<T>, 'className' | 'style'> {
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/** Lista de pestañas. Necesita `aria-label`. */
export function TabList<T extends object>({ className, ...rest }: TabListProps<T>) {
  const variant = use(VariantContext);
  return <AriaTabList {...rest} className={cx(styles.list({ variant }), className)} data-variant={variant} />;
}

export interface TabProps extends Omit<AriaTabProps, 'className' | 'style' | 'children'> {
  /** Icono antes del texto. */
  icon?: IconName;
  /** Conteo después del texto. */
  count?: number;
  /** Tono del conteo; solo si pide algo al usuario. */
  countTone?: BadgeTone;
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/** Una pestaña. Su `id` enlaza con el `TabPanel` del mismo `id`. */
export function Tab({ icon, count, countTone = 'neutral', className, children, ...rest }: TabProps) {
  const variant = use(VariantContext);
  return (
    <AriaTab {...rest} className={cx(styles.tab({ variant }), className)} data-variant={variant}>
      <SelectionIndicator className={styles.indicator({ variant })} data-variant={variant} />
      {icon && <Icon name={icon} className={styles.piece} />}
      <span className={styles.piece}>{children}</span>
      {count != null && <Badge count={count} tone={countTone} className={styles.piece} />}
    </AriaTab>
  );
}

export interface TabPanelProps extends Omit<AriaTabPanelProps, 'className' | 'style' | 'children'> {
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/** Contenido de la pestaña seleccionada. */
export function TabPanel({ className, children, ...rest }: TabPanelProps) {
  return <AriaTabPanel {...rest} className={cx(styles.panel, className)}>{children}</AriaTabPanel>;
}
