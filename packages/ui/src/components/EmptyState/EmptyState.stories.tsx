import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../Button/Button';
import { ICON_NAMES } from '../Icon/iconNames';
import { EmptyState } from './EmptyState';

const meta = {
  title: 'Components/EmptyState',
  component: EmptyState,
  tags: ['!autodocs'],
  args: {
    size: 'panel',
    icon: 'terminal',
    title: 'No hay sesiones abiertas',
    children: 'Abre una sesión para lanzar un agente o una terminal en este proyecto.',
    actions: <Button variant="primary" icon="plus">Nueva sesión</Button>,
  },
  argTypes: {
    size: { control: 'inline-radio', options: ['compact', 'panel'] },
    icon: { control: 'select', options: [undefined, ...ICON_NAMES] },
    headingLevel: { control: 'inline-radio', options: [2, 3, 4] },
    actions: { control: false },
  },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = {
  args: {
    icon: 'branch',
    title: 'Sin worktrees',
    children: 'Crea un worktree para trabajar una rama sin tocar la principal.',
    actions: <><Button variant="primary" icon="plus">Crear worktree</Button><Button variant="ghost">Cómo funcionan</Button></>,
  },
};
export const Compact: Story = {
  args: { size: 'compact', icon: 'inbox', title: 'Sin avisos', children: 'Los agentes que te necesiten aparecerán aquí.', actions: undefined },
};
export const WithoutIcon: Story = { args: { icon: undefined } };
export const WithoutActions: Story = {
  args: { icon: 'search', title: 'Sin resultados para «pty-resize»', children: 'Prueba con el nombre de la rama o de la sesión.', actions: undefined },
};

export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 24rem))', gap: 16, alignItems: 'start' }}>
      <EmptyState {...args} size="panel" />
      <EmptyState {...args} size="compact" actions={<Button size="sm" icon="plus">Nueva sesión</Button>} />
      <EmptyState {...args} size="panel" icon={undefined} actions={undefined} />
      <EmptyState {...args} size="compact" icon={undefined} actions={undefined} />
    </div>
  ),
};
