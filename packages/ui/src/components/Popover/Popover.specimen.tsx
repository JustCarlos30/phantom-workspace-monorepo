/** Piezas de Popover solo para stories, docs y especímenes de Foundations: no forman parte de la API pública. */
import type { HTMLAttributes, Ref } from 'react';
import { DialogTrigger } from 'react-aria-components';
import { cx } from '../../internal/cx';
import { body, fixed, surface } from './Popover.css';

/** Para componer a mano: `<PopoverTrigger><Button/><Popover>…</Popover></PopoverTrigger>`. */
export const PopoverTrigger = DialogTrigger;

export interface PopoverSurfaceProps extends HTMLAttributes<HTMLDivElement> {
  /** Con el relleno de contenido del popover. Sin él, queda la superficie desnuda (listas, menús). */
  padded?: boolean;
  ref?: Ref<HTMLDivElement>;
}

/** La misma superficie, fija en la página y sin comportamiento: para especímenes y maquetas. */
export function PopoverSurface({ padded = false, className, children, ...rest }: PopoverSurfaceProps) {
  return (
    <div {...rest} className={cx(surface, fixed, className)}>
      {padded ? <div className={body}>{children}</div> : children}
    </div>
  );
}
