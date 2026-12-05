import type { Meta, StoryObj } from '@storybook/react-vite';
import { Backdrop } from '../docs/Specimen';
import { Toast } from './Toast';
import { SAMPLES, ToastQueueDemo } from './Toast.docs';

const TONES = ['info', 'success', 'warning', 'danger'] as const;
const noop = () => {};

const meta = {
  title: 'Components/Toast',
  component: Toast,
  tags: ['!autodocs'],
  args: {
    tone: 'success',
    title: 'Rama publicada',
    children: 'feat/colas-nats ya está en origin con 3 commits.',
    onDismiss: noop,
  },
  argTypes: {
    tone: { control: 'inline-radio', options: TONES },
    state: { control: 'inline-radio', options: [undefined, 'entering', 'exiting'] },
    title: { control: 'text' },
    children: { control: 'text' },
  },
  decorators: [(Story) => <Backdrop><Story /></Backdrop>],
} satisfies Meta<typeof Toast>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { tone: 'warning', title: 'El agente espera tu respuesta', children: 'Pide permiso para ejecutar las migraciones.', action: { label: 'Ver', onPress: noop } } };
export const Info: Story = { args: { tone: 'info', title: 'Sesión retomada', children: 'El agente sigue donde lo dejó en api-gateway.' } };
export const Success: Story = { args: { tone: 'success' } };
export const Warning: Story = { args: { tone: 'warning', title: 'El agente espera tu respuesta', children: 'Pide permiso para ejecutar las migraciones.' } };
export const Danger: Story = { args: { tone: 'danger', title: 'No se pudo conectar con el contenedor', children: 'La terminal de api-gateway se cerró.' } };
export const WithAction: Story = { args: { action: { label: 'Abrir solicitud', onPress: noop } } };
export const TitleOnly: Story = { args: { title: 'Ruta copiada', children: undefined, onDismiss: undefined } };

/** La región con su cola: lanza avisos y míralos apilarse abajo a la derecha. */
export const Queue: Story = { render: () => <ToastQueueDemo /> };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {TONES.map((tone) => (
        <Toast key={tone} tone={tone} title={SAMPLES[tone].title} action={SAMPLES[tone].action} onDismiss={noop}>
          {SAMPLES[tone].description}
        </Toast>
      ))}
    </div>
  ),
};
