import type { Meta, StoryObj } from '@storybook/react-vite';
import { Status, type StatusKey } from './Status';

const KEYS: StatusKey[] = ['working', 'attention', 'error', 'done', 'paused'];

const meta = {
  title: 'Components/Status',
  component: Status,
  tags: ['!autodocs'],
  args: { status: 'working', live: false },
  argTypes: { status: { control: 'inline-radio', options: KEYS } },
} satisfies Meta<typeof Status>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { live: true } };
export const Attention: Story = { args: { status: 'attention' } };
export const Error: Story = { args: { status: 'error' } };
export const Done: Story = { args: { status: 'done' } };
export const Paused: Story = { args: { status: 'paused' } };
export const CustomLabel: Story = { args: { status: 'working', children: 'Compilando' } };

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
      {KEYS.map((status) => <Status key={status} status={status} />)}
    </div>
  ),
};
