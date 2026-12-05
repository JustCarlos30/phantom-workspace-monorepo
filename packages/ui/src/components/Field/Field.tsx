import type { MouseEvent, ReactNode, Ref } from 'react';
import {
  FieldError as AriaFieldError,
  type FieldErrorProps as AriaFieldErrorProps,
  Group,
  type GroupProps,
  Label,
  type LabelProps,
  Text,
  type TextProps,
  type ValidationResult,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import styles from './Field.module.css';

export type FieldSize = 'sm' | 'md' | 'lg';
export type FieldShape = 'rounded' | 'pill';
export type FieldVariant = 'well' | 'glass' | 'fill';
/** Mensaje de error: texto fijo o función que recibe el resultado de la validación. */
export type FieldErrorMessage = ReactNode | ((validation: ValidationResult) => ReactNode);

/**
 * Clases compartidas por todos los campos. `root` va en la raíz de React Aria (`TextField`, `Select`…),
 * `input` en el `Input` o `TextArea`, `icon` en el icono inicial.
 */
export const fieldStyles = styles;

export interface FieldLabelProps extends Omit<LabelProps, 'className' | 'style'> {
  className?: string;
  ref?: Ref<HTMLLabelElement>;
}

/** Etiqueta del campo. React Aria la enlaza con el control por contexto. */
export function FieldLabel({ className, ...rest }: FieldLabelProps) {
  return <Label {...rest} className={cx(styles.label, className)} />;
}

export interface FieldDescriptionProps extends Omit<TextProps, 'className' | 'style' | 'slot'> {
  className?: string;
}

/** Texto de ayuda bajo el control. Se anuncia como descripción del campo. */
export function FieldDescription({ className, ...rest }: FieldDescriptionProps) {
  return <Text {...rest} slot="description" className={cx(styles.description, className)} />;
}

export interface FieldErrorProps extends Omit<AriaFieldErrorProps, 'className' | 'style' | 'children'> {
  /** Sin contenido, muestra los mensajes de la validación (nativa o de `validate`). */
  children?: FieldErrorMessage;
  className?: string;
}

/** Mensaje de error: icono y palabra en rojo. Solo se pinta cuando el campo es inválido. */
export function FieldError({ className, children, ...rest }: FieldErrorProps) {
  return (
    <AriaFieldError {...rest} className={cx(styles.error, className)}>
      {(validation) => (
        <>
          <Icon name="warning" size="sm" />
          <span>
            {typeof children === 'function' ? children(validation) : (children ?? validation.validationErrors.join(' '))}
          </span>
        </>
      )}
    </AriaFieldError>
  );
}

export interface FieldFrameProps extends Omit<GroupProps, 'className' | 'style' | 'children'> {
  size?: FieldSize;
  /** `pill` para búsquedas y barras flotantes; `rounded` en formularios. */
  shape?: FieldShape;
  /** `well`: plano hundido. `glass`: solo sobre lo que flota. `fill`: relleno suave, para barras laterales. */
  variant?: FieldVariant;
  /** Tipografía mono para rutas, ramas y comandos. */
  mono?: boolean;
  /** El control crece en alto (áreas de texto). */
  multiline?: boolean;
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Marco del control: el plano hundido con borde fino que comparten todos los campos.
 * Dentro van el icono, el `Input` (con `fieldStyles.input`) y lo que acompañe al final.
 */
export function FieldFrame({
  size = 'md',
  shape = 'rounded',
  variant = 'well',
  mono = false,
  multiline = false,
  className,
  children,
  onMouseDown,
  ...rest
}: FieldFrameProps & { onMouseDown?: (event: MouseEvent<HTMLDivElement>) => void }) {
  // Pulsar el relleno o el icono lleva el foco al control, como si todo el marco fuera el campo.
  const focusControl = (event: MouseEvent<HTMLDivElement>) => {
    onMouseDown?.(event);
    const target = event.target as HTMLElement;
    if (event.defaultPrevented || target.closest('input, textarea, button, a, [role="button"]')) return;
    const control = event.currentTarget.querySelector<HTMLElement>('input, textarea');
    if (control) {
      event.preventDefault();
      control.focus();
    }
  };

  return (
    <Group
      {...rest}
      className={cx(styles.frame, className)}
      data-size={size}
      data-shape={shape}
      data-variant={variant}
      data-mono={mono || undefined}
      data-multiline={multiline || undefined}
      onMouseDown={focusControl}
    >
      {children}
    </Group>
  );
}

export interface FieldProps {
  /** Etiqueta visible. Sin ella, el control necesita `aria-label`. */
  label?: ReactNode;
  /** Ayuda bajo el control. */
  description?: ReactNode;
  /** Mensaje cuando el campo es inválido. Sin él, se muestran los de la validación. */
  errorMessage?: FieldErrorMessage;
  /** El control: normalmente un `FieldFrame`. */
  children?: ReactNode;
}

/**
 * Envoltorio de campo: etiqueta, control, ayuda y error, en ese orden.
 * Va dentro de una raíz de React Aria (`TextField`, `SearchField`, `Select`…) con la clase `fieldStyles.root`.
 *
 * @status alpha
 */
export function Field({ label, description, errorMessage, children }: FieldProps) {
  return (
    <>
      {label != null && <FieldLabel>{label}</FieldLabel>}
      {children}
      {description != null && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{errorMessage}</FieldError>
    </>
  );
}

/** Icono inicial de un campo, ya con su tinta. */
export function FieldIcon({ name }: { name: IconName }) {
  return <Icon name={name} className={styles.icon} />;
}
