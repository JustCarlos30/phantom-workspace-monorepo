import type { ReactNode, Ref } from 'react';
import {
  TextArea as AriaTextArea,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { assignInlineVars } from '@vanilla-extract/dynamic';
import { Field, FieldFrame, type FieldErrorMessage, type FieldSize } from '../Field/Field';
import { fieldInput, fieldRoot } from '../Field/Field.css';
import { control, minRows } from './TextArea.css';

export type TextAreaSize = FieldSize;

export interface TextAreaProps extends Omit<AriaTextFieldProps, 'className' | 'style' | 'children' | 'type'> {
  /** Etiqueta visible. Sin ella, pasa `aria-label`. */
  label?: ReactNode;
  /** Ayuda bajo el campo. */
  description?: ReactNode;
  /** Mensaje cuando el campo es inválido. Sin él, se muestran los de la validación. */
  errorMessage?: FieldErrorMessage;
  placeholder?: string;
  /** Líneas visibles de partida. */
  rows?: number;
  /** Crece con el contenido en lugar de mostrar scroll (`field-sizing: content`). `rows` pasa a ser el mínimo. */
  autoResize?: boolean;
  /** Ajusta el tipo y el relleno a la altura de control equivalente. */
  size?: TextAreaSize;
  /** Tipografía mono para comandos y parches. */
  mono?: boolean;
  className?: string;
  ref?: Ref<HTMLDivElement>;
  /** Ref al `<textarea>` nativo. */
  textAreaRef?: Ref<HTMLTextAreaElement>;
}

/**
 * Campo de texto de varias líneas, con las mismas reglas que `TextField`.
 *
 * @status alpha
 */
export function TextArea({
  label,
  description,
  errorMessage,
  placeholder,
  rows = 3,
  autoResize = false,
  size = 'md',
  mono = false,
  className,
  textAreaRef,
  ...rest
}: TextAreaProps) {
  return (
    <AriaTextField {...rest} className={cx(fieldRoot, className)}>
      <Field label={label} description={description} errorMessage={errorMessage}>
        <FieldFrame size={size} mono={mono} multiline isDisabled={rest.isDisabled}>
          <AriaTextArea
            ref={textAreaRef}
            className={cx(fieldInput, control({ autoResize }))}
            style={autoResize ? assignInlineVars({ [minRows]: String(rows) }) : undefined}
            data-auto-resize={autoResize || undefined}
            placeholder={placeholder}
            rows={rows}
          />
        </FieldFrame>
      </Field>
    </AriaTextField>
  );
}
