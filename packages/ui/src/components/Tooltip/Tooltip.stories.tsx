import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../Button/Button';
import { Backdrop } from '../docs/Specimen';
import { IconButton } from '../IconButton/IconButton';
import { Tooltip } from './Tooltip';
import { TooltipBubble } from './Tooltip.specimen';

const PLACEMENTS = ['top', 'top start', 'top end', 'bottom', 'bottom start', 'bottom end', 'left', 'right'] as const;

const meta = {
  title: 'Components/Tooltip',
  component: Tooltip,
  tags: ['!autodocs'],
  args: {
    content: 'Buscar en el proyecto',
    shortcut: '⌘K',
    placement: 'top',
    delay: 600,
    isDisabled: false,
    children: <IconButton variant="glass" shape="pill" icon="search" aria-label="Buscar en el proyecto" />,
  },
  argTypes: {
    placement: { control: 'select', options: PLACEMENTS },
    children: { control: false },
  },
  decorators: [(Story) => <Backdrop><Story /></Backdrop>],
} satisfies Meta<typeof Tooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { placement: 'bottom', delay: 0 } };
export const Open: Story = { args: { defaultOpen: true } };
export const WithoutShortcut: Story = { args: { shortcut: undefined, content: 'Nueva sesión' } };
export const Bottom: Story = { args: { placement: 'bottom' } };
export const OnButton: Story = {
  args: {
    shortcut: undefined,
    content: '3 commits sin publicar en origin',
    placement: 'right',
    children: <Button variant="glass" shape="pill" icon="branch">feat/colas-nats</Button>,
  },
};
export const Disabled: Story = { args: { isDisabled: true } };

export const Matrix: Story = {
  render: () => (
    <>
      <TooltipBubble content="Nueva sesión" />
      <TooltipBubble content="Buscar en el proyecto" shortcut="⌘K" />
      <TooltipBubble content="feat/colas-nats lleva 3 commits sin publicar en origin" />
    </>
  ),
};
