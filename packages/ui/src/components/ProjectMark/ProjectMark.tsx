import type { HTMLAttributes, Ref } from 'react';
import { cx } from '../../internal/cx';
import { Icon } from '../Icon/Icon';
import styles from './ProjectMark.module.css';

/** Color del proyecto: uno de los ocho tonos de sistema. */
export type ProjectMarkTone = 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'yellow' | 'green' | 'cyan';
/** `sm` 16 px; `md` 20 px. */
export type ProjectMarkSize = 'sm' | 'md';

export interface ProjectMarkProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  tone: ProjectMarkTone;
  size?: ProjectMarkSize;
  /** Nombre accesible. Sin él, la marca es decorativa: el nombre del proyecto ya va escrito al lado. */
  label?: string;
  ref?: Ref<HTMLSpanElement>;
}

/**
 * Marca de un proyecto o repositorio: una carpeta en el color del proyecto. Es identidad, no estado; por
 * eso nunca es un punto, que en el sistema significa estado. Va siempre junto al nombre.
 *
 * @status alpha
 */
export function ProjectMark({ tone, size = 'md', label, className, ...rest }: ProjectMarkProps) {
  return (
    <span
      {...rest}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      className={cx(styles.root, className)}
      data-size={size}
      data-tone={tone}
    >
      <Icon name="folder" size={size === 'sm' ? 'md' : 'lg'} />
    </span>
  );
}
