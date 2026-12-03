import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useRef, useState } from 'react';
import { Button } from '../../components/Button/Button';
import type { TitiMood } from '../../components/Titi/Titi';
import { Canvas, type CanvasHandle } from '../canvas/Canvas';
import { defaultWorkspace, emptyWorkspace } from '../canvas/fixtures';
import { needsYou, type SidebarSession } from './model';
import { CommandProvider, type CommandHandlers } from './CommandProvider';
import { Dock } from './Dock';
import { busySessions, mapItems, projects, providers, sessions as someSessions } from './fixtures';
import type { Material, Tone } from './Mesa.decorators';
import styles from './Mesa.stories.module.css';
import { SessionRail } from './SessionRail';
import { TopBar } from './TopBar';

type Scene = 'vacia' | 'trabajando' | 'cargada';

interface MesaProps {
  scene: Scene;
  material: Material;
  /** Tono del satín. */
  tone?: Tone;
}

const SESSIONS: Record<Scene, SidebarSession[]> = { vacia: [], trabajando: someSessions, cargada: busySessions };

function moodOf(list: SidebarSession[]): TitiMood {
  if (list.some(needsYou)) return 'attention';
  if (list.some((session) => session.status === 'working')) return 'working';
  return 'idle';
}

/** La voz dice qué se hace ahora; la cuenta de lo que te necesita ya está en la bandeja. */
function voiceOf(list: SidebarSession[]): string {
  const working = list.find((session) => session.status === 'working');
  if (working) return `Escribiendo · ${working.title}`;
  return list.some(needsYou) ? 'Esperándote' : 'Todo en orden';
}

/**
 * La mesa: el lienzo ocupa toda la ventana y es el único fondo. Encima flotan tres instrumentos, cada
 * uno con una sola pregunta: sesiones (¿quién trabaja y quién me necesita?), barra superior (¿dónde
 * estoy?) y dock (¿qué hago ahora?). Un solo Titi por escena.
 */
function Mesa({ scene, material, tone = 'deep' }: MesaProps) {
  const [activeProjectId, setActiveProjectId] = useState('design');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const canvas = useRef<CanvasHandle>(null);
  const list = SESSIONS[scene];
  const project = projects.find((item) => item.id === activeProjectId) ?? projects[0]!;
  const workspace = scene === 'vacia' ? emptyWorkspace : defaultWorkspace;
  const empty = workspace.tasks.length === 0;
  const pending = useMemo(() => list.filter(needsYou), [list]);
  /* Lo que hace cada comando en esta escena. Lo que la escena no puede simular no tiene manejador y no se
     ofrece (por ejemplo, detener una sesión). */
  const handlers = useMemo<CommandHandlers>(
    () => ({
      'inbox.next': () => {
        const at = pending.findIndex((session) => session.id === selectedId);
        const next = pending[(at + 1) % pending.length];
        if (next) setSelectedId(next.id);
      },
      'session.open': (ctx) => ctx.session && setSelectedId(ctx.session.id),
      'view.zoom-in': () => canvas.current?.zoomBy(1.2),
      'view.zoom-out': () => canvas.current?.zoomBy(1 / 1.2),
      'view.fit': () => canvas.current?.fit(),
    }),
    [pending, selectedId],
  );
  return (
    <CommandProvider handlers={handlers} context={{ pending: pending.length }}>
      <div
        className={styles.mesa}
        data-ambient={project.ambient} data-material={material} data-satin={tone}
        data-canvas={tone === 'deep' ? 'deep' : undefined}
      >
        <Canvas
          className={styles.table}
          chrome="none"
          handleRef={canvas}
          workspace={{ ...workspace, name: project.name, branch: project.branch }}
          emptyActions={<Button variant="ghost" icon="folder">Abrir otra carpeta</Button>}
        />
        <SessionRail
          className={styles.rail}
          projects={projects}
          sessions={list}
          mapItems={scene === 'vacia' ? [] : mapItems}
          providers={providers}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
        <TopBar
          className={styles.top}
          projects={projects}
          activeProjectId={activeProjectId}
          onProjectChange={(id) => projects.some((item) => item.id === id) && setActiveProjectId(id)}
          onZoomIn={() => handlers['view.zoom-in']?.({})}
          onZoomOut={() => handlers['view.zoom-out']?.({})}
          onFit={() => handlers['view.fit']?.({})}
        />
        <Dock className={styles.dock} titi={!empty} mood={moodOf(list)} voice={voiceOf(list)} pending={pending.length} />
      </div>
    </CommandProvider>
  );
}

const meta = {
  title: 'Examples/Mesa',
  component: Mesa,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { scene: 'trabajando', material: 'satin', tone: 'deep' },
  argTypes: {
    scene: { control: 'inline-radio', options: ['vacia', 'trabajando', 'cargada'] },
    material: { control: 'inline-radio', options: ['glass', 'satin', 'solid'] },
    tone: { control: 'inline-radio', options: ['deep', 'titi', 'ambient', 'neutral'] },
  },
} satisfies Meta<typeof Mesa>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Trabajando, en satín profundo. Material y tono se cambian desde los controles del Playground. */
export const Default: Story = {};
export const Playground: Story = { args: { scene: 'cargada' } };
/** Proyecto recién abierto: el Titi grande es el de la escena; el dock no lleva otro. */
export const Vacia: Story = { args: { scene: 'vacia' } };
/** Más de veinte sesiones: cada sección muestra unas filas y lo que no cabe se desplaza en la barra. */
export const Cargada: Story = { args: { scene: 'cargada' } };
