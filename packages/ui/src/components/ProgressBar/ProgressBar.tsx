import type { ReactNode, Ref } from 'react';
import {
  Label,
  Meter as AriaMeter,
  ProgressBar as AriaProgressBar,
  type MeterProps as AriaMeterProps,
  type ProgressBarProps as AriaProgressBarProps,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import styles from './ProgressBar.module.css';

export type ProgressSize = 'sm' | 'md';
export type MeterTone = 'neutral' | 'attention' | 'danger';

export interface ProgressBarProps extends Omit<AriaProgressBarProps, 'className' | 'style' | 'children'> {
  /** Etiqueta visible. Sin ella, pasa `aria-label`. */
  label?: ReactNode;
  /** Muestra el valor formateado a la derecha de la etiqueta. */
  showValue?: boolean;
  /** Grosor de la pista. */
  size?: ProgressSize;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Avance de una operación. Sin `value` conocido, usa `isIndeterminate`: barrido lento.
 *
 * @status alpha
 */
export function ProgressBar({ label, showValue = false, size = 'md', className, ...rest }: ProgressBarProps) {
  return (
    <AriaProgressBar {...rest} className={cx(styles.root, className)} data-size={size}>
      {({ percentage, valueText, isIndeterminate }) => (
        <>
          {(label != null || showValue) && (
            <span className={styles.head}>
              {label != null && <Label className={styles.label}>{label}</Label>}
              {showValue && !isIndeterminate && <span className={styles.value}>{valueText}</span>}
            </span>
          )}
          <span className={styles.track}>
            <span
              className={styles.fill}
              data-indeterminate={isIndeterminate ? '' : undefined}
              style={isIndeterminate ? undefined : { width: `${percentage ?? 0}%` }}
            />
          </span>
        </>
      )}
    </AriaProgressBar>
  );
}

export interface MeterProps extends Omit<AriaMeterProps, 'className' | 'style' | 'children'> {
  /** Etiqueta visible. Sin ella, pasa `aria-label`. */
  label?: ReactNode;
  /** Muestra el valor formateado a la derecha de la etiqueta. */
  showValue?: boolean;
  size?: ProgressSize;
  /** Porcentaje a partir del cual el tramo pasa a `attention`. */
  attentionAt?: number;
  /** Porcentaje a partir del cual el tramo pasa a `danger`. */
  dangerAt?: number;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Medidor de uso de un recurso con tope (contexto, disco, cuota). Cambia de tono al pasar los umbrales.
 *
 * @status alpha
 */
export function Meter({ label, showValue = true, size = 'md', attentionAt = 75, dangerAt = 90, className, ...rest }: MeterProps) {
  return (
    <AriaMeter {...rest} className={cx(styles.root, className)} data-size={size}>
      {({ percentage, valueText }) => {
        const tone: MeterTone = percentage >= dangerAt ? 'danger' : percentage >= attentionAt ? 'attention' : 'neutral';
        return (
          <>
            {(label != null || showValue) && (
              <span className={styles.head}>
                {label != null && <Label className={styles.label}>{label}</Label>}
                {showValue && (
                  <span className={styles.value} data-tone={tone}>
                    {tone !== 'neutral' && <Icon name="warning" size="sm" />}
                    {valueText}
                  </span>
                )}
              </span>
            )}
            <span className={styles.track}>
              <span className={styles.fill} data-tone={tone} style={{ width: `${percentage}%` }} />
            </span>
          </>
        );
      }}
    </AriaMeter>
  );
}
