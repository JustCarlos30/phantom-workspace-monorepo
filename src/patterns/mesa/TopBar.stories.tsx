import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import { CANVAS_ZOOM_STEP } from '../canvas/Canvas';
import { MAX_Z, MIN_Z } from '../canvas/engine/camera';
import { projects } from './fixtures';
import { MATERIALS, Mesa, onMesa, TONES } from './Mesa.decorators';
import { TopBar, type TopBarProps, type TopBarViewAction } from './TopBar';

const meta = {
  title: 'Patterns/Mesa/TopBar',
  component: TopBar,
  tags: ['!autodocs'],
  decorators: [onMesa],
  args: {
    projects,
    activeProjectId: projects[1]!.id,
    zoom: 1,
    onProjectChange: fn(),
    onOpenFolder: fn(),
    onViewAction: fn(),
  },
  argTypes: {
    activeProjectId: { control: 'select', options: projects.map((project) => project.id) },
    zoom: { control: { type: 'range', min: MIN_Z, max: MAX_Z, step: 0.05 } },
    mark: { control: 'inline-radio', options: ['monogram', 'folder', 'avatar'] },
  },
} satisfies Meta<typeof TopBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Lo que hace el lienzo con cada acción, para que el Playground responda sin un Canvas detrás. */
function nextZoom(zoom: number, action: TopBarViewAction) {
  if (action === 'zoom-in') return Math.min(MAX_Z, zoom * CANVAS_ZOOM_STEP);
  if (action === 'zoom-out') return Math.max(MIN_Z, zoom / CANVAS_ZOOM_STEP);
  return action === 'actual-size' ? 1 : 0.62;
}

function Live(args: TopBarProps) {
  const [activeProjectId, setActiveProjectId] = useState(args.activeProjectId);
  const [zoom, setZoom] = useState(args.zoom ?? 1);
  return (
    <TopBar
      {...args}
      activeProjectId={activeProjectId}
      zoom={zoom}
      onProjectChange={(id) => {
        setActiveProjectId(id);
        args.onProjectChange?.(id);
      }}
      onViewAction={(action) => {
        setZoom((value) => Math.round(nextZoom(value, action) * 100) / 100);
        args.onViewAction?.(action);
      }}
    />
  );
}

export const Default: Story = {};

/** Con estado: cambiar de proyecto y de zoom responde como en la mesa. */
export const Playground: Story = { render: (args) => <Live {...args} /> };

/** Un solo proyecto: el menú lo marca y ofrece abrir otra carpeta. */
export const SingleProject: Story = { args: { projects: projects.slice(0, 1), activeProjectId: projects[0]!.id } };

/** Sin `onViewAction`: solo el lugar, para vistas que no son el lienzo. */
export const PlaceOnly: Story = { args: { onViewAction: undefined } };

/** Nombre y rama largos: la rama cede primero; el nombre completo queda en el nombre accesible. */
export const LongNames: Story = {
  args: {
    projects: [{ id: 'largo', name: 'phantom_workspace_refactor_con_un_nombre_muy_largo', branch: 'feature/rediseño-de-la-barra-superior-de-la-mesa', ambient: 'pink' }],
    activeProjectId: 'largo',
  },
};

/** Las tres marcas de proyecto lado a lado: monograma (por defecto), carpeta teñida y avatar (phantom-workspace tiene imagen; los demás caen al monograma). */
export const Marks: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gap: 'var(--ph-gap-related)', justifyItems: 'center' }}>
      {(['monogram', 'folder', 'avatar'] as const).map((mark) => (
        <TopBar key={mark} {...args} activeProjectId={projects[0]!.id} mark={mark} />
      ))}
    </div>
  ),
};

/** En los límites del zoom el botón de ese lado se apaga. */
export const ZoomLimits: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gap: 'var(--ph-gap-related)', justifyItems: 'center' }}>
      <TopBar {...args} zoom={MIN_Z} />
      <TopBar {...args} zoom={MAX_Z} />
    </div>
  ),
};

/** Material × tono. */
export const Matrix: Story = {
  decorators: [],
  render: (args) => (
    <div style={{ display: 'grid', gap: 'var(--ph-gap-related)' }}>
      {MATERIALS.map((material) =>
        (material === 'satin' ? TONES : ['deep' as const]).map((tone) => (
          <Mesa key={`${material}-${tone}`} material={material} tone={tone}>
            <TopBar {...args} />
          </Mesa>
        )),
      )}
    </div>
  ),
};
