import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from '../cx';
import styles from './Kbd.module.css';

export type KbdSize = 'sm' | 'md';

export interface KbdProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** Teclas de un atajo, en orden: `['⌘', 'K']`. Cada una se pinta como una tecla. */
  keys?: readonly string[];
  /** Una sola tecla. Se ignora si hay `keys`. */
  children?: ReactNode;
  /** `sm` dentro de menús y tooltips; `md` en texto y ajustes. */
  size?: KbdSize;
  /** Atajo en palabras para el lector de pantalla («Comando K»). */
  label?: string;
  ref?: Ref<HTMLElement>;
}

/**
 * Tecla o atajo de teclado. Solo lo muestra; nunca lo captura.
 *
 * @status alpha
 */
export function Kbd({ keys, children, size = 'md', label, className, ...rest }: KbdProps) {
  const a11y = label ? { 'aria-label': label, role: 'img' } : {};
  if (keys) {
    return (
      <kbd {...rest} {...a11y} className={cx(styles.group, className)} data-size={size}>
        {keys.map((key, i) => <kbd key={`${key}-${i}`} className={styles.key}>{key}</kbd>)}
      </kbd>
    );
  }
  return <kbd {...rest} {...a11y} className={cx(styles.key, className)} data-size={size}>{children}</kbd>;
}
