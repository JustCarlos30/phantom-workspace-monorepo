import type { HTMLAttributes, ReactElement, ReactNode, Ref } from 'react';
import {
  Keyboard,
  Tooltip as AriaTooltip,
  type TooltipProps as AriaTooltipProps,
  TooltipTrigger,
  type TooltipTriggerComponentProps,
} from 'react-aria-components';
import { cx } from '../cx';
import { FLOAT_OFFSET } from '../Popover/Popover';
import styles from './Tooltip.module.css';

function Content({ content, shortcut }: { content: ReactNode; shortcut?: string }) {
  return (
    <>
      <span className={styles.text}>{content}</span>
      {shortcut && <Keyboard className={styles.shortcut}>{shortcut}</Keyboard>}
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
      {/* Oscuro en los dos temas: fija el tema local para que tinta y borde salgan del oscuro. */}
      <AriaTooltip {...rest} placement={placement} offset={offset} className={cx(styles.root, className)} data-theme="dark">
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
