import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import * as styles from './Status.css';
import { isLiveStatus, STATUS_LABEL, type StatusKey } from './status';

export { isLiveStatus, STATUS_LABEL, type StatusKey } from './status';

export interface StatusDotProps extends HTMLAttributes<HTMLSpanElement> {
  status: StatusKey;
  /** Pulso lento mientras trabaja. Con movimiento reducido queda quieto. */
  live?: boolean;
  ref?: Ref<HTMLSpanElement>;
}

/** El punto solo, para piezas que ya traen su palabra (chips, filas). Decorativo. */
export function StatusDot({ status, live = false, className, ...rest }: StatusDotProps) {
  const pulsing = isLiveStatus(status, live);
  return (
    <span
      {...rest}
      className={cx(styles.dot({ status, live: pulsing }), className)}
      data-status={status}
      data-live={pulsing ? '' : undefined}
      aria-hidden="true"
    />
  );
}

export interface StatusProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  status: StatusKey;
  live?: boolean;
  /** Sustituye la palabra por defecto del estado. */
  children?: ReactNode;
  ref?: Ref<HTMLSpanElement>;
}

/**
 * Estado de proceso: punto vivo más su palabra. «Listo» es un check neutro, sin color; «Error» es un icono rojo, como pide el contrato de color.
 *
 * @status alpha
 */
export function Status({ status, live = false, className, children, ...rest }: StatusProps) {
  return (
    <span {...rest} className={cx(styles.root, className)} data-status={status}>
      {status === 'done' && <Icon name="check" size="sm" className={styles.check} />}
      {status === 'error' && <Icon name="error" size="sm" className={styles.error} />}
      {status !== 'done' && status !== 'error' && <StatusDot status={status} live={live} />}
      {children ?? STATUS_LABEL[status]}
    </span>
  );
}
