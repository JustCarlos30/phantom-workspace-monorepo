import type { ReactNode, Ref } from 'react';
import { Input, TextField as AriaTextField, type TextFieldProps as AriaTextFieldProps } from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Field, FieldFrame, FieldIcon, type FieldErrorMessage, type FieldSize } from '../Field/Field';
import { fieldInput, fieldRoot } from '../Field/Field.css';
import type { IconName } from '../Icon/icons';
import { control } from './TextField.css';

export type TextFieldSize = FieldSize;

export interface TextFieldProps extends Omit<AriaTextFieldProps, 'className' | 'style' | 'children'> {
  /** Etiqueta visible. Sin ella, pasa `aria-label`. */
  label?: ReactNode;
  /** Ayuda bajo el campo. */
  description?: ReactNode;
  /** Mensaje cuando el campo es inválido. Sin él, se muestran los de la validación. */
  errorMessage?: FieldErrorMessage;
  placeholder?: string;
  /** Icono inicial: dice qué clase de dato va dentro (carpeta, rama…). */
  icon?: IconName;
  size?: TextFieldSize;
  /** Tipografía mono para rutas, ramas y comandos. */
  mono?: boolean;
  className?: string;
  ref?: Ref<HTMLDivElement>;
  /** Ref al `<input>` nativo. */
  inputRef?: Ref<HTMLInputElement>;
}

/**
 * Campo de texto de una línea. Plano hundido con borde fino; el foco se marca en el borde, sin halo.
 *
 * @status alpha
 */
export function TextField({
  label,
  description,
  errorMessage,
  placeholder,
  icon,
  size = 'md',
  mono = false,
  className,
  inputRef,
  ...rest
}: TextFieldProps) {
  return (
    <AriaTextField {...rest} className={cx(fieldRoot, className)}>
      <Field label={label} description={description} errorMessage={errorMessage}>
        <FieldFrame size={size} mono={mono} isDisabled={rest.isDisabled}>
          {icon && <FieldIcon name={icon} />}
          <Input ref={inputRef} className={cx(fieldInput, control)} placeholder={placeholder} />
        </FieldFrame>
      </Field>
    </AriaTextField>
  );
}
