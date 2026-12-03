import type { Meta, StoryObj } from '@storybook/react-vite';
import { ProjectMark, type ProjectMarkTone } from './ProjectMark';

const TONES: ProjectMarkTone[] = ['blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'cyan'];

const meta = {
  title: 'Components/ProjectMark',
  component: ProjectMark,
  tags: ['!autodocs'],
  args: { tone: 'blue', size: 'md' },
  argTypes: {
    tone: { control: 'select', options: TONES },
    size: { control: 'inline-radio', options: ['sm', 'md'] },
  },
} satisfies Meta<typeof ProjectMark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { tone: 'orange' } };
export const Small: Story = { args: { size: 'sm' } };
/** Sola, sin el nombre al lado: con `label`. */
export const Labelled: Story = { args: { label: 'Proyecto phantom-workspace' } };

/** Tono × tamaño. */
export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${TONES.length}, max-content)`, gap: 'var(--ph-gap-related)', alignItems: 'center' }}>
      {(['md', 'sm'] as const).flatMap((size) => TONES.map((tone) => <ProjectMark key={`${size}-${tone}`} {...args} tone={tone} size={size} />))}
    </div>
  ),
};
