import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../Button/Button';
import { Backdrop } from '../docs/Specimen';
import { Popover } from './Popover';
import { PopoverSurface } from './Popover.specimen';
import { SessionDetail } from './Popover.docs';

const PLACEMENTS = ['bottom start', 'bottom', 'bottom end', 'top start', 'top', 'top end', 'left', 'right'] as const;

const meta = {
  title: 'Components/Popover',
  component: Popover,
  tags: ['!autodocs'],
  args: {
    placement: 'bottom start',
    'aria-label': 'Detalle de la sesión',
    trigger: <Button variant="glass" shape="pill" icon="info">Detalle de la sesión</Button>,
    children: <SessionDetail />,
  },
  argTypes: {
    placement: { control: 'select', options: PLACEMENTS },
    trigger: { control: false },
    children: { control: false },
  },
  decorators: [(Story) => <Backdrop><Story /></Backdrop>],
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { placement: 'right' } };
export const Open: Story = { args: { defaultOpen: true } };
export const Top: Story = { args: { placement: 'top' } };

export const WithClose: Story = {
  args: {
    children: (close: () => void) => (
      <>
        <SessionDetail />
        <Button size="sm" variant="primary" onPress={close}>Listo</Button>
      </>
    ),
  },
};

export const Matrix: Story = {
  render: () => (
    <>
      <PopoverSurface padded><SessionDetail /></PopoverSurface>
      <PopoverSurface padded>Sin título: una sola línea de ayuda sobre la rama actual.</PopoverSurface>
    </>
  ),
};
