import type { HTMLAttributes, ReactElement, ReactNode, Ref } from 'react';
import {
  Dialog as AriaDialog,
  DialogTrigger as AriaDialogTrigger,
  Heading,
  Modal,
  ModalOverlay,
  type ModalOverlayProps,
} from 'react-aria-components';
import { Button } from '../Button/Button';
import { cx } from '../../internal/cx';
import styles from './Dialog.module.css';

export type DialogSize = 'sm' | 'md';
export type DialogTone = 'default' | 'danger';

export interface DialogHeaderProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** Título: dice qué va a pasar, con el verbo de la acción. */
  title: ReactNode;
  /** Una frase que explica la consecuencia. */
  description?: ReactNode;
}

/** Cabecera: título y, debajo, la consecuencia en una frase. */
export function DialogHeader({ title, description, className, children, ...rest }: DialogHeaderProps) {
  return (
    <header {...rest} className={cx(styles.header, className)}>
      <Heading slot="title" level={2} className={styles.title}>{title}</Heading>
      {description != null && <p className={styles.description}>{description}</p>}
      {children}
    </header>
  );
}

/** Cuerpo: el contenido propio del diálogo (campos, lista, detalle). */
export function DialogBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={cx(styles.body, className)} />;
}

/** Pie: acciones a la derecha, la principal al final. */
export function DialogFooter({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return <footer {...rest} className={cx(styles.footer, className)} />;
}

export interface DialogProps extends Omit<ModalOverlayProps, 'className' | 'style' | 'children'> {
  /** El control que lo abre. Sin él, contrólalo con `isOpen` y `onOpenChange`. */
  trigger?: ReactElement;
  /** Atajo de `Dialog.Header`. */
  title?: ReactNode;
  description?: ReactNode;
  /** Atajo de `Dialog.Footer`: botones, o función que recibe `close`. */
  actions?: ReactNode | ((close: () => void) => ReactNode);
  size?: DialogSize;
  /** `alertdialog` cuando interrumpe para confirmar algo que no se puede deshacer. */
  role?: 'dialog' | 'alertdialog';
  /** Nombre accesible si no hay título. */
  'aria-label'?: string;
  /** Cuerpo, composición con `Dialog.Header`/`Body`/`Footer`, o función que recibe `close`. */
  children?: ReactNode | ((close: () => void) => ReactNode);
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Ventana modal: interrumpe para pedir una decisión o un dato. Flota sobre un velo.
 *
 * @status alpha
 */
export function Dialog({
  trigger,
  title,
  description,
  actions,
  size = 'md',
  role = 'dialog',
  'aria-label': ariaLabel,
  children,
  className,
  isOpen,
  defaultOpen,
  onOpenChange,
  isDismissable = true,
  ...rest
}: DialogProps) {
  const overlay = (open?: Pick<ModalOverlayProps, 'isOpen' | 'defaultOpen' | 'onOpenChange'>) => (
    <ModalOverlay {...rest} {...open} isDismissable={isDismissable} className={styles.overlay}>
      <Modal className={cx(styles.window, className)} data-size={size}>
        <AriaDialog role={role} aria-label={ariaLabel} className={styles.content}>
          {({ close }) => {
            const body = typeof children === 'function' ? children(close) : children;
            const hasShorthand = title != null || actions != null;
            return (
              <>
                {title != null && <DialogHeader title={title} description={description} />}
                {body != null && body !== false && (hasShorthand ? <DialogBody>{body}</DialogBody> : body)}
                {actions != null && <DialogFooter>{typeof actions === 'function' ? actions(close) : actions}</DialogFooter>}
              </>
            );
          }}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );

  if (!trigger) return overlay({ isOpen, defaultOpen, onOpenChange });

  return (
    <AriaDialogTrigger isOpen={isOpen} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      {trigger}
      {overlay()}
    </AriaDialogTrigger>
  );
}

Dialog.Header = DialogHeader;
Dialog.Body = DialogBody;
Dialog.Footer = DialogFooter;

export interface ConfirmDialogProps extends Omit<DialogProps, 'actions' | 'children' | 'role' | 'title'> {
  title: ReactNode;
  /** `danger`: la confirmación destruye algo. El rojo va solo en el botón. */
  tone?: DialogTone;
  /** El verbo de la acción: «Eliminar worktree», no «Aceptar». */
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
  /** Detalle opcional entre la cabecera y las acciones (qué se pierde, qué se conserva). */
  children?: ReactNode;
}

/**
 * Confirmación: una pregunta, cancelar y el verbo de la acción. Con `tone="danger"`, el botón va en rojo.
 *
 * @status alpha
 */
export function ConfirmDialog({
  tone = 'default',
  size = 'sm',
  confirmLabel,
  cancelLabel = 'Cancelar',
  onConfirm,
  onCancel,
  children,
  ...rest
}: ConfirmDialogProps) {
  return (
    <Dialog
      {...rest}
      size={size}
      role="alertdialog"
      actions={(close) => (
        <>
          {/* Lo destructivo no se confirma por accidente: el foco inicial va a cancelar. */}
          <Button variant="ghost" autoFocus={tone === 'danger'} onPress={() => { onCancel?.(); close(); }}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            autoFocus={tone !== 'danger'}
            onPress={() => { onConfirm?.(); close(); }}
          >
            {confirmLabel}
          </Button>
        </>
      )}
    >
      {children}
    </Dialog>
  );
}

export interface DialogSurfaceProps extends HTMLAttributes<HTMLDivElement> {
  size?: DialogSize;
  ref?: Ref<HTMLDivElement>;
}

/** La ventana sola, fija en la página y sin comportamiento: para especímenes y maquetas. */
export function DialogSurface({ size = 'md', className, children, ...rest }: DialogSurfaceProps) {
  return (
    <div {...rest} className={cx(styles.window, styles.fixed, className)} data-size={size}>
      <div className={styles.content}>{children}</div>
    </div>
  );
}
