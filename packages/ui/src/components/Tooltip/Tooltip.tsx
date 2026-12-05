import type { HTMLAttributes, ReactElement, ReactNode, Ref } from 'react';
import {
  Tooltip as AriaTooltip,
  type TooltipProps as AriaTooltipProps,
  TooltipTrigger,
  type TooltipTriggerComponentProps,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { Kbd } from '../Kbd/Kbd';
import { FLOAT_OFFSET } from '../Popover/Popover';
import styles from './Tooltip.module.css';

/* React Aria fija un z-index en línea al colocar lo flotante; el del sistema entra por la misma vía. */
const STACK = { zIndex: 'var(--ph-z-tooltip)' };

function Content({ content, shortcut }: { content: ReactNode; shortcut?: string }) {
  return (
    <>
      <span className={styles.text}>{content}</span>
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
  tone?: 'neutral' | 'titi';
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
  delay = 600,
  closeDelay = 100,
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
      <AriaTooltip {...rest} placement={placement} offset={offset} className={cx(styles.root, className)} style={STACK} data-theme="dark" data-satin={tone}>
        <Content content={content} shortcut={shortcut} />
      </AriaTooltip>
    </TooltipTrigger>
  );
}

export interface TooltipBubbleProps extends Omit<HTMLAttributes<HTMLDivElement>, 'content'> {
  content: ReactNode;
  shortcut?: string;
  ref?: Ref<HTMLDivElement>;
}

/** La misma etiqueta, fija en la página y sin comportamiento: para especímenes y maquetas. */
export function TooltipBubble({ content, shortcut, className, ...rest }: TooltipBubbleProps) {
  return (
    <div {...rest} className={cx(styles.root, className)} data-theme="dark">
      <Content content={content} shortcut={shortcut} />
    </div>
  );
}
