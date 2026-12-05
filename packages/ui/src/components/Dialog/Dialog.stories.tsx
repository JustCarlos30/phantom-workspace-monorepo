import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../Button/Button';
import { Backdrop } from '../docs/Specimen';
import { ConfirmDialog, Dialog } from './Dialog';
import { DialogSurface } from './Dialog.specimen';
import { NewSessionFields } from './Dialog.docs';

const meta = {
  title: 'Components/Dialog',
  component: Dialog,
  tags: ['!autodocs'],
  args: {
    size: 'md',
    isDismissable: true,
    title: 'Nueva sesión',
    description: 'Crea un worktree y arranca un agente en él.',
    trigger: <Button variant="glass" shape="pill" icon="plus">Nueva sesión</Button>,
    children: <NewSessionFields />,
    actions: (close: () => void) => (
      <>
        <Button variant="ghost" onPress={close}>Cancelar</Button>
        <Button variant="primary" icon="plus" onPress={close}>Crear sesión</Button>
      </>
    ),
  },
  argTypes: {
    size: { control: 'inline-radio', options: ['sm', 'md'] },
    trigger: { control: false },
    children: { control: false },
    actions: { control: false },
  },
  decorators: [(Story) => <Backdrop><Story /></Backdrop>],
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { size: 'sm', children: undefined } };
export const Open: Story = { args: { defaultOpen: true } };
export const Small: Story = { args: { size: 'sm', children: undefined } };

export const Composition: Story = {
  args: { title: undefined, description: undefined, actions: undefined },
  render: (args) => (
    <Dialog {...args} aria-label="Nueva sesión">
      {(close) => (
        <>
          <Dialog.Header title="Nueva sesión" description="Crea un worktree y arranca un agente en él." />
          <Dialog.Body><NewSessionFields /></Dialog.Body>
          <Dialog.Footer>
            <Button variant="ghost" onPress={close}>Cancelar</Button>
            <Button variant="primary" icon="plus" onPress={close}>Crear sesión</Button>
          </Dialog.Footer>
        </>
      )}
    </Dialog>
  ),
};

export const Confirm: Story = {
  render: () => (
    <ConfirmDialog
      trigger={<Button variant="glass" shape="pill" icon="external">Publicar rama</Button>}
      title="¿Publicar feat/colas-nats en origin?"
      description="Sube 3 commits. Podrás abrir la solicitud de cambios después."
      confirmLabel="Publicar rama"
    />
  ),
};

export const Danger: Story = {
  render: () => (
    <ConfirmDialog
      tone="danger"
      trigger={<Button variant="glass" shape="pill" icon="trash">Eliminar worktree</Button>}
      title="¿Eliminar el worktree api-gateway?"
      description="Se borran la carpeta y los 6 archivos con cambios sin confirmar. La rama feat/colas-nats se conserva."
      confirmLabel="Eliminar worktree"
    />
  ),
};

export const Controlled: Story = {
  args: { trigger: undefined },
  render: (args) => {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button variant="glass" shape="pill" onPress={() => setOpen(true)}>Abrir desde fuera</Button>
        <Dialog {...args} isOpen={open} onOpenChange={setOpen} />
      </>
    );
  },
};

export const NotDismissable: Story = { args: { isDismissable: false, isKeyboardDismissDisabled: true } };

export const Matrix: Story = {
  render: () => (
    <>
      <DialogSurface size="sm">
        <Dialog.Header title="¿Eliminar el worktree api-gateway?" description="Se borran la carpeta y los cambios sin confirmar." />
        <Dialog.Footer>
          <Button variant="ghost">Cancelar</Button>
          <Button variant="danger">Eliminar worktree</Button>
        </Dialog.Footer>
      </DialogSurface>
      <DialogSurface size="md">
        <Dialog.Header title="Nueva sesión" description="Crea un worktree y arranca un agente en él." />
        <Dialog.Body><NewSessionFields /></Dialog.Body>
        <Dialog.Footer>
          <Button variant="ghost">Cancelar</Button>
          <Button variant="primary">Crear sesión</Button>
        </Dialog.Footer>
      </DialogSurface>
    </>
  ),
};
