/** Piezas de Tooltip solo para stories, docs y especímenes de Foundations: no forman parte de la API pública. */
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from '../../internal/cx';
import { TooltipContent } from './Tooltip';
import { tooltip } from './Tooltip.css';

export interface TooltipBubbleProps extends Omit<HTMLAttributes<HTMLDivElement>, 'content'> {
  content: ReactNode;
  shortcut?: string;
  ref?: Ref<HTMLDivElement>;
}

/** La misma etiqueta, fija en la página y sin comportamiento: para especímenes y maquetas. */
export function TooltipBubble({ content, shortcut, className, ...rest }: TooltipBubbleProps) {
  return (
    <div {...rest} className={cx(tooltip(), className)} data-theme="dark">
      <TooltipContent content={content} shortcut={shortcut} />
    </div>
  );
}
