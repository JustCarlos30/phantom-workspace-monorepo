import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { Button } from '../../components/Button/Button';
import type { TitiMood } from '../../components/Titi/Titi';
import { Canvas, type CanvasHandle } from '../canvas/Canvas';
import { defaultWorkspace, emptyWorkspace } from '../canvas/fixtures';
import { busySessions, projects, sessions as someSessions } from '../sidebar/fixtures';
import { needsYou, type SidebarSession } from '../sidebar/model';
import { Dock } from './Dock';
import { mapItems, providers } from './fixtures';
import type { Material, Tone } from './Mesa.decorators';
import styles from './Mesa.stories.module.css';
import { SessionRail } from './SessionRail';
import { TopBar } from './TopBar';

type Scene = 'vacia' | 'trabajando' | 'cargada';

interface MesaProps {
  scene: Scene;
  /** Abre todos los bloques de la barra. */
  expanded?: boolean;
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
function Mesa({ scene, material, tone = 'deep', expanded = false }: MesaProps) {
  const [activeProjectId, setActiveProjectId] = useState('design');
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
        workspace={{ ...workspace, name: project.name, branch: project.branch }}
        emptyActions={<Button variant="ghost" icon="folder">Abrir otra carpeta</Button>}
      />
      <SessionRail
        className={styles.rail}
        projects={projects}
        sessions={list}
        mapItems={scene === 'vacia' ? [] : mapItems}
        providers={providers}
        defaultExpanded={expanded ? ['attention', 'working', 'rest', 'map', 'providers'] : undefined}
        selectedId={selectedId}
        onSelect={setSelectedId}
      />
      <TopBar
        className={styles.top}
        projects={projects}
        activeProjectId={activeProjectId}
        onProjectChange={(id) => projects.some((item) => item.id === id) && setActiveProjectId(id)}
        onZoomIn={() => canvas.current?.zoomBy(1.2)}
        onZoomOut={() => canvas.current?.zoomBy(1 / 1.2)}
        onFit={() => canvas.current?.fit()}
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
  },
} satisfies Meta<typeof Mesa>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Trabajando, en satín. */
export const Default: Story = {};
export const Playground: Story = { args: { scene: 'cargada' } };
/** Proyecto recién abierto: el Titi grande es el de la escena; el dock no lleva otro. */
export const Vacia: Story = { args: { scene: 'vacia' } };
/** Los mismos instrumentos en sólido, para comparar con el vidrio. */
export const Solido: Story = { args: { material: 'solid' } };
/** Vidrio en los tres instrumentos, para comparar. */
export const Vidrio: Story = { args: { material: 'glass' } };
/** Satín: opaco, con el color del proyecto en el brillo de arriba y un canto de luz. Para lo que se queda en pantalla. */
export const Satin: Story = { args: { material: 'satin' } };
/** Más de veinte sesiones: la barra no hace scroll, resume lo que reposa y cuenta lo que sobra. */
export const Cargada: Story = { args: { scene: 'cargada' } };
/** Satín teñido por el color del proyecto. */
export const TonoProyecto: Story = { args: { tone: 'ambient' } };
/** Satín en el índigo de Titi: el color de Phantom, igual en todos los proyectos. */
export const TonoTiti: Story = { args: { tone: 'titi' } };
/** Satín neutro, el gris de antes, para comparar. */
export const TonoNeutro: Story = { args: { tone: 'neutral' } };
/** Todos los bloques abiertos: lo que reposa, lo que hay en el mapa y los proveedores con su uso. */
export const BloquesAbiertos: Story = { args: { expanded: true } };
