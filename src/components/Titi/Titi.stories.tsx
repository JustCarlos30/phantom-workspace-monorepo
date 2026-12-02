import type { Meta, StoryObj } from '@storybook/react-vite';
import { Titi, type TitiMood, type TitiSize } from './Titi';

const MOODS: TitiMood[] = ['idle', 'working', 'attention', 'error', 'done', 'paused'];
const SIZES: TitiSize[] = ['sm', 'md', 'lg', 'xl'];

const meta = {
  title: 'Components/Titi',
  component: Titi,
  tags: ['!autodocs'],
  args: { size: 'lg', mood: 'working', live: true, label: 'Rediseño del sidebar' },
  argTypes: {
    size: { control: 'inline-radio', options: SIZES },
    mood: { control: 'inline-radio', options: MOODS },
  },
} satisfies Meta<typeof Titi>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { size: 'xl', mood: 'idle', live: false, label: undefined } };
export const Idle: Story = { args: { mood: 'idle', live: false } };
export const Working: Story = { args: { mood: 'working' } };
export const Attention: Story = { args: { mood: 'attention', live: false } };
export const Error: Story = { args: { mood: 'error', live: false } };
export const Done: Story = { args: { mood: 'done', live: false } };
export const Paused: Story = { args: { mood: 'paused', live: false } };

export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${MOODS.length}, max-content)`, gap: 'var(--ph-gap-section)', alignItems: 'end' }}>
      {SIZES.map((size) =>
        MOODS.map((mood) => <Titi key={`${size}-${mood}`} {...args} size={size} mood={mood} live={mood === 'working'} />),
      )}
    </div>
  ),
};
