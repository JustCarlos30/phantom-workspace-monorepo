import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Composer } from '../Composer';
import { Phantom } from '../Phantom';
import { onMesa } from './Mesa.decorators';

/** El campo vive dentro de Phantom: se enseña en su isla, con su material. */
const meta = {
  title: 'Patterns/Mesa/Composer',
  component: Composer,
  tags: ['!autodocs'],
  decorators: [onMesa],
  args: { onSend: fn(), onCommand: fn() },
  render: (args) => <Phantom composer={<Composer {...args} />} />,
} satisfies Meta<typeof Composer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = {};

/** Con una sesión elegida, el campo le habla a ella; la × lo devuelve a Phantom. */
export const ConDestino: Story = {
  args: { target: { label: 'Migrar tokens de V3', icon: 'bot' }, onClearTarget: fn() },
};

/** Phantom escucha: el campo escribe lo que oye. */
export const Escuchando: Story = {
  args: { listening: true, transcript: 'abre una terminal y llévame al canvas' },
};

/** Phantom responde: el envío espera. */
export const Respondiendo: Story = { args: { busy: true } };

/** Con `onStop`, mientras responde el botón detiene la respuesta. */
export const Detener: Story = { args: { busy: true, onStop: fn() } };
