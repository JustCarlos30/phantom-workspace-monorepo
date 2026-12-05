import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import {
  TextArea as AriaTextArea,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Field, FieldFrame, fieldStyles, type FieldErrorMessage, type FieldSize } from '../Field/Field';
import styles from './TextArea.module.css';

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
  /** Crece con el contenido en lugar de mostrar scroll. `rows` pasa a ser el mínimo. */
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

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) ref.current = value;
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
  const localRef = useRef<HTMLTextAreaElement | null>(null);

  const fit = () => {
    const element = localRef.current;
    if (!element || !autoResize) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight}px`;
  };

  // Tras cada render: cubre el modo controlado y los cambios de `rows` o de tamaño.
  useLayoutEffect(fit);

  return (
    <AriaTextField {...rest} className={cx(fieldStyles.root, className)}>
      <Field label={label} description={description} errorMessage={errorMessage}>
        <FieldFrame size={size} mono={mono} multiline isDisabled={rest.isDisabled}>
          <AriaTextArea
            ref={(element) => {
              localRef.current = element;
              assignRef(textAreaRef, element);
            }}
            className={cx(fieldStyles.input, styles.control)}
            data-auto-resize={autoResize || undefined}
            placeholder={placeholder}
            rows={rows}
            onInput={fit}
          />
        </FieldFrame>
      </Field>
    </AriaTextField>
  );
}
