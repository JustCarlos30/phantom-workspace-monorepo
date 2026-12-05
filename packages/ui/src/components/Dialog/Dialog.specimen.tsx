/** Piezas de Dialog solo para stories, docs y especímenes de Foundations: no forman parte de la API pública. */
import type { HTMLAttributes, Ref } from 'react';
import { cx } from '../../internal/cx';
import type { DialogSize } from './Dialog';
import { content, fixed, windowFrame } from './Dialog.css';

export interface DialogSurfaceProps extends HTMLAttributes<HTMLDivElement> {
  size?: DialogSize;
  ref?: Ref<HTMLDivElement>;
}

/** La ventana sola, fija en la página y sin comportamiento: para especímenes y maquetas. */
export function DialogSurface({ size = 'md', className, children, ...rest }: DialogSurfaceProps) {
  return (
    <div {...rest} className={cx(windowFrame({ size }), fixed, className)} data-size={size}>
      <div className={content}>{children}</div>
    </div>
  );
}
