import { useId, type ReactNode, type Ref } from 'react';
import { Checkbox as AriaCheckbox, type CheckboxProps as AriaCheckboxProps } from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import styles from './Checkbox.module.css';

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
  const id = useId();
  const hasLabel = children != null;
  const labelId = hasLabel ? `${id}-label` : undefined;
  const descriptionId = description != null ? `${id}-description` : undefined;
  const describedBy = [rest['aria-describedby'], descriptionId].filter(Boolean).join(' ') || undefined;

  return (
    <AriaCheckbox
      {...rest}
      className={cx(styles.root, className)}
      aria-labelledby={rest['aria-labelledby'] ?? (descriptionId ? labelId : undefined)}
      aria-describedby={describedBy}
    >
      {({ isIndeterminate }) => (
        <>
          <span className={styles.slot}>
            <span className={styles.box}>
              <Icon name={isIndeterminate ? 'minus' : 'check'} size="sm" className={styles.mark} />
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
