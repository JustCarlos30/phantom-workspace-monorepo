import type { CSSProperties, ReactNode, Ref } from 'react';
import {
  Header as AriaHeader,
  ListBox as AriaListBox,
  ListBoxItem as AriaListBoxItem,
  ListBoxSection as AriaListBoxSection,
  ToggleButton as AriaToggleButton,
  type ListBoxItemProps as AriaListBoxItemProps,
  type ListBoxProps as AriaListBoxProps,
  type ListBoxSectionProps as AriaListBoxSectionProps,
  type ToggleButtonProps as AriaToggleButtonProps,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { StatusDot } from '../Status/Status';
import { isLiveStatus, type StatusKey } from '../Status/status';
import { textValueOf } from '../Field/labelling';
import * as styles from './Row.css';

export type RowSize = NonNullable<styles.RowVariants['size']>;

interface RowParts {
  /** Icono antes del texto. */
  icon?: IconName;
  /**
   * Estado. Sin icono, es un punto antes del texto. Con icono, va en el icono: una marca en la esquina si
   * pide atención o falló, y el icono respira mientras trabaja (`live`). El color nunca va en la fila.
   */
  status?: StatusKey;
  /** Pulso lento del punto (o respiro del icono) mientras trabaja. */
  live?: boolean;
  /** Dato a la derecha: conteo, hora, atajo. Cede su sitio a las acciones en hover y foco. */
  meta?: ReactNode;
  /** Acciones al final (`IconButton size="xs"`), visibles en hover y foco. */
  actions?: ReactNode;
}

function Parts({ icon, status, live, meta, children }: RowParts & { children?: ReactNode }) {
  return (
    <>
      {status && !icon && <StatusDot status={status} live={live} className={styles.dot} />}
      {icon && status && (
        <span className={styles.mark} data-status={status} data-live={isLiveStatus(status, live) ? '' : undefined}>
          <Icon name={icon} className={cx(styles.icon, styles.markIcon)} />
        </span>
      )}
      {icon && !status && <Icon name={icon} className={styles.icon} />}
      <span className={styles.text}>{children}</span>
      {meta != null && <span className={styles.meta}>{meta}</span>}
    </>
  );
}

export interface RowProps extends RowParts, Omit<AriaToggleButtonProps, 'className' | 'style' | 'children'> {
  /** `md`: `--ph-size-row`. `lg`: `--ph-size-row-comfortable`, más alta, para listas principales. */
  size?: RowSize;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Fila suelta de lista o barra lateral: un conmutador que queda seleccionado. Para un conjunto con
 * flechas y selección única o múltiple, usa `RowList`.
 *
 * @status alpha
 */
export function Row({ icon, status, live, meta, actions, size = 'md', className, style, children, ref, ...rest }: RowProps) {
  return (
    <div
      ref={ref}
      className={cx(styles.row({ size }), className)}
      style={style}
      data-size={size}
      data-has-actions={actions != null ? '' : undefined}
    >
      <AriaToggleButton {...rest} className={styles.hit}>
        <Parts icon={icon} status={status} live={live} meta={meta}>{children}</Parts>
      </AriaToggleButton>
      {actions != null && <Actions>{actions}</Actions>}
    </div>
  );
}

/** Contenedor de acciones. Declara una hoja: el hover de sus botones es translúcido sobre el de la fila. */
function Actions({ children }: { children: ReactNode }) {
  return <span className={styles.actions} data-sheet="">{children}</span>;
}

export interface RowListProps<T extends object> extends Omit<AriaListBoxProps<T>, 'className' | 'style' | 'orientation' | 'layout'> {
  /** Altura de todas las filas de la lista. */
  size?: RowSize;
  /** `menu` añade el relleno de menú para que las filas queden concéntricas dentro de un contenedor de radio `group`. */
  inset?: 'none' | 'menu';
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Lista de filas con selección única o múltiple y navegación con flechas.
 *
 * @status alpha
 */
export function RowList<T extends object>({ size = 'md', inset = 'none', selectionMode = 'single', className, ...rest }: RowListProps<T>) {
  return (
    <AriaListBox
      {...rest}
      selectionMode={selectionMode}
      className={cx(styles.list({ size, inset }), className)}
      data-size={size}
      data-inset={inset}
    />
  );
}

export interface RowItemProps extends RowParts, Omit<AriaListBoxItemProps, 'className' | 'style' | 'children'> {
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/** Fila de una `RowList`. */
export function RowItem({ icon, status, live, meta, actions, className, children, textValue, ...rest }: RowItemProps) {
  return (
    <AriaListBoxItem
      {...rest}
      textValue={textValueOf(textValue, children)}
      className={cx(styles.item, className)}
      data-has-actions={actions != null ? '' : undefined}
    >
      <Parts icon={icon} status={status} live={live} meta={meta}>{children}</Parts>
      {actions != null && <Actions>{actions}</Actions>}
    </AriaListBoxItem>
  );
}

export interface RowSectionProps<T extends object> extends Omit<AriaListBoxSectionProps<T>, 'className' | 'style'> {
  /** Título del grupo. */
  title?: ReactNode;
  className?: string;
}

/** Grupo con título dentro de una `RowList`. */
export function RowSection<T extends object>({ title, className, children, ...rest }: RowSectionProps<T>) {
  return (
    <AriaListBoxSection {...rest} className={cx(styles.section, className)}>
      {title != null && <AriaHeader className={styles.heading}>{title}</AriaHeader>}
      {children as ReactNode}
    </AriaListBoxSection>
  );
}
