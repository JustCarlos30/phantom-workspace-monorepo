import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, within } from 'storybook/test';
import { Canvas, type CanvasProps } from './Canvas';
import { busyWorkspace, defaultWorkspace, emptyWorkspace } from './fixtures';
import { nodeHeight } from './layout';
import { TaskNode } from './TaskNode';
import { CANVAS_STATUS_LABEL, CANVAS_STATUS_ORDER, type CanvasDetail } from './types';

const meta = {
  title: 'Patterns/Canvas',
  component: Canvas,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  globals: { viewport: { value: 'window', isRotated: false } },
  args: { workspace: defaultWorkspace, defaultZoom: 1, showCancelled: false },
  argTypes: {
    defaultZoom: { control: { type: 'number', min: 0.25, max: 2, step: 0.05 } },
    showCancelled: { control: 'boolean' },
    zoom: { control: false },
    workspace: { control: false },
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

function ControlledCanvas(props: CanvasProps) {
  const [zoom, setZoom] = useState(props.defaultZoom ?? 1);
  return <Canvas {...props} zoom={zoom} onZoomChange={setZoom} />;
}

export const Default: Story = {};

export const Playground: Story = {
  render: (args) => <ControlledCanvas {...args} />,
  args: { showCancelled: true },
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
              <div style={{ height: nodeHeight(task) }}>
                <TaskNode task={task} detail={detail} />
              </div>
            </div>
          )),
        )}
      </div>
    );
  },
};
