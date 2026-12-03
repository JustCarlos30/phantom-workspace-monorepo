import { useState, type HTMLAttributes, type Ref } from 'react';
import { cx } from '../cx';
import { Icon } from '../Icon/Icon';
import styles from './ProjectMark.module.css';

/** Color del proyecto: uno de los ocho tonos de sistema. */
export type ProjectMarkTone = 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'yellow' | 'green' | 'cyan';
/**
 * `monogram`: cuadro del color del proyecto con sus iniciales (por defecto).
 * `folder`: carpeta en el color del proyecto.
 * `avatar`: imagen del repositorio (`src`); sin ella o si falla, monograma.
 */
export type ProjectMarkVariant = 'monogram' | 'folder' | 'avatar';
/** `sm` 16 px con una letra; `md` 20 px con dos. */
export type ProjectMarkSize = 'sm' | 'md';

export interface ProjectMarkProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** Nombre del proyecto o repositorio: de él salen las iniciales. */
  name: string;
  tone: ProjectMarkTone;
  variant?: ProjectMarkVariant;
  size?: ProjectMarkSize;
  /** Iniciales propias; por defecto, `projectInitials(name)`. */
  initials?: string;
  /** Imagen del repositorio para `avatar`. */
  src?: string;
  /** Nombre accesible. Sin él, la marca es decorativa: el nombre ya va escrito al lado. */
  label?: string;
  ref?: Ref<HTMLSpanElement>;
}

/** Primera letra de la primera y de la última palabra: `phantom-workspace` → PW, `phantom_workspace_refactor` → PR. */
export function projectInitials(name: string) {
  const words = name.split(/[\s\-_./]+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0]!;
  const last = words.length > 1 ? words[words.length - 1]! : first.slice(1);
  return `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase();
}

/**
 * Marca de un proyecto o repositorio. Es identidad, no estado: un cuadro (nunca un punto, que en el
 * sistema significa estado) con el color del proyecto y algo que se lee sin color, sus iniciales.
 *
 * @status alpha
 */
export function ProjectMark({ name, tone, variant = 'monogram', size = 'md', initials, src, label, className, ...rest }: ProjectMarkProps) {
  const [broken, setBroken] = useState<string | undefined>();
  const shown = variant === 'avatar' && (!src || broken === src) ? 'monogram' : variant;
  const letters = (initials ?? projectInitials(name)).slice(0, size === 'sm' ? 1 : 2);
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };

  return (
    <span {...rest} {...a11y} className={cx(styles.root, className)} data-variant={shown} data-size={size} data-tone={tone}>
      {shown === 'monogram' && letters}
      {shown === 'folder' && <Icon name="folder" size={size === 'sm' ? 'md' : 'lg'} />}
      {shown === 'avatar' && <img className={styles.image} src={src} alt="" onError={() => setBroken(src)} />}
    </span>
  );
}
