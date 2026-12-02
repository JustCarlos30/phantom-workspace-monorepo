import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState, type CSSProperties } from 'react';
import { Button, Tab, TabList, TabPanel, Tabs } from 'react-aria-components';
import { expect, within } from 'storybook/test';
import { Canvas, type CanvasHandle, type CanvasProps } from './Canvas';
import { createCanvasStore } from './engine/canvasStore';
import {
  BLOCKED_TASK_ID,
  busyWorkspace,
  defaultWorkspace,
  emptyWorkspace,
  generateWorkspace,
  repoWorkspaces,
} from './fixtures';
import { nodeHeight } from './layout';
import { TaskNode } from './TaskNode';
import { CANVAS_STATUS_LABEL, CANVAS_STATUS_ORDER, type CanvasDetail } from './types';

const meta = {
  title: 'Patterns/Canvas',
  component: Canvas,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  globals: { viewport: { value: 'window', isRotated: false } },
  args: { workspace: defaultWorkspace, showCancelled: false, background: 'dots', debug: false },
  argTypes: {
    defaultZoom: { control: { type: 'number', min: 0.1, max: 4, step: 0.05 } },
    showCancelled: { control: 'boolean' },
    background: { control: 'inline-radio', options: ['dots', 'lines', 'none'] },
    debug: { control: 'boolean' },
    reducedMotion: { control: 'boolean' },
    workspace: { control: false },
    defaultCamera: { control: false },
    store: { control: false },
    handleRef: { control: false },
  },
  decorators: [
    (Story, context) => (
      <div
        style={{
          height: context.parameters.fixedHeight === false ? 'auto' : context.viewMode === 'story' ? '100vh' : '40rem',
        }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Canvas>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Arranca ajustado (fit) con todo el trabajo, la card incluida, a la vista. */
export const Default: Story = {};

interface PlaygroundArgs extends CanvasProps {
  gridColor?: string;
  gridSize?: number;
  gridDot?: number;
  edgeColor?: string;
  edgeWidth?: number;
  regionFill?: string;
  canvasBackground?: string;
  motionScale?: number;
}

/** Sobrescribe en línea las variables `--ph-canvas-*`: juega sin tocar la paleta. */
export const Playground: StoryObj<PlaygroundArgs> = {
  args: { showCancelled: true, debug: true, gridSize: 24, gridDot: 1, edgeWidth: 1.5, motionScale: 1 },
  argTypes: {
    gridColor: { control: 'color', table: { category: 'Tokens' } },
    gridSize: { control: { type: 'range', min: 8, max: 96, step: 4 }, table: { category: 'Tokens' } },
    gridDot: { control: { type: 'range', min: 0.5, max: 4, step: 0.5 }, table: { category: 'Tokens' } },
    edgeColor: { control: 'color', table: { category: 'Tokens' } },
    edgeWidth: { control: { type: 'range', min: 0.5, max: 4, step: 0.5 }, table: { category: 'Tokens' } },
    regionFill: { control: 'color', table: { category: 'Tokens' } },
    canvasBackground: { control: 'color', table: { category: 'Tokens' } },
    motionScale: { control: { type: 'range', min: 0, max: 3, step: 0.25 }, table: { category: 'Tokens' } },
  },
  render: ({ gridColor, gridSize, gridDot, edgeColor, edgeWidth, regionFill, canvasBackground, motionScale, ...args }) => {
    const vars: Record<string, string> = {};
    if (gridColor) vars['--ph-canvas-grid-color'] = gridColor;
    if (gridSize !== undefined) vars['--ph-canvas-grid-size'] = `${gridSize}px`;
    if (gridDot !== undefined) vars['--ph-canvas-grid-dot'] = `${gridDot}px`;
    if (edgeColor) vars['--ph-canvas-edge-color'] = edgeColor;
    if (edgeWidth !== undefined) vars['--ph-canvas-edge-width'] = `${edgeWidth}px`;
    if (regionFill) vars['--ph-canvas-region-fill'] = regionFill;
    if (canvasBackground) vars['--ph-canvas-background'] = canvasBackground;
    if (motionScale !== undefined) vars['--ph-canvas-motion-scale'] = String(motionScale);
    return (
      <div style={{ ...(vars as CSSProperties), height: '100%' }}>
        <Canvas {...args} />
      </div>
    );
  },
};

export const Far: Story = { args: { defaultZoom: 0.5 } };

export const Mid: Story = { args: { defaultZoom: 1 } };

export const Near: Story = { args: { defaultZoom: 1.5 } };

export const Blocked: Story = {
  args: { defaultZoom: 1.5 },
  play: async ({ canvasElement }) => {
    const node = await within(canvasElement).findByRole('group', { name: /Bloqueada/ });
    node.focus();
    await expect(node).toHaveFocus();
  },
};

export const Empty: Story = { args: { workspace: emptyWorkspace } };

export const Busy: Story = { args: { workspace: busyWorkspace, defaultZoom: 0.5 } };

const details: CanvasDetail[] = ['far', 'mid', 'near'];

export const Matrix: Story = {
  parameters: { fixedHeight: false },
  render: () => {
    const samples = CANVAS_STATUS_ORDER.flatMap((status) => {
      const found = defaultWorkspace.tasks.find((task) => task.status === status && task.kind === 'task');
      return found ? [found] : [];
    });
    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${details.length}, var(--ph-canvas-node-width))`,
          gap: 'var(--ph-space-16)',
          padding: 'var(--ph-space-16)',
          color: 'var(--ph-color-text-muted)',
        }}
      >
        {samples.flatMap((task) =>
          details.map((detail) => (
            <div key={`${task.id}-${detail}`}>
              <div>
                {CANVAS_STATUS_LABEL[task.status]} · {detail}
              </div>
              <div style={{ height: nodeHeight(task, detail) }}>
                <TaskNode task={task} detail={detail} />
              </div>
            </div>
          )),
        )}
      </div>
    );
  },
};

export const Dots: Story = { args: { background: 'dots' } };

export const Lines: Story = { args: { background: 'lines' } };

export const NoBackground: Story = { args: { background: 'none' } };

/** Cámara lejos de lo bloqueado y en revisión: aparecen indicadores en el borde. */
export const Attention: Story = {
  args: { defaultCamera: { x: -1700, y: 0, z: 1 } },
  play: async ({ canvasElement }) => {
    const indicator = await within(canvasElement).findByRole('button', { name: /bloqueada/ });
    await expect(indicator).toBeInTheDocument();
  },
};

function FlyToDemo(props: CanvasProps) {
  const handle = useRef<CanvasHandle>(null);
  const buttonStyle: CSSProperties = {
    height: 'var(--ph-size-control-sm)',
    padding: '0 var(--ph-space-8)',
    border: 'var(--ph-canvas-line-width) solid var(--ph-color-border-hairline)',
    borderRadius: 'var(--ph-radius-control)',
    background: 'var(--ph-color-surface-raised)',
    color: 'var(--ph-color-text-default)',
    font: 'inherit',
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ display: 'flex', gap: 'var(--ph-space-8)', padding: 'var(--ph-space-8)', background: 'var(--ph-color-surface-default)' }}>
        <Button style={buttonStyle} onPress={() => handle.current?.flyToTask(BLOCKED_TASK_ID)}>
          Volar a la bloqueada
        </Button>
        <Button style={buttonStyle} onPress={() => handle.current?.flyToTask('canvas-viewport')}>
          Volar a la card
        </Button>
        <Button style={buttonStyle} onPress={() => handle.current?.fit()}>
          Ajustar
        </Button>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <Canvas {...props} handleRef={handle} />
      </div>
    </div>
  );
}

/** `flyTo`: aleja y acerca (van Wijk) hacia el destino; también con doble clic en un nodo. */
export const FlyTo: Story = {
  args: { defaultCamera: { x: 0, y: 0, z: 1.5 } },
  render: (args) => <FlyToDemo {...args} />,
};

/** Cámara instantánea, sin inercia ni pulso. */
export const ReducedMotion: Story = { args: { reducedMotion: true } };

const stress100 = generateWorkspace({ seed: 100, count: 100, name: 'Stress 100' });
const stress500 = generateWorkspace({ seed: 500, count: 500, name: 'Stress 500' });
const stress1000 = generateWorkspace({ seed: 1000, count: 1000, name: 'Stress 1000' });

export const Stress100: Story = { args: { workspace: stress100, debug: true } };

export const Stress500: Story = { args: { workspace: stress500, debug: true } };

export const Stress1000: Story = { args: { workspace: stress1000, debug: true } };

const repoStore = createCanvasStore();

function MultiRepoDemo(props: CanvasProps) {
  const [repo, setRepo] = useState(repoWorkspaces[0]?.id ?? '');
  return (
    <Tabs
      selectedKey={repo}
      onSelectionChange={(key) => setRepo(String(key))}
      style={{ display: 'flex', flexDirection: 'column', height: '100%' }}
    >
      <TabList
        aria-label="Repos"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 'var(--ph-space-4)',
          padding: 'var(--ph-space-8)',
          background: 'var(--ph-color-surface-default)',
        }}
      >
        {repoWorkspaces.map((workspace) => (
          <Tab
            key={workspace.id}
            id={workspace.id}
            style={({ isSelected, isFocusVisible }) => ({
              padding: 'var(--ph-space-4) var(--ph-space-8)',
              borderRadius: 'var(--ph-radius-control)',
              background: isSelected ? 'var(--ph-color-surface-overlay)' : 'transparent',
              color: isSelected ? 'var(--ph-color-text-default)' : 'var(--ph-color-text-muted)',
              outline: isFocusVisible ? 'var(--ph-focus-ring-width) solid var(--ph-color-focus-edge)' : 'none',
              cursor: 'pointer',
            })}
          >
            {workspace.name}
          </Tab>
        ))}
      </TabList>
      {repoWorkspaces.map((workspace) => (
        <TabPanel key={workspace.id} id={workspace.id} style={{ flex: 1, minHeight: 0 }}>
          <Canvas {...props} key={workspace.id} workspace={workspace} store={repoStore} />
        </TabPanel>
      ))}
    </Tabs>
  );
}

/** Diez repos, un canvas montado a la vez; cada repo restaura su cámara. */
export const MultiRepo: Story = {
  render: (args) => <MultiRepoDemo {...args} />,
};
