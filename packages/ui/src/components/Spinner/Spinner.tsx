import { cx } from '../../internal/cx';
import styles from './Spinner.module.css';

export interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  /** Nombre accesible. Sin él, el giro es decorativo: la palabra de al lado dice el estado. */
  label?: string;
  className?: string;
}

/**
 * Giro lento de actividad en curso. Con movimiento reducido queda quieto.
 *
 * @status alpha
 */
export function Spinner({ size = 'md', label, className }: SpinnerProps) {
  return (
    <svg
      className={cx(styles.root, className)}
      data-size={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <circle className={styles.track} cx="8" cy="8" r="6.25" />
      <path d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25" />
    </svg>
  );
}
