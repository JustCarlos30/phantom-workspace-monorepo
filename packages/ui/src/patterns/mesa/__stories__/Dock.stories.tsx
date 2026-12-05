import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Dock } from '../Dock';
import { MATERIALS, Mesa, onMesa } from './Mesa.decorators';

const meta = {
  title: 'Patterns/Mesa/Dock',
  component: Dock,
  tags: ['!autodocs'],
  decorators: [onMesa],
  args: { onCommand: fn() },
} satisfies Meta<typeof Dock>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = {};

/** Los tres materiales. */
export const Matrix: Story = {
  decorators: [],
  render: (args) => (
    <div style={{ display: 'grid', gap: 'var(--ph-gap-related)' }}>
      {MATERIALS.map((material) => (
        <Mesa key={material} material={material}>
          <Dock {...args} />
        </Mesa>
      ))}
    </div>
  ),
};
