import type { ReactElement, ReactNode, Ref } from 'react';
import {
  Header,
  KeyboardContext,
  Menu as AriaMenu,
  MenuItem as AriaMenuItem,
  type MenuItemProps as AriaMenuItemProps,
  type MenuProps as AriaMenuProps,
  MenuSection as AriaMenuSection,
  type MenuSectionProps as AriaMenuSectionProps,
  MenuTrigger,
  type MenuTriggerProps,
  type PopoverProps as AriaPopoverProps,
  Separator,
  type SeparatorProps,
  useContextProps,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { Kbd } from '../Kbd/Kbd';
import { PopoverPanel } from '../Popover/Popover';
import { textValueOf } from '../Field/labelling';
import * as styles from './Menu.css';

export type MenuItemTone = 'neutral' | 'danger';

export interface MenuItemProps extends Omit<AriaMenuItemProps, 'className' | 'style' | 'children'> {
  /** Icono antes del texto. */
  icon?: IconName;
  /** Atajo de teclado, a la derecha. Solo lo enseña: no lo registra. */
  shortcut?: string;
  /** `danger` para lo que destruye algo: la palabra y el icono en rojo, sin fondo. */
  tone?: MenuItemTone;
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/** El atajo es un `Kbd` sin relieve; recoge del ítem el id con el que React Aria lo anuncia. */
function Shortcut({ children }: { children: string }) {
  const [props, ref] = useContextProps({}, null, KeyboardContext);
  return <Kbd {...props} ref={ref} variant="plain" size="sm" className={styles.shortcut}>{children}</Kbd>;
}

/** Ítem de menú: icono, texto y atajo. En menús con selección, el elegido lleva un check delante. */
export function MenuItem({ icon, shortcut, tone = 'neutral', className, children, textValue, ...rest }: MenuItemProps) {
  return (
    <AriaMenuItem
      {...rest}
      textValue={textValueOf(textValue, children)}
      className={cx(styles.item({ tone }), className)}
      data-tone={tone}
    >
      {({ isSelected, selectionMode }) => (
        <>
          {selectionMode !== 'none' && (
            <span className={styles.check}>{isSelected && <Icon name="check" />}</span>
          )}
          {icon && <Icon name={icon} />}
          <span className={styles.label}>{children}</span>
          {shortcut && <Shortcut>{shortcut}</Shortcut>}
        </>
      )}
    </AriaMenuItem>
  );
}

export interface MenuSectionProps extends Omit<AriaMenuSectionProps<object>, 'className' | 'style' | 'children' | 'items'> {
  /** Título de la sección. Sin él, pasa `aria-label`. */
  title?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/** Grupo de ítems con título. */
export function MenuSection({ title, className, children, ...rest }: MenuSectionProps) {
  return (
    <AriaMenuSection {...rest} className={cx(styles.section, className)}>
      {title != null && <Header className={styles.title}>{title}</Header>}
      {children}
    </AriaMenuSection>
  );
}

/** Línea fina entre grupos de ítems. */
export function MenuSeparator({ className, ...rest }: Omit<SeparatorProps, 'style'>) {
  return <Separator {...rest} className={cx(styles.separator, className)} />;
}

export interface MenuItemData {
  id: string;
  label: string;
  icon?: IconName;
  shortcut?: string;
  tone?: MenuItemTone;
  isDisabled?: boolean;
}

export interface MenuSectionData {
  id: string;
  /** Título visible: nombra la sección para el lector de pantalla (React Aria la enlaza con su cabecera). */
  title?: string;
  /** Nombre accesible si la sección no lleva título. Sin ninguno de los dos, es un grupo sin nombre. */
  'aria-label'?: string;
  items: MenuItemData[];
}

export interface MenuSeparatorData {
  id: string;
  separator: true;
}

/** Entrada de la API por datos: ítem, sección con título o separador. */
export type MenuEntry = MenuItemData | MenuSectionData | MenuSeparatorData;

export interface MenuProps
  extends Omit<AriaMenuProps<object>, 'className' | 'style' | 'children' | 'items'>,
    Pick<MenuTriggerProps, 'isOpen' | 'defaultOpen' | 'onOpenChange'> {
  /** El control que lo abre. Sin él, se pinta solo la lista (para un popover propio o un espécimen fijo). */
  trigger?: ReactElement;
  /** Entradas por datos. Entre secciones se añade el separador. */
  items?: MenuEntry[];
  /** Composición: `Menu.Item`, `Menu.Section` y `Menu.Separator`. */
  children?: ReactNode;
  /** Colocación respecto al control. */
  placement?: AriaPopoverProps['placement'];
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

function renderItem(item: MenuItemData) {
  return (
    <MenuItem key={item.id} id={item.id} icon={item.icon} shortcut={item.shortcut} tone={item.tone} isDisabled={item.isDisabled}>
      {item.label}
    </MenuItem>
  );
}

function renderEntries(entries: MenuEntry[]) {
  return entries.flatMap((entry, index) => {
    if ('separator' in entry) return [<MenuSeparator key={entry.id} />];
    if (!('items' in entry)) return [renderItem(entry)];
    const previous = entries[index - 1];
    const section = (
      <MenuSection key={entry.id} id={entry.id} title={entry.title} aria-label={entry.title ? undefined : entry['aria-label']}>
        {entry.items.map(renderItem)}
      </MenuSection>
    );
    return previous && !('separator' in previous) ? [<MenuSeparator key={`${entry.id}-sep`} />, section] : [section];
  });
}

/**
 * Menú de acciones que nace de su control. Por datos (`items`) o por composición.
 *
 * @status alpha
 */
export function Menu({
  trigger,
  items,
  children,
  placement = 'bottom start',
  isOpen,
  defaultOpen,
  onOpenChange,
  className,
  ...rest
}: MenuProps) {
  const list = (
    <AriaMenu {...rest} className={cx(styles.list, className)}>
      {items ? renderEntries(items) : children}
    </AriaMenu>
  );

  if (!trigger) return list;

  return (
    <MenuTrigger isOpen={isOpen} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      {trigger}
      <PopoverPanel placement={placement}>{list}</PopoverPanel>
    </MenuTrigger>
  );
}

Menu.Item = MenuItem;
Menu.Section = MenuSection;
Menu.Separator = MenuSeparator;
