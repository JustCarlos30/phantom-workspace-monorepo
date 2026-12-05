import type { Meta, StoryObj } from '@storybook/react-vite';
import { Icon } from './Icon';
import { ICON_NAMES } from './iconNames';

const meta = {
  title: 'Components/Icon',
  component: Icon,
  tags: ['!autodocs'],
  args: { name: 'terminal', size: 'md' },
  argTypes: {
    name: { control: 'select', options: ICON_NAMES },
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
  },
} satisfies Meta<typeof Icon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { name: 'sparkles', size: 'lg' } };
export const Labelled: Story = { args: { name: 'lock', label: 'Solo lectura' } };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
      {ICON_NAMES.map((name) => <Icon key={name} name={name} size="lg" />)}
    </div>
  ),
};
