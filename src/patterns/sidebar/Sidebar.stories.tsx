import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Sidebar, type SidebarProps } from './Sidebar';
import { busySessions, projects, sessions, usage } from './fixtures';
import type { SidebarGrouping } from './model';

/** Estado interactivo: seleccionar, agrupar, contraer y cambiar de proyecto funcionan en el lienzo de Storybook. */
function Live(args: SidebarProps) {
  const [selectedId, setSelectedId] = useState<string | null>(args.selectedId ?? null);
  const [grouping, setGrouping] = useState<SidebarGrouping>(args.grouping ?? 'state');
  const [collapsed, setCollapsed] = useState(args.collapsed ?? false);
  const [activeProjectId, setActiveProjectId] = useState(args.activeProjectId);
  const [view, setView] = useState<SidebarProps['view']>(null);
  const ambient = args.projects.find((project) => project.id === activeProjectId)?.ambient;
  return (
    <div
      data-ambient={ambient}
      style={{ display: 'flex', boxSizing: 'border-box', height: '100%', padding: 'var(--ph-space-8)', background: 'var(--ph-canvas-ambient), var(--ph-canvas)' }}
    >
      <Sidebar
        {...args}
        selectedId={selectedId}
        onSelect={setSelectedId}
        grouping={grouping}
        onGroupingChange={setGrouping}
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        activeProjectId={activeProjectId}
        onProjectChange={(id) => args.projects.some((project) => project.id === id) && setActiveProjectId(id)}
        view={view}
        onSearch={() => setView(view === 'search' ? null : 'search')}
        onInbox={() => setView(view === 'inbox' ? null : 'inbox')}
      />
    </div>
  );
}

const meta = {
  title: 'Patterns/Sidebar',
  component: Sidebar,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { projects, sessions, activeProjectId: 'design', grouping: 'state', collapsed: false, usage, host: 'connected', selectedId: 's1' },
  argTypes: {
    grouping: { control: 'inline-radio', options: ['state', 'project'] },
    host: { control: 'inline-radio', options: ['connected', 'reconnecting', 'offline'] },
    collapsed: { control: 'boolean' },
    activeProjectId: { control: 'select', options: projects.map((project) => project.id) },
    projects: { control: false },
    sessions: { control: false },
    usage: { control: false },
  },
  decorators: [
    (Story, context) => (
      <div style={{ height: context.viewMode === 'story' ? '100vh' : '44rem' }}>
        <Story />
      </div>
    ),
  ],
  render: (args) => <Live key={`${args.grouping}-${args.collapsed}-${args.activeProjectId}`} {...args} />,
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Por estado: lo que te necesita arriba, luego lo que trabaja y al final lo que reposa. */
export const Default: Story = {};
export const Playground: Story = { args: { grouping: 'project', host: 'reconnecting' } };
/** Por proyecto: el activo primero; cada proyecto dice cuántas sesiones te necesitan. */
export const ByProject: Story = { args: { grouping: 'project' } };
/** Riel: una ficha por sesión con su Titi; el límite más cargado y la configuración abajo. */
export const Collapsed: Story = { args: { collapsed: true } };
export const Empty: Story = { args: { sessions: [], usage: [] } };
export const Busy: Story = { args: { sessions: busySessions } };
export const Offline: Story = { args: { host: 'offline' } };

export const Matrix: Story = {
  render: (args) => (
    <div style={{ display: 'flex', gap: 'var(--ph-gap-group)', height: '100%' }}>
      <Live {...args} grouping="state" />
      <Live {...args} grouping="project" />
      <Live {...args} collapsed />
      <Live {...args} sessions={[]} usage={[]} />
    </div>
  ),
};
