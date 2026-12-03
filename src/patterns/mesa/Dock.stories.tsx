import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { TitiMood } from '../../components/Titi/Titi';
import { Dock } from './Dock';
import { MATERIALS, Mesa, onMesa } from './Mesa.decorators';

const MOODS: { mood: TitiMood; voice: string; pending: number }[] = [
  { mood: 'idle', voice: 'Todo en orden', pending: 0 },
  { mood: 'working', voice: 'Escribiendo · Barra de la mesa', pending: 0 },
  { mood: 'attention', voice: 'Esperándote', pending: 3 },
  { mood: 'error', voice: 'Falló un check', pending: 1 },
  { mood: 'done', voice: 'Listo · Barra de la mesa', pending: 0 },
  { mood: 'paused', voice: 'En pausa', pending: 0 },
];

const meta = {
  title: 'Patterns/Mesa/Dock',
  component: Dock,
  tags: ['!autodocs'],
  decorators: [onMesa],
  args: { mood: 'working', voice: 'Escribiendo · Barra de la mesa', pending: 0, titi: true, onCommand: fn() },
  argTypes: {
    mood: { control: 'select', options: MOODS.map((item) => item.mood) },
    voice: { control: 'text' },
    pending: { control: { type: 'number', min: 0, max: 99 } },
  },
} satisfies Meta<typeof Dock>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { pending: 2 } };
/** Nada en marcha. */
export const Idle: Story = { args: { mood: 'idle', voice: 'Todo en orden' } };
/** Algo te necesita: la bandeja lo cuenta; la voz no repite el número. */
export const Attention: Story = { args: { mood: 'attention', voice: 'Esperándote', pending: 3 } };
/** Lienzo vacío: el Titi de la escena es el grande del lienzo, así que el dock no lleva otro. */
export const WithoutTiti: Story = { args: { titi: false } };

/** Ánimo × material. */
export const Matrix: Story = {
  decorators: [],
  render: (args) => (
    <div style={{ display: 'grid', gap: 'var(--ph-gap-related)' }}>
      {MATERIALS.map((material) =>
        MOODS.map((item) => (
          <Mesa key={`${material}-${item.mood}`} material={material}>
            <Dock {...args} {...item} />
          </Mesa>
        )),
      )}
    </div>
  ),
};
