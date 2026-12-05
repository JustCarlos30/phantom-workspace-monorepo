import type { ReactNode, Ref } from 'react';
import { Switch as AriaSwitch, type SwitchProps as AriaSwitchProps } from 'react-aria-components';
import { cx } from '../../internal/cx';
import styles from './Switch.module.css';

export interface SwitchProps extends Omit<AriaSwitchProps, 'className' | 'style' | 'children'> {
  className?: string;
  /** Etiqueta visible. Sin ella, pasa `aria-label`. */
  children?: ReactNode;
  ref?: Ref<HTMLLabelElement>;
}

/**
 * Interruptor: activa o desactiva algo con efecto inmediato.
 *
 * @status alpha
 */
export function Switch({ className, children, ...rest }: SwitchProps) {
  return (
    <AriaSwitch {...rest} className={cx(styles.root, className)}>
      <span className={styles.track}>
        <span className={styles.thumb} />
      </span>
      {children != null && <span className={styles.label}>{children}</span>}
    </AriaSwitch>
  );
}
