import type { ReactNode, Ref } from 'react';
import {
  Label,
  Radio as AriaRadio,
  RadioGroup as AriaRadioGroup,
  Text,
  type RadioGroupProps as AriaRadioGroupProps,
  type RadioProps as AriaRadioProps,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { useLabelledParts } from '../Field/labelling';
import * as styles from './RadioGroup.css';

export type RadioGroupOrientation = 'vertical' | 'horizontal';

export interface RadioGroupProps extends Omit<AriaRadioGroupProps, 'className' | 'style' | 'children' | 'orientation'> {
  /** Etiqueta visible del grupo. Sin ella, pasa `aria-label`. */
  label?: ReactNode;
  /** Línea de apoyo del grupo, bajo la etiqueta. */
  description?: ReactNode;
  /** `vertical`: una opción por fila. `horizontal`: en línea, para dos o tres opciones cortas. */
  orientation?: RadioGroupOrientation;
  className?: string;
  /** Las opciones: elementos `Radio`. */
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Grupo de radio: una sola elección entre opciones que se excluyen y conviene ver todas a la vez.
 *
 * @status alpha
 */
export function RadioGroup({ label, description, orientation = 'vertical', className, children, ...rest }: RadioGroupProps) {
  return (
    <AriaRadioGroup {...rest} orientation={orientation} className={cx(styles.root, className)}>
      {(label != null || description != null) && (
        <span className={styles.header}>
          {label != null && <Label className={styles.legend}>{label}</Label>}
          {description != null && <Text slot="description" className={styles.description}>{description}</Text>}
        </span>
      )}
      <div className={styles.options}>{children}</div>
    </AriaRadioGroup>
  );
}

export interface RadioProps extends Omit<AriaRadioProps, 'className' | 'style' | 'children'> {
  /** Línea de apoyo bajo la etiqueta de la opción. */
  description?: ReactNode;
  className?: string;
  /** Etiqueta visible de la opción. */
  children?: ReactNode;
  ref?: Ref<HTMLLabelElement>;
}

/**
 * Una opción de `RadioGroup`.
 *
 * @status alpha
 */
export function Radio({ description, className, children, ...rest }: RadioProps) {
  const { labelId, descriptionId, ...aria } = useLabelledParts({
    hasLabel: true,
    hasDescription: description != null,
    labelledBy: rest['aria-labelledby'],
    describedBy: rest['aria-describedby'],
  });

  return (
    <AriaRadio {...rest} {...aria} className={cx(styles.radio, className)}>
      <span className={styles.slot}>
        <span className={styles.circle}>
          <span className={styles.dot} />
        </span>
      </span>
      <span className={styles.text}>
        <span id={labelId} className={styles.label}>{children}</span>
        {description != null && <span id={descriptionId} className={styles.description}>{description}</span>}
      </span>
    </AriaRadio>
  );
}
