import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { Button } from '../../components/Button/Button';
import type { ProjectMarkVariant } from '../../components/ProjectMark/ProjectMark';
import type { TitiMood } from '../../components/Titi/Titi';
import { Canvas, type CanvasHandle } from '../canvas/Canvas';
import { defaultWorkspace, emptyWorkspace } from '../canvas/fixtures';
import { needsYou, type SidebarSession } from './model';
import { Dock } from './Dock';
import { busySessions, mapItems, projects, providers, sessions as someSessions } from './fixtures';
import type { Material, Tone } from './Mesa.decorators';
import styles from './Mesa.stories.module.css';
import { SessionRail } from './SessionRail';
import { bindCanvasView, TopBar } from './TopBar';

type Scene = 'vacia' | 'trabajando' | 'cargada';

interface MesaProps {
  scene: Scene;
  material: Material;
  /** Tono del satín. */
  tone?: Tone;
  /** Marca de los proyectos en la barra superior. */
  mark?: ProjectMarkVariant;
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
function Mesa({ scene, material, tone = 'deep', mark = 'monogram' }: MesaProps) {
  const [activeProjectId, setActiveProjectId] = useState('design');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>();
  const canvas = useRef<CanvasHandle>(null);
  const list = SESSIONS[scene];
  const project = projects.find((item) => item.id === activeProjectId) ?? projects[0]!;
  const workspace = scene === 'vacia' ? emptyWorkspace : defaultWorkspace;
  const empty = workspace.tasks.length === 0;
  return (
    <div
      className={styles.mesa}
      data-ambient={project.ambient} data-material={material} data-satin={tone}
      data-canvas={tone === 'deep' ? 'deep' : undefined}
    >
      <Canvas
        className={styles.table}
        chrome="none"
        handleRef={canvas}
        onZoomChange={setZoom}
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
        onProjectChange={setActiveProjectId}
        onOpenFolder={() => {}}
        zoom={zoom}
        mark={mark}
        onViewAction={bindCanvasView(canvas)}
      />
      <Dock className={styles.dock} titi={!empty} mood={moodOf(list)} voice={voiceOf(list)} pending={list.filter(needsYou).length} />
    </div>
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
    mark: { control: 'inline-radio', options: ['monogram', 'folder', 'avatar'] },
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
