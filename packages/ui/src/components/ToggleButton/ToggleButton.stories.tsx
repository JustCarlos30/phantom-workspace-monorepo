import type { Meta, StoryObj } from '@storybook/react-vite';
import { ICON_NAMES } from '../Icon/iconNames';
import { ToggleButton } from './ToggleButton';

const VARIANTS = ['secondary', 'ghost'] as const;
const SIZES = ['sm', 'md', 'lg'] as const;

const meta = {
  title: 'Components/ToggleButton',
  component: ToggleButton,
  tags: ['!autodocs'],
  args: { children: 'Solo activas', variant: 'secondary', size: 'md', isDisabled: false },
  argTypes: {
    variant: { control: 'inline-radio', options: VARIANTS },
    size: { control: 'inline-radio', options: SIZES },
    icon: { control: 'select', options: [undefined, ...ICON_NAMES] },
  },
} satisfies Meta<typeof ToggleButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { defaultSelected: true, icon: 'bot', children: 'Con agente' } };
export const Selected: Story = { args: { defaultSelected: true } };
export const Ghost: Story = { args: { variant: 'ghost', icon: 'eye', children: 'Vista previa' } };
export const GhostSelected: Story = { args: { variant: 'ghost', icon: 'eye', children: 'Vista previa', defaultSelected: true } };
export const WithIcon: Story = { args: { icon: 'branch', children: 'Mi rama' } };
export const IconOnly: Story = { args: { variant: 'ghost', icon: 'sidebar', children: undefined, 'aria-label': 'Barra lateral', defaultSelected: true } };
export const Disabled: Story = { args: { isDisabled: true } };
export const DisabledSelected: Story = { args: { isDisabled: true, defaultSelected: true } };

export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, max-content)', gap: 16, alignItems: 'center' }}>
      {SIZES.flatMap((size) => VARIANTS.flatMap((variant) => [
        <ToggleButton key={`${size}-${variant}`} {...args} variant={variant} size={size} />,
        <ToggleButton key={`${size}-${variant}-on`} {...args} variant={variant} size={size} defaultSelected />,
        <ToggleButton key={`${size}-${variant}-icon`} {...args} variant={variant} size={size} icon="eye" aria-label="Vista previa" defaultSelected>{undefined}</ToggleButton>,
      ]))}
      {VARIANTS.flatMap((variant) => [
        <ToggleButton key={variant} {...args} variant={variant} isDisabled />,
        <ToggleButton key={`${variant}-on`} {...args} variant={variant} isDisabled defaultSelected />,
      ])}
    </div>
  ),
};
