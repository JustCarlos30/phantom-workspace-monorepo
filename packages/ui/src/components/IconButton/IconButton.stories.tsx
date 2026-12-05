import type { Meta, StoryObj } from '@storybook/react-vite';
import { ICON_NAMES } from '../Icon/iconNames';
import { IconButton } from './IconButton';

const VARIANTS = ['primary', 'secondary', 'tinted', 'ghost', 'glass', 'danger'] as const;
const SIZES = ['sm', 'md', 'lg'] as const;

const meta = {
  title: 'Components/IconButton',
  component: IconButton,
  tags: ['!autodocs'],
  args: { icon: 'more', 'aria-label': 'Más opciones', variant: 'ghost', size: 'md', isDisabled: false },
  argTypes: {
    variant: { control: 'inline-radio', options: VARIANTS },
    size: { control: 'inline-radio', options: SIZES },
    shape: { control: 'inline-radio', options: ['rounded', 'pill'] },
    icon: { control: 'select', options: ICON_NAMES },
  },
} satisfies Meta<typeof IconButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { icon: 'settings', 'aria-label': 'Ajustes' } };
export const Secondary: Story = { args: { variant: 'secondary', icon: 'copy', 'aria-label': 'Copiar' } };
export const Disabled: Story = { args: { isDisabled: true } };

export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, max-content)', gap: 16, alignItems: 'center' }}>
      {SIZES.flatMap((size) => VARIANTS.map((variant) => (
        <IconButton key={`${size}-${variant}`} {...args} variant={variant} size={size} />
      )))}
    </div>
  ),
};
