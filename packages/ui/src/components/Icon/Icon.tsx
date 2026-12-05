import { createElement, memo, type ReactElement, type Ref, type SVGProps } from 'react';
import { graphicLabel } from '../../internal/a11y';
import { cx } from '../../internal/cx';
import { iconBox, type IconBoxVariants } from '../../internal/iconBox.css';
import { FILLED_ICONS, ICONS, type IconName } from './icons';

export type IconSize = NonNullable<IconBoxVariants['size']>;

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name' | 'children' | 'ref'> {
  /** Nombre del icono en el registro del sistema. */
  name: IconName;
  /** 14, 16 o 20 px (`--ph-size-icon-*`). */
  size?: IconSize;
  /** Nombre accesible. Sin él, el icono es decorativo y se oculta al lector de pantalla. */
  label?: string;
  ref?: Ref<SVGSVGElement>;
}

/** Hijos del SVG de cada icono, creados una vez: React no vuelve a recorrerlos. */
const paths = new Map<IconName, ReactElement[]>();
function pathsOf(name: IconName): ReactElement[] {
  let cached = paths.get(name);
  if (!cached) {
    const filled = FILLED_ICONS.has(name);
    cached = ICONS[name].map(([tag, attrs], i) =>
      createElement(tag, { ...attrs, key: i, ...(filled ? null : { strokeWidth: 1.5 }) }),
    );
    paths.set(name, cached);
  }
  return cached;
}

/**
 * Icono Hugeicons de trazo 1,5, o la marca rellena de un agente (`claude`, `codex`, `opencode`).
 * Hereda el color del texto. Es el componente más montado: memo y paths cacheados por nombre.
 *
 * @status beta
 */
export const Icon = memo(function Icon({ name, size = 'md', label, className, ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      {...rest}
      {...graphicLabel(label)}
      className={cx(iconBox({ size }), className)}
      data-size={size}
    >
      {pathsOf(name)}
    </svg>
  );
});
