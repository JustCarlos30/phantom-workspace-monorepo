import type { CSSProperties } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { VoiceAura } from '../VoiceAura';

const meta = {
  title: 'Patterns/Mesa/VoiceAura',
  component: VoiceAura,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { active: true, variant: 'border' },
  argTypes: { variant: { control: 'inline-radio', options: ['border', 'vortex'] } },
} satisfies Meta<typeof VoiceAura>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Una mesa vacía: la luz recorre su canto. Con `vortex`, la ocupa entera y cae hacia quien escucha. */
const table = (level: number): CSSProperties =>
  ({ position: 'relative', height: '70vh', background: 'var(--ph-canvas)', '--voice-level': level }) as CSSProperties;

export const Default: Story = {
  render: (args) => (
    <div style={table(0.5)}>
      <VoiceAura {...args} />
    </div>
  ),
};

export const Playground: Story = { ...Default };

/** En silencio y a plena voz: `--voice-level` 0 y 1. */
export const Niveles: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gap: 'var(--ph-gap-related)' }}>
      {[0, 1].map((level) => (
        <div key={level} style={{ ...table(level), height: '40vh' }}>
          <VoiceAura {...args} />
        </div>
      ))}
    </div>
  ),
};

/** El remolino entero: anillos que caen desde el borde de la mesa hacia Titi. */
export const Vortex: Story = { ...Default, args: { variant: 'vortex' } };
