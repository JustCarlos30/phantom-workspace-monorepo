import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { IconButton } from '../IconButton/IconButton';
import styles from './Notice.module.css';

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger';

const TONE_ICON: Record<NoticeTone, IconName> = {
  info: 'info',
  success: 'success',
  warning: 'warning',
  danger: 'error',
};

export interface NoticeProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  /** El tono solo colorea el icono; el fondo es siempre el elevado neutro. */
  tone?: NoticeTone;
  /** Qué pasa, en palabras. */
  title: ReactNode;
  /** Detalle: una o dos líneas. */
  children?: ReactNode;
  /** Sustituye el icono del tono. */
  icon?: IconName;
  /** Acciones (`Button` de tamaño `sm`), bajo el texto. */
  actions?: ReactNode;
  /** Si se pasa, el aviso lleva un botón de cerrar. */
  onDismiss?: () => void;
  /** Nombre accesible del botón de cerrar. */
  dismissLabel?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Aviso en línea, dentro del contenido: no flota. Color solo en el icono.
 *
 * @status alpha
 */
export function Notice({
  tone = 'info',
  title,
  children,
  icon,
  actions,
  onDismiss,
  dismissLabel = 'Cerrar aviso',
  className,
  ...rest
}: NoticeProps) {
  return (
    <div
      role={tone === 'warning' || tone === 'danger' ? 'alert' : 'status'}
      {...rest}
      className={cx(styles.root, className)}
      data-tone={tone}
      data-dismissible={onDismiss ? '' : undefined}
    >
      <span className={styles.icon}><Icon name={icon ?? TONE_ICON[tone]} size="lg" /></span>
      <div className={styles.body}>
        <div className={styles.copy}>
          <div className={styles.title}>{title}</div>
          {children != null && <div className={styles.text}>{children}</div>}
        </div>
        {actions != null && <div className={styles.actions}>{actions}</div>}
      </div>
      {onDismiss && (
        <IconButton className={styles.dismiss} icon="x" size="sm" aria-label={dismissLabel} onPress={onDismiss} />
      )}
    </div>
  );
}
