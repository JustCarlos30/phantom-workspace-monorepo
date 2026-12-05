import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { graphicLabel } from '../../internal/a11y';
import { cx } from '../../internal/cx';
import * as styles from './Kbd.css';

export type KbdSize = NonNullable<styles.KbdVariants['size']>;
export type KbdVariant = NonNullable<styles.KbdVariants['variant']>;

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
  // Con `label` es una imagen con nombre; sin él, el texto de las teclas se lee tal cual (no se oculta).
  const a11y = label ? graphicLabel(label) : null;
  const key = styles.key({ size, variant });
  if (keys) {
    return (
      <kbd {...rest} {...a11y} className={cx(styles.group({ size }), className)} data-size={size} data-variant={variant}>
        {keys.map((k, i) => <kbd key={`${k}-${i}`} className={key}>{k}</kbd>)}
      </kbd>
    );
  }
  return <kbd {...rest} {...a11y} className={cx(key, className)} data-size={size} data-variant={variant}>{children}</kbd>;
}
