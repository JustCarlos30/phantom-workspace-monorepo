import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from './Badge';

const TONES = ['neutral', 'attention', 'danger'] as const;

const meta = {
  title: 'Components/Badge',
  component: Badge,
  tags: ['!autodocs'],
  args: { count: 3, variant: 'count', tone: 'neutral', max: 99 },
  argTypes: {
    variant: { control: 'inline-radio', options: ['count', 'dot'] },
    tone: { control: 'inline-radio', options: TONES },
  },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { count: 12, tone: 'attention' } };
export const Attention: Story = { args: { count: 2, tone: 'attention' } };
export const Danger: Story = { args: { count: 1, tone: 'danger' } };
export const Overflow: Story = { args: { count: 128 } };
export const Dot: Story = { args: { variant: 'dot', tone: 'attention', label: 'Sesiones que esperan respuesta' } };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, max-content)', gap: 16, alignItems: 'center' }}>
      {TONES.flatMap((tone) => [
        <Badge key={`${tone}-1`} tone={tone} count={3} />,
        <Badge key={`${tone}-2`} tone={tone} count={48} />,
        <Badge key={`${tone}-3`} tone={tone} count={128} />,
        <Badge key={`${tone}-4`} tone={tone} variant="dot" />,
      ])}
    </div>
  ),
};
