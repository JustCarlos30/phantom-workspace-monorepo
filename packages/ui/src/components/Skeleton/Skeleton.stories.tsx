import type { Meta, StoryObj } from '@storybook/react-vite';
import { Skeleton } from './Skeleton';

const meta = {
  title: 'Components/Skeleton',
  component: Skeleton,
  tags: ['!autodocs'],
  args: { shape: 'line', lines: 1 },
  argTypes: {
    shape: { control: 'inline-radio', options: ['line', 'block', 'circle'] },
    width: { control: 'text' },
    height: { control: 'text' },
  },
  decorators: [(Story) => <div style={{ width: 320 }}><Story /></div>],
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { lines: 3 } };
export const Line: Story = { args: { width: '60%' } };
export const Lines: Story = { args: { lines: 3 } };
export const Block: Story = { args: { shape: 'block', height: '6rem' } };
export const Circle: Story = { args: { shape: 'circle' } };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 20 }} aria-busy="true">
      <Skeleton />
      <Skeleton lines={3} />
      <Skeleton shape="block" />
      <Skeleton shape="block" height="6rem" />
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <Skeleton shape="circle" />
        <Skeleton shape="circle" height="var(--ph-size-control-lg)" />
        <Skeleton lines={2} />
      </div>
    </div>
  ),
};
