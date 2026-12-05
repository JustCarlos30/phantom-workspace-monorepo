import type { ReactNode, Ref } from 'react';
import { Checkbox as AriaCheckbox, type CheckboxProps as AriaCheckboxProps } from 'react-aria-components';
import { cx } from '../../internal/cx';
import { iconBox } from '../../internal/iconBox.css';
import { useLabelledParts } from '../Field/labelling';
import * as styles from './Checkbox.css';

/**
 * Trazos de la marca (los de `check` y `minus` del registro de iconos) con su propio grosor: la casilla es
 * pequeña y la marca necesita más peso que el trazo 1,5 de Icon, sin pisar a Icon desde fuera.
 */
const MARK = {
  check: 'M5 14L8.5 17.5L19 6.5',
  minus: 'M20 12L4 12',
} as const;

const markClass = cx(iconBox({ size: 'sm' }), styles.mark);

export interface CheckboxProps extends Omit<AriaCheckboxProps, 'className' | 'style' | 'children'> {
  /** Línea de apoyo bajo la etiqueta. Se anuncia como descripción, no como nombre. */
  description?: ReactNode;
  className?: string;
  /** Etiqueta visible. Sin ella, pasa `aria-label`. */
  children?: ReactNode;
  ref?: Ref<HTMLLabelElement>;
}

/**
 * Casilla: una elección que vale al guardar o que marca elementos de una lista.
 * Admite marcado, sin marcar e indeterminado (`isIndeterminate`).
 *
 * @status alpha
 */
export function Checkbox({ description, className, children, ...rest }: CheckboxProps) {
  const hasLabel = children != null;
  const { labelId, descriptionId, ...aria } = useLabelledParts({
    hasLabel,
    hasDescription: description != null,
    labelledBy: rest['aria-labelledby'],
    describedBy: rest['aria-describedby'],
  });

  return (
    <AriaCheckbox {...rest} {...aria} className={cx(styles.root, className)}>
      {({ isIndeterminate }) => (
        <>
          <span className={styles.slot}>
            <span className={styles.box}>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={markClass}>
                <path
                  d={isIndeterminate ? MARK.minus : MARK.check}
                  stroke="currentColor"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </span>
          {(hasLabel || description != null) && (
            <span className={styles.text}>
              {hasLabel && <span id={labelId} className={styles.label}>{children}</span>}
              {description != null && <span id={descriptionId} className={styles.description}>{description}</span>}
            </span>
          )}
        </>
      )}
    </AriaCheckbox>
  );
}
