import type { Meta, StoryObj } from '@storybook/react-vite';
import { ICON_NAMES } from '../Icon/iconNames';
import { Chip } from './Chip';

const meta = {
  title: 'Components/Chip',
  component: Chip,
  tags: ['!autodocs'],
  args: { children: 'main' },
  argTypes: {
    variant: { control: 'inline-radio', options: ['fill', 'outline', 'tinted', 'glass'] },
    icon: { control: 'select', options: [undefined, ...ICON_NAMES] },
    status: { control: 'select', options: [undefined, 'working', 'attention', 'error', 'paused'] },
    onDismiss: { control: false },
  },
} satisfies Meta<typeof Chip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { icon: 'branch' } };
export const WithIcon: Story = { args: { icon: 'bot', children: 'Fable 5.2' } };
export const WithStatus: Story = { args: { status: 'working', children: '3 sesiones' } };
export const Removable: Story = { args: { icon: 'folder', children: 'phantom-workspace', onDismiss: () => {} } };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      <Chip>main</Chip>
      <Chip variant="outline">v0.5.0</Chip>
      <Chip variant="tinted" icon="check">Solo activas</Chip>
      <Chip icon="branch">feature/canvas</Chip>
      <Chip status="working">Trabajando</Chip>
      <Chip status="attention">Espera respuesta</Chip>
      <Chip status="error">Falló</Chip>
      <Chip status="paused">En pausa</Chip>
      <Chip icon="folder" onDismiss={() => {}}>phantom-workspace</Chip>
    </div>
  ),
};
