import type { ReactNode, Ref } from 'react';
import {
  Button as AriaButton,
  ListBox,
  ListBoxItem,
  type ListBoxProps,
  type PopoverProps as AriaPopoverProps,
  Select as AriaSelect,
  type SelectProps as AriaSelectProps,
  SelectValue,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Field, type FieldErrorMessage } from '../Field/Field';
import { fieldFrame, fieldRoot } from '../Field/Field.css';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { PopoverPanel } from '../Popover/Popover';
import * as styles from './Select.css';

export type SelectSize = 'sm' | 'md';

export interface SelectOption {
  id: string;
  label: string;
  icon?: IconName;
  /** Dato secundario a la derecha: rama, ruta corta, conteo. */
  meta?: string;
  isDisabled?: boolean;
}

/** La lista de opciones. `Select` la pinta dentro de su popover; el espécimen fijo la reutiliza. */
export function SelectOptions({ options, className, ...rest }: SelectOptionsProps) {
  return (
    <ListBox {...rest} items={options} className={cx(styles.list, className)}>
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

export interface SelectOptionsProps extends Omit<ListBoxProps<SelectOption>, 'className' | 'style' | 'children' | 'items'> {
  options: SelectOption[];
  className?: string;
  ref?: Ref<HTMLDivElement>;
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
    <AriaSelect {...rest} placeholder={placeholder} className={cx(fieldRoot, styles.root, className)}>
      <Field label={label} description={description} errorMessage={errorMessage}>
        <AriaButton className={cx(fieldFrame({ size }), styles.trigger)} data-size={size}>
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
        <SelectOptions options={options} />
      </PopoverPanel>
    </AriaSelect>
  );
}
