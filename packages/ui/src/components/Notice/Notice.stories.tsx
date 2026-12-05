import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../Button/Button';
import { ICON_NAMES } from '../Icon/iconNames';
import { Notice } from './Notice';

const TONES = ['info', 'success', 'warning', 'danger'] as const;

const meta = {
  title: 'Components/Notice',
  component: Notice,
  tags: ['!autodocs'],
  args: {
    tone: 'info',
    title: 'Hay una versión nueva de Phantom',
    children: 'La 0.6.0 se instalará al reiniciar. Tus sesiones se retoman solas.',
  },
  argTypes: {
    tone: { control: 'inline-radio', options: TONES },
    icon: { control: 'select', options: [undefined, ...ICON_NAMES] },
    actions: { control: false },
  },
  decorators: [(Story) => <div style={{ width: 'min(32rem, 100%)' }}><Story /></div>],
} satisfies Meta<typeof Notice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = {
  args: {
    tone: 'warning',
    title: 'El agente espera tu respuesta',
    children: 'Quiere ejecutar `git push --force` en feature/canvas.',
    actions: <><Button size="sm" variant="primary">Revisar</Button><Button size="sm" variant="ghost">Denegar</Button></>,
    onDismiss: () => {},
  },
};
export const Success: Story = { args: { tone: 'success', title: 'Worktree creado', children: 'feature/canvas en ~/phantom/canvas.' } };
export const Warning: Story = { args: { tone: 'warning', title: 'La rama va 12 commits por detrás de main', children: 'Actualízala antes de lanzar otro agente.' } };
export const Danger: Story = { args: { tone: 'danger', title: 'La terminal se cerró con código 137', children: 'El proceso se quedó sin memoria.' } };
export const WithActions: Story = {
  args: { tone: 'danger', title: 'No se pudo conectar con el contenedor', children: 'Docker no responde en este equipo.', actions: <Button size="sm" icon="refresh">Reintentar</Button> },
};
export const Dismissible: Story = { args: { onDismiss: () => {} } };
export const TitleOnly: Story = { args: { tone: 'success', title: 'Cambios confirmados en main', children: undefined } };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {TONES.map((tone) => (
        <Notice key={tone} tone={tone} title={`Aviso de tono ${tone}`} onDismiss={() => {}} actions={<Button size="sm">Ver registro</Button>}>
          Sesión «canvas» en feature/canvas.
        </Notice>
      ))}
      {TONES.map((tone) => <Notice key={`${tone}-solo`} tone={tone} title={`Solo título, tono ${tone}`} />)}
    </div>
  ),
};
