import type { ReactNode, Ref } from 'react';
import {
  Button as AriaButton,
  type Key,
  ListBox,
  ListBoxItem,
  type ListBoxProps,
  type PopoverProps as AriaPopoverProps,
  Select as AriaSelect,
  type SelectProps as AriaSelectProps,
  SelectValue,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Field, type FieldErrorMessage, fieldStyles } from '../Field/Field';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { PopoverPanel } from '../Popover/Popover';
import styles from './Select.module.css';

export type SelectSize = 'sm' | 'md';

export interface SelectOption {
  id: string;
  label: string;
  icon?: IconName;
  /** Dato secundario a la derecha: rama, ruta corta, conteo. */
  meta?: string;
  isDisabled?: boolean;
}

export interface SelectListProps extends Omit<ListBoxProps<SelectOption>, 'className' | 'style' | 'children' | 'items'> {
  options: SelectOption[];
  /** Solo para la lista suelta (espécimen fijo): marca la opción elegida. */
  selectedKey?: Key;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * La lista de opciones sola. `Select` la usa dentro de su popover; suelta sirve para un espécimen fijo.
 */
export function SelectList({ options, selectedKey, className, ...rest }: SelectListProps) {
  const fixed = selectedKey != null ? { selectionMode: 'single' as const, selectedKeys: [selectedKey] } : null;
  return (
    <ListBox {...rest} {...fixed} items={options} className={cx(styles.list, className)}>
      {(option) => (
        <ListBoxItem id={option.id} textValue={option.label} isDisabled={option.isDisabled} className={styles.option}>
          {({ isSelected }) => (
            <>
              {option.icon && <Icon name={option.icon} />}
              <span className={styles.label}>{option.label}</span>
              {option.meta && <span className={styles.meta}>{option.meta}</span>}
              <span className={styles.check}>{isSelected && <Icon name="check" />}</span>
            </>
          )}
        </ListBoxItem>
      )}
    </ListBox>
  );
}

export interface SelectProps extends Omit<AriaSelectProps<SelectOption>, 'className' | 'style' | 'children'> {
  /** Etiqueta visible. Sin ella, pasa `aria-label`. */
  label?: ReactNode;
  /** Ayuda bajo el control. */
  description?: ReactNode;
  /** Mensaje cuando es inválido. */
  errorMessage?: FieldErrorMessage;
  options: SelectOption[];
  size?: SelectSize;
  /** Colocación de la lista respecto al control. */
  placement?: AriaPopoverProps['placement'];
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Elegir una opción de una lista cerrada. El disparador es un campo; la lista flota y nace de él.
 *
 * @status alpha
 */
export function Select({
  label,
  description,
  errorMessage,
  options,
  size = 'md',
  placement = 'bottom start',
  placeholder = 'Elegir',
  className,
  ...rest
}: SelectProps) {
  return (
    <AriaSelect {...rest} placeholder={placeholder} className={cx(fieldStyles.root, styles.root, className)}>
      <Field label={label} description={description} errorMessage={errorMessage}>
        <AriaButton className={cx(fieldStyles.frame, styles.trigger)} data-size={size}>
          <SelectValue<SelectOption> className={styles.value}>
            {({ selectedItems, isPlaceholder }) => {
              const selected = selectedItems[0];
              if (isPlaceholder || !selected) return <span className={styles.label}>{placeholder}</span>;
              return (
                <>
                  {selected.icon && <Icon name={selected.icon} />}
                  <span className={styles.label}>{selected.label}</span>
                </>
              );
            }}
          </SelectValue>
          <Icon name="chevron-down" className={styles.chevron} />
        </AriaButton>
      </Field>
      <PopoverPanel placement={placement} className={styles.popover}>
        <SelectList options={options} />
      </PopoverPanel>
    </AriaSelect>
  );
}
