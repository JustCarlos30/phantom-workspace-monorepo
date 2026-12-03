import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { projects } from './fixtures';
import { MATERIALS, Mesa, onMesa, TONES } from './Mesa.decorators';
import { TopBar } from './TopBar';

const meta = {
  title: 'Patterns/Mesa/TopBar',
  component: TopBar,
  tags: ['!autodocs'],
  decorators: [onMesa],
  args: { projects, activeProjectId: projects[0]!.id, onCommand: fn() },
  argTypes: {
    activeProjectId: { control: 'select', options: projects.map((project) => project.id) },
  },
} satisfies Meta<typeof TopBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { activeProjectId: projects[1]?.id ?? projects[0]!.id } };
/** Un solo proyecto abierto: el menú ofrece abrir otra carpeta. */
export const SingleProject: Story = { args: { projects: projects.slice(0, 1) } };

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
