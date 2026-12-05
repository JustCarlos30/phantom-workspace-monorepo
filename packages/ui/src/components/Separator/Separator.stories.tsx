import type { Meta, StoryObj } from '@storybook/react-vite';
import { IconButton } from '../IconButton/IconButton';
import { Separator } from './Separator';

const meta = {
  title: 'Components/Separator',
  component: Separator,
  tags: ['!autodocs'],
  args: { orientation: 'horizontal', tone: 'default' },
  argTypes: {
    orientation: { control: 'inline-radio', options: ['horizontal', 'vertical'] },
    tone: { control: 'inline-radio', options: ['default', 'strong'] },
  },
  render: (args) => (
    <div style={{ display: 'flex', flexDirection: args.orientation === 'vertical' ? 'row' : 'column', alignItems: 'center', gap: 12, width: 280, color: 'var(--ph-ink)', font: 'var(--ph-type-control)' }}>
      <span>Sesiones</span>
      <Separator {...args} />
      <span>Worktrees</span>
    </div>
  ),
} satisfies Meta<typeof Separator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { tone: 'strong' } };
export const Vertical: Story = { args: { orientation: 'vertical' } };
export const Strong: Story = { args: { tone: 'strong' } };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: 320 }}>
      <Separator />
      <Separator tone="strong" />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <IconButton icon="play" aria-label="Retomar" />
        <Separator orientation="vertical" />
        <IconButton icon="copy" aria-label="Copiar" />
        <Separator orientation="vertical" tone="strong" />
        <IconButton icon="trash" aria-label="Eliminar" />
      </div>
    </div>
  ),
};
