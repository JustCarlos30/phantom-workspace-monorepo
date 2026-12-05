import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { IconButton } from '../IconButton/IconButton';
import * as styles from './Notice.css';

export type NoticeTone = NonNullable<styles.NoticeVariants['tone']>;

/** Icono de cada tono. Lo comparten Notice y Toast. */
export const TONE_ICON: Record<NoticeTone, IconName> = {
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
  /**
   * Interrumpe al lector de pantalla (`role="alert"`). Solo para un aviso que aparece por algo que
   * acaba de pasar y exige atención; un aviso que ya está en la página al cargar no lo lleva.
   */
  urgent?: boolean;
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
  urgent = false,
  onDismiss,
  dismissLabel = 'Cerrar aviso',
  className,
  ...rest
}: NoticeProps) {
  return (
    <div
      role={urgent ? 'alert' : undefined}
      {...rest}
      className={cx(styles.notice({ tone }), className)}
      data-tone={tone}
      data-dismissible={onDismiss ? '' : undefined}
    >
      <span className={styles.iconSlot}><Icon name={icon ?? TONE_ICON[tone]} size="lg" /></span>
      <div className={styles.body}>
        <div className={styles.copy}>
          <div className={styles.title}>{title}</div>
          {children != null && <div className={styles.text}>{children}</div>}
        </div>
        {actions != null && <div className={styles.actions}>{actions}</div>}
      </div>
      {onDismiss && (
        <span className={styles.dismiss}>
          <IconButton icon="x" size="xs" aria-label={dismissLabel} onPress={onDismiss} />
        </span>
      )}
    </div>
  );
}
