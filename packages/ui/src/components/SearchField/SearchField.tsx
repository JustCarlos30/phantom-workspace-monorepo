import type { ReactNode, Ref } from 'react';
import { Input, SearchField as AriaSearchField, type SearchFieldProps as AriaSearchFieldProps } from 'react-aria-components';
import { cx } from '../../internal/cx';
import {
  Field,
  FieldFrame,
  FieldIcon,
  type FieldErrorMessage,
  type FieldShape,
  type FieldSize,
  type FieldVariant,
} from '../Field/Field';
import { fieldInput, fieldRoot } from '../Field/Field.css';
import { IconButton } from '../IconButton/IconButton';
import { Kbd } from '../Kbd/Kbd';
import * as styles from './SearchField.css';

export type SearchFieldSize = FieldSize;
export type SearchFieldShape = FieldShape;
export type SearchFieldVariant = FieldVariant;

export interface SearchFieldProps extends Omit<AriaSearchFieldProps, 'className' | 'style' | 'children'> {
  /** Etiqueta visible. Sin ella ni `aria-label`, el campo se llama «Buscar». */
  label?: ReactNode;
  /** Ayuda bajo el campo. */
  description?: ReactNode;
  /** Mensaje cuando el campo es inválido. */
  errorMessage?: FieldErrorMessage;
  placeholder?: string;
  size?: SearchFieldSize;
  /** `pill` para barras flotantes y búsquedas sueltas; `rounded` dentro de paneles. */
  shape?: SearchFieldShape;
  /** `glass` solo sobre lo que flota: barras, dock, encima del lienzo. */
  variant?: SearchFieldVariant;
  /** Atajo que enfoca la búsqueda, p. ej. «⌘K». Solo lo muestra: quien lo usa registra la tecla. */
  shortcut?: string;
  className?: string;
  ref?: Ref<HTMLDivElement>;
  /** Ref al `<input>` nativo. */
  inputRef?: Ref<HTMLInputElement>;
}

/**
 * Campo de búsqueda: lupa, botón de limpiar cuando hay texto y atajo opcional. `Esc` lo vacía.
 *
 * @status alpha
 */
export function SearchField({
  label,
  description,
  errorMessage,
  placeholder = 'Buscar',
  size = 'md',
  shape = 'rounded',
  variant = 'well',
  shortcut,
  className,
  inputRef,
  ...rest
}: SearchFieldProps) {
  const named = label != null || rest['aria-label'] != null || rest['aria-labelledby'] != null;

  return (
    <AriaSearchField {...rest} {...(named ? null : { 'aria-label': 'Buscar' })} className={cx(fieldRoot, styles.root, className)}>
      <Field label={label} description={description} errorMessage={errorMessage}>
        <FieldFrame size={size} shape={shape} variant={variant} isDisabled={rest.isDisabled} className={styles.frame}>
          <FieldIcon name="search" />
          <Input ref={inputRef} className={cx(fieldInput, styles.input)} placeholder={placeholder} />
          {shortcut && <Kbd variant="plain" className={styles.shortcut}>{shortcut}</Kbd>}
          <IconButton
            icon="x"
            size="xs"
            shape={shape}
            aria-label="Limpiar búsqueda"
            className={styles.clear}
          />
        </FieldFrame>
      </Field>
    </AriaSearchField>
  );
}
