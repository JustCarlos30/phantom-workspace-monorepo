import type { ReactElement, ReactNode, Ref } from 'react';
import {
  Dialog as AriaDialog,
  DialogTrigger,
  Popover as AriaPopover,
  type PopoverProps as AriaPopoverProps,
} from 'react-aria-components';
import { cx } from '../../internal/cx';
import { body, surface } from './Popover.css';

/**
 * Distancia, en px, a la que nace lo flotante de su origen. Es el valor de `--ph-float-offset`
 * (tokens/material.ts) repetido como número, porque React Aria coloca lo flotante con `offset` numérico.
 * Si cambia el token, cambia aquí.
 */
export const FLOAT_OFFSET = 6;

export interface PopoverPanelProps extends Omit<AriaPopoverProps, 'className' | 'style' | 'children'> {
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
}

/**
 * La superficie flotante sola: vidrio, sombra larga y entrada desde el origen.
 * Es la base de `Menu` y `Select`; dentro va una lista o un diálogo propio.
 */
export function PopoverPanel({ className, offset = FLOAT_OFFSET, placement = 'bottom start', ...rest }: PopoverPanelProps) {
  // Se pinta en un portal, fuera del ámbito de quien lo abre: declara su propia hoja para que hover,
  // pulsado y selección sean translúcidos sobre el vidrio y no un relleno opaco.
  return <AriaPopover {...rest} offset={offset} placement={placement} className={cx(surface, className)} data-sheet="" />;
}

export interface PopoverProps extends Omit<PopoverPanelProps, 'children' | 'trigger'> {
  /** El control que lo abre. Sin él, compón con `DialogTrigger` de React Aria o controla con `triggerRef` + `isOpen`. */
  trigger?: ReactElement;
  /** Contenido, o función que recibe `close` para cerrarlo desde dentro. */
  children?: ReactNode | ((close: () => void) => ReactNode);
  /** Nombre accesible del contenido cuando no hay un título visible. */
  'aria-label'?: string;
}

/**
 * Panel flotante anclado a un control: detalle o ajustes breves sin salir del contexto.
 *
 * @status alpha
 */
export function Popover({ trigger, children, isOpen, defaultOpen, onOpenChange, 'aria-label': ariaLabel, ...rest }: PopoverProps) {
  const panel = (open?: Pick<PopoverPanelProps, 'isOpen' | 'defaultOpen' | 'onOpenChange'>) => (
    <PopoverPanel {...rest} {...open}>
      <AriaDialog className={body} aria-label={ariaLabel}>
        {({ close }) => (typeof children === 'function' ? children(close) : children)}
      </AriaDialog>
    </PopoverPanel>
  );

  if (!trigger) return panel({ isOpen, defaultOpen, onOpenChange });

  return (
    <DialogTrigger isOpen={isOpen} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      {trigger}
      {panel()}
    </DialogTrigger>
  );
}
