import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from '../../internal/cx';
import styles from './Kbd.module.css';

export type KbdSize = 'sm' | 'md';
export type KbdVariant = 'key' | 'plain';

export interface KbdProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** Teclas de un atajo, en orden: `['⌘', 'K']`. Cada una se pinta como una tecla. */
  keys?: readonly string[];
  /** Una sola tecla. Se ignora si hay `keys`. */
  children?: ReactNode;
  /** `sm` dentro de menús y tooltips; `md` en texto y ajustes. */
  size?: KbdSize;
  /** `key` pinta cada tecla con relieve; `plain` deja solo el texto, para menús, tooltips y campos. */
  variant?: KbdVariant;
  /** Atajo en palabras para el lector de pantalla («Comando K»). */
  label?: string;
  ref?: Ref<HTMLElement>;
}

/**
 * Tecla o atajo de teclado. Solo lo muestra; nunca lo captura.
 *
 * @status alpha
 */
export function Kbd({ keys, children, size = 'md', variant = 'key', label, className, ...rest }: KbdProps) {
  const a11y = label ? { 'aria-label': label, role: 'img' } : {};
  if (keys) {
    return (
      <kbd {...rest} {...a11y} className={cx(styles.group, className)} data-size={size} data-variant={variant}>
        {keys.map((key, i) => <kbd key={`${key}-${i}`} className={styles.key}>{key}</kbd>)}
      </kbd>
    );
  }
  return <kbd {...rest} {...a11y} className={cx(styles.key, className)} data-size={size} data-variant={variant}>{children}</kbd>;
}
