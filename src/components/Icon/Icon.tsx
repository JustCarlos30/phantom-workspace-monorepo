import { HugeiconsIcon } from '@hugeicons/react';
import { cx } from '../cx';
import { FILLED_ICONS, ICONS, type IconName } from './icons';
import styles from './Icon.module.css';

export type IconSize = 'sm' | 'md' | 'lg';

export interface IconProps {
  /** Nombre del icono en el registro del sistema. */
  name: IconName;
  /** 14, 16 o 20 px. */
  size?: IconSize;
  /** Nombre accesible. Sin él, el icono es decorativo y se oculta al lector de pantalla. */
  label?: string;
  className?: string;
}

const PX: Record<IconSize, number> = { sm: 14, md: 16, lg: 20 };

/**
 * Icono Hugeicons de trazo 1,5, o la marca rellena de un agente (`claude`, `codex`, `opencode`). Hereda el color del texto.
 *
 * @status alpha
 */
export function Icon({ name, size = 'md', label, className }: IconProps) {
  return (
    <HugeiconsIcon
      icon={ICONS[name]}
      size={PX[size]}
      strokeWidth={FILLED_ICONS.has(name) ? undefined : 1.5}
      color="currentColor"
      className={cx(styles.root, className)}
      data-size={size}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    />
  );
}
