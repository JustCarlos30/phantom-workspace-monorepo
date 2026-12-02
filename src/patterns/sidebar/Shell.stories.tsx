import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../../components/Button/Button';
import { Canvas } from '../canvas/Canvas';
import { defaultWorkspace, emptyWorkspace } from '../canvas/fixtures';
import type { CanvasWorkspace } from '../canvas/types';
import { Sidebar } from './Sidebar';
import { projects, sessions, usage } from './fixtures';
import type { SidebarSession } from './model';

interface ShellProps {
  workspace: CanvasWorkspace;
  sessions: SidebarSession[];
}

/** Ventana de Phantom Workspace: barra lateral flotante sobre el lienzo del proyecto. */
function Shell({ workspace, sessions: list }: ShellProps) {
  const [activeProjectId, setActiveProjectId] = useState('design');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const active = projects.find((project) => project.id === activeProjectId);
  const ambient = active?.ambient;
  return (
    <div
      data-ambient={ambient}
      style={{
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr)',
        gap: 'var(--ph-space-8)',
        boxSizing: 'border-box',
        height: '100vh',
        padding: 'var(--ph-space-8)',
        background: 'var(--ph-canvas-ambient), var(--ph-canvas)',
      }}
    >
      <Sidebar
        projects={projects}
        sessions={list}
        activeProjectId={activeProjectId}
        onProjectChange={(id) => projects.some((project) => project.id === id) && setActiveProjectId(id)}
        selectedId={selectedId}
        onSelect={setSelectedId}
        usage={usage}
      />
      <div style={{ minWidth: 0, borderRadius: 'var(--ph-radius-window)', overflow: 'hidden' }}>
        <Canvas
          workspace={{ ...workspace, name: active?.name ?? workspace.name, branch: active?.branch ?? workspace.branch }}
          emptyActions={
            <>
              <Button variant="primary" icon="plus">Nueva sesión</Button>
              <Button variant="ghost" icon="folder">Abrir carpeta</Button>
            </>
          }
        />
      </div>
    </div>
  );
}

const meta = {
  title: 'Examples/Primera pantalla',
  component: Shell,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { workspace: emptyWorkspace, sessions: [] },
  argTypes: { workspace: { control: false }, sessions: { control: false } },
} satisfies Meta<typeof Shell>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Proyecto recién abierto: Titi te recibe y la barra invita a la primera sesión. */
export const Default: Story = {};
/** Ya con trabajo: sesiones a la izquierda y el lienzo con las tareas. */
export const Working: Story = { args: { workspace: defaultWorkspace, sessions } };
