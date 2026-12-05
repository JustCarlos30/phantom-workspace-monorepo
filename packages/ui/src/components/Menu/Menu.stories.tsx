import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../Button/Button';
import { Backdrop } from '../docs/Specimen';
import { PopoverSurface } from '../Popover/Popover.specimen';
import { Menu } from './Menu';
import { SESSION_ITEMS } from './Menu.docs';

const PLACEMENTS = ['bottom start', 'bottom', 'bottom end', 'top start', 'top end', 'right top', 'left top'] as const;

const meta = {
  title: 'Components/Menu',
  component: Menu,
  tags: ['!autodocs'],
  args: {
    'aria-label': 'Acciones de la sesión',
    placement: 'bottom start',
    selectionMode: 'none',
    trigger: <Button variant="glass" shape="pill" iconEnd="chevron-down">api-gateway</Button>,
    items: SESSION_ITEMS,
  },
  argTypes: {
    placement: { control: 'select', options: PLACEMENTS },
    selectionMode: { control: 'inline-radio', options: ['none', 'single', 'multiple'] },
    trigger: { control: false },
    onAction: { action: 'onAction' },
  },
  decorators: [(Story) => <Backdrop><Story /></Backdrop>],
} satisfies Meta<typeof Menu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { placement: 'bottom end' } };
export const Open: Story = { args: { defaultOpen: true } };

export const SingleSelection: Story = {
  args: {
    'aria-label': 'Ordenar sesiones',
    trigger: <Button variant="glass" shape="pill" iconEnd="chevron-down">Ordenar</Button>,
    selectionMode: 'single',
    defaultSelectedKeys: ['recent'],
    items: [
      { id: 'recent', label: 'Actividad reciente' },
      { id: 'name', label: 'Nombre' },
      { id: 'branch', label: 'Rama' },
    ],
  },
};

export const DisabledItems: Story = { args: { disabledKeys: ['terminal', 'copy'] } };

export const Composition: Story = {
  args: { items: undefined },
  render: (args) => (
    <Menu {...args}>
      <Menu.Section title="Sesión">
        <Menu.Item id="resume" icon="play" shortcut="⌘↵">Retomar</Menu.Item>
        <Menu.Item id="pause" icon="pause">Pausar</Menu.Item>
      </Menu.Section>
      <Menu.Separator />
      <Menu.Item id="delete" icon="trash" tone="danger">Eliminar worktree</Menu.Item>
    </Menu>
  ),
};

export const Matrix: Story = {
  render: () => (
    <>
      <PopoverSurface><Menu aria-label="Acciones de la sesión" items={SESSION_ITEMS} /></PopoverSurface>
      <PopoverSurface>
        <Menu aria-label="Ordenar sesiones" selectionMode="single" defaultSelectedKeys={['name']}>
          <Menu.Item id="recent">Actividad reciente</Menu.Item>
          <Menu.Item id="name">Nombre</Menu.Item>
          <Menu.Item id="branch" isDisabled>Rama</Menu.Item>
        </Menu>
      </PopoverSurface>
    </>
  ),
};
