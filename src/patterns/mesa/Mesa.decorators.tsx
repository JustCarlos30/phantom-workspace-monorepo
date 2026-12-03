import type { Decorator } from '@storybook/react-vite';
import type { ReactNode } from 'react';

export type Material = 'glass' | 'solid' | 'satin';
export type Tone = 'deep' | 'titi' | 'ambient' | 'neutral';

/** Mesa mínima para ver un instrumento solo: el lienzo con su material y tono, como en la ventana. */
export function Mesa({ material = 'satin', tone = 'neutral', ambient = 'purple', children }: {
  material?: Material;
  tone?: Tone;
  ambient?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-ambient={ambient}
      data-material={material}
      data-satin={tone}
      data-canvas={tone === 'deep' ? 'deep' : undefined}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: 'var(--ph-inset-window)',
        background: 'var(--ph-canvas)',
      }}
    >
      {children}
    </div>
  );
}

export const onMesa: Decorator = (Story) => (
  <Mesa>
    <Story />
  </Mesa>
);

export const MATERIALS: Material[] = ['satin', 'glass', 'solid'];
export const TONES: Tone[] = ['neutral', 'ambient', 'titi', 'deep'];
