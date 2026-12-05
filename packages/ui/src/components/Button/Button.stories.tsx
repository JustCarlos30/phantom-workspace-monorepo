import type { Meta, StoryObj } from '@storybook/react-vite';
import { ICON_NAMES } from '../Icon/iconNames';
import { Button } from './Button';

const VARIANTS = ['primary', 'secondary', 'tinted', 'ghost', 'glass', 'danger'] as const;
const SIZES = ['sm', 'md', 'lg'] as const;

const meta = {
  title: 'Components/Button',
  component: Button,
  tags: ['!autodocs'],
  args: { children: 'Nueva sesión', variant: 'secondary', size: 'md', shape: 'rounded', isDisabled: false, isPending: false },
  argTypes: {
    variant: { control: 'inline-radio', options: VARIANTS },
    size: { control: 'inline-radio', options: SIZES },
    shape: { control: 'inline-radio', options: ['rounded', 'pill'] },
    icon: { control: 'select', options: [undefined, ...ICON_NAMES] },
    iconEnd: { control: 'select', options: [undefined, ...ICON_NAMES] },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { variant: 'primary', icon: 'plus' } };
export const Primary: Story = { args: { variant: 'primary' } };
export const Tinted: Story = { args: { variant: 'tinted', children: 'Abrir en lienzo' } };
export const Glass: Story = { args: { variant: 'glass', shape: 'pill', icon: 'play', children: 'Retomar' } };
export const Ghost: Story = { args: { variant: 'ghost', children: 'Cancelar' } };
export const Danger: Story = { args: { variant: 'danger', icon: 'trash', children: 'Eliminar' } };
export const WithIcon: Story = { args: { icon: 'play', children: 'Retomar' } };
export const Pending: Story = { args: { variant: 'primary', isPending: true, children: 'Creando' } };
export const Disabled: Story = { args: { isDisabled: true } };

export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, max-content)', gap: 16, alignItems: 'center' }}>
      {SIZES.flatMap((size) => VARIANTS.map((variant) => (
        <Button key={`${size}-${variant}`} {...args} variant={variant} size={size} />
      )))}
      {VARIANTS.map((variant) => <Button key={variant} {...args} variant={variant} isDisabled />)}
    </div>
  ),
};
