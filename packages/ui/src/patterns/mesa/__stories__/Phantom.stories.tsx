import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Composer } from '../Composer';
import { sessions } from './fixtures';
import { onMesa } from './Mesa.decorators';
import { needsYou, SIDEBAR_AGENT_ICON } from '../model';
import { Phantom, type PhantomGroup } from '../Phantom';
import { alertOf, demoHistory } from './phantomDemo';

const alerts = sessions.filter(needsYou).map(alertOf);
const groups: PhantomGroup[] = [
  {
    id: 'working',
    label: 'Trabajando',
    rows: sessions
      .filter((session) => session.status === 'working')
      .map((session) => ({ id: session.id, title: session.title, icon: SIDEBAR_AGENT_ICON[session.agent], status: session.status, meta: session.duration })),
  },
];

const meta = {
  title: 'Patterns/Mesa/Phantom',
  component: Phantom,
  tags: ['!autodocs'],
  decorators: [onMesa],
  args: {
    alerts,
    composer: <Composer onSend={fn()} onCommand={fn()} />,
    onVoice: fn(),
    onAlert: fn(),
    onSnooze: fn(),
    onDismiss: fn(),
    onApprove: fn(),
    onReject: fn(),
    onReveal: fn(),
    onSelect: fn(),
  },
  argTypes: { composer: { control: false }, footer: { control: false }, doing: { control: 'text' } },
} satisfies Meta<typeof Phantom>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Recogido con algo que te espera: píldora y una línea con lo que desatasca. */
export const Default: Story = {};
export const Playground: Story = {};

/** Nada te espera: solo la píldora. */
export const Reposo: Story = { args: { alerts: [] } };

/** Phantom pide tu aprobación para un paso que corta trabajo. */
export const Aprobacion: Story = { args: { alerts: [], turns: demoHistory, focusId: 'h3' } };

/** Abierto: lo que te espera, la mesa y lo que has pedido. */
export const Conversacion: Story = {
  args: { defaultOpen: true, turns: demoHistory, groups, footer: 'Claude 42 % · Codex sin conectar' },
};

/** Te escucha: Titi se adelanta. */
export const Escuchando: Story = {
  args: { alerts: [], listening: true, composer: <Composer listening transcript="abre una terminal y llévame al canvas" /> },
};
