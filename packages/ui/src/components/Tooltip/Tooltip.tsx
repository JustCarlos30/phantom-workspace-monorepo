import type { ReactElement, ReactNode, Ref } from 'react';
import {
  Tooltip as AriaTooltip,
  type TooltipProps as AriaTooltipProps,
  TooltipTrigger,
  type TooltipTriggerComponentProps,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Kbd } from '../Kbd/Kbd';
import { FLOAT_OFFSET } from '../Popover/Popover';
import { text, tooltip, type TooltipVariants } from './Tooltip.css';

export type TooltipTone = NonNullable<TooltipVariants['tone']>;

/** Espera antes de abrir, en ms: lo justo para no saltar al cruzar la barra con el cursor. */
export const TOOLTIP_DELAY = 600;
/** Espera antes de cerrar, en ms: deja pasar de un control al vecino sin parpadeo. */
export const TOOLTIP_CLOSE_DELAY = 100;

/* React Aria fija un z-index en línea al colocar lo flotante; el del sistema entra por la misma vía. */
const STACK = { zIndex: 'var(--ph-z-tooltip)' };

/** Texto y atajo. Lo comparten el tooltip y su espécimen fijo. */
export function TooltipContent({ content, shortcut }: { content: ReactNode; shortcut?: string }) {
  return (
    <>
      <span className={text}>{content}</span>
      {shortcut && <Kbd variant="plain" size="sm">{shortcut}</Kbd>}
    </>
  );
}

export interface TooltipProps
  extends Omit<AriaTooltipProps, 'className' | 'style' | 'children' | 'isOpen' | 'defaultOpen' | 'onOpenChange'>,
    Pick<TooltipTriggerComponentProps, 'isOpen' | 'defaultOpen' | 'onOpenChange' | 'isDisabled' | 'delay' | 'closeDelay' | 'trigger'> {
  /** El texto: una frase corta que nombra el control o completa lo que no cabe. */
  content: ReactNode;
  /** Atajo de teclado, a la derecha del texto. */
  shortcut?: string;
  /** Tono del material: neutro, o el índigo de Titi cuando nombra un control de Phantom. */
  tone?: TooltipTone;
  /** El control al que acompaña. Debe poder recibir foco (`Button`, `IconButton`…). */
  children: ReactElement;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Etiqueta flotante que nombra un control al pasar el cursor o al enfocarlo con teclado.
 *
 * @status alpha
 */
export function Tooltip({
  content,
  shortcut,
  tone = 'neutral',
  children,
  className,
  placement = 'top',
  offset = FLOAT_OFFSET,
  delay = TOOLTIP_DELAY,
  closeDelay = TOOLTIP_CLOSE_DELAY,
  isOpen,
  defaultOpen,
  onOpenChange,
  isDisabled,
  trigger,
  ...rest
}: TooltipProps) {
  return (
    <TooltipTrigger
      delay={delay}
      closeDelay={closeDelay}
      isOpen={isOpen}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      isDisabled={isDisabled}
      trigger={trigger}
    >
      {children}
      {/* Oscuro en los dos temas: el fondo es `--ph-tooltip-bg` y el tema local hace que tinta y borde salgan del oscuro. */}
      <AriaTooltip {...rest} placement={placement} offset={offset} className={cx(tooltip({ tone }), className)} style={STACK} data-theme="dark" data-satin={tone}>
        <TooltipContent content={content} shortcut={shortcut} />
      </AriaTooltip>
    </TooltipTrigger>
  );
}
