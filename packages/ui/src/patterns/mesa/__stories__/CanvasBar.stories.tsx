import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useRef, useState } from 'react';
import { fn } from 'storybook/test';
import { Canvas, type CanvasFreeNode, type CanvasHandle } from '../../canvas/Canvas';
import { emptyWorkspace } from '../../canvas/__stories__/fixtures';
import type { Rect } from '../../canvas/engine/camera';
import * as demoSessions from '../../session/__stories__/fixtures';
import { sessionAttention, sessionSlot } from '../../session/mesa';
import { sessionState, type Session } from '../../session/model';
import { SessionNode } from '../../session/SessionNode';
import { CanvasBar, type CanvasBarProps } from '../CanvasBar';
import { TOOL_COMMANDS, type CanvasTool, type CommandId } from '../commands';
import { CommandProvider, type CommandHandlers } from '../CommandProvider';
import { mapItems, projects } from './fixtures';
import { MATERIALS, Mesa } from './Mesa.decorators';
import { Minimap, useCanvasMinimap, type MinimapItem, type MinimapMeta } from '../Minimap';
import type { SidebarAmbient } from '../model';

/** Color del proyecto de una sesión; las que no dicen proyecto son de este repo. */
const toneOf = (session: Session): SidebarAmbient =>
  projects.find((project) => project.name === session.project?.name)?.ambient ?? 'purple';

const metaOf = (session: Session): MinimapMeta => ({
  kind: 'session',
  tone: toneOf(session),
  status: sessionState(session).tone,
  label: session.title,
});

/* El plano de la mesa cargada: las sesiones de las fixtures en su rejilla y, a la derecha, los objetos del
   lienzo (navegador, nota, editor, terminal) con el tamaño de un panel. */
const SESSIONS = demoSessions.allSessions.slice(0, 12);
const COLUMNS = 4;
const OBJECT = { width: 480, height: 320 };
const objectsLeft = COLUMNS * (sessionSlot(1).x - sessionSlot(0).x);
const MAP_ITEMS: MinimapItem[] = [
  ...SESSIONS.map((session, index) => ({ id: session.id, ...sessionSlot(index, COLUMNS), ...metaOf(session) })),
  ...mapItems.map((item, index) => ({
    id: item.id,
    x: objectsLeft + (index % 2) * (OBJECT.width + 48),
    y: Math.floor(index / 2) * (OBJECT.height + 48),
    ...OBJECT,
    kind: 'object' as const,
    tone: projects.find((project) => project.id === item.projectId)?.ambient ?? 'purple',
    label: item.title,
  })),
];
/** Lo que se ve: una ventana de 1440 × 900 al 50 %, arriba a la izquierda. */
const VIEW: Rect = { x: 0, y: 0, width: 2880, height: 1800 };

const meta = {
  title: 'Patterns/Mesa/CanvasBar',
  component: CanvasBar,
  tags: ['!autodocs'],
  decorators: [
    (Story) => (
      <Mesa>
        <div style={{ display: 'flex', alignItems: 'flex-end', minHeight: 'calc(var(--ph-width-popover) + var(--ph-gap-section))' }}>
          <Story />
        </div>
      </Mesa>
    ),
  ],
  args: {
    tool: 'select',
    minimapOpen: true,
    minimap: <Minimap items={MAP_ITEMS} view={VIEW} onNavigate={fn()} onActivate={fn()} name="Sesiones en el lienzo" />,
    onCommand: fn(),
  },
  argTypes: {
    tool: { control: 'inline-radio', options: ['select', 'hand', 'comment'] },
    minimap: { control: false },
  },
} satisfies Meta<typeof CanvasBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Con estado: las herramientas, el minimapa y su marco responden como en la mesa. */
function Live(args: CanvasBarProps) {
  const [tool, setTool] = useState<CanvasTool>(args.tool ?? 'select');
  const [open, setOpen] = useState(args.minimapOpen ?? true);
  const [view, setView] = useState(VIEW);
  const center = (x: number, y: number) => setView((current) => ({ ...current, x: x - current.width / 2, y: y - current.height / 2 }));
  const onCommand = (id: CommandId) => {
    const next = (Object.keys(TOOL_COMMANDS) as CanvasTool[]).find((key) => TOOL_COMMANDS[key] === id);
    if (next) setTool(next);
    if (id === 'view.minimap') setOpen((value) => !value);
    args.onCommand?.(id);
  };
  return (
    <CanvasBar
      {...args}
      tool={tool}
      minimapOpen={open}
      onCommand={onCommand}
      minimap={
        <Minimap
          items={MAP_ITEMS}
          view={view}
          onNavigate={center}
          onActivate={(id) => {
            const item = MAP_ITEMS.find((entry) => entry.id === id);
            if (item) center(item.x + item.width / 2, item.y + item.height / 2);
          }}
          name="Sesiones en el lienzo"
        />
      }
    />
  );
}

export const Default: Story = {};

/** Pulsa las herramientas, el minimapa y dentro del mapa: el marco va donde pulsas o arrastras. */
export const Playground: Story = { render: (args) => <Live {...args} /> };

/** La ayuda abierta: los atajos que se ofrecen, sacados del registro. */
export const Help: Story = { args: { helpOpen: true, minimapOpen: false } };

/** Sin minimapa (`minimap` sin pasar): solo herramientas y ayuda. */
export const WithoutMinimap: Story = { args: { minimap: undefined } };

/** Herramienta Mano elegida. */
export const HandTool: Story = { args: { tool: 'hand' } };

/** Un lienzo nuevo: solo el marco de la vista. */
export const EmptyMap: Story = {
  args: { minimap: <Minimap items={[]} view={{ x: 0, y: 0, width: 1440, height: 900 }} onNavigate={fn()} name="Mesa" /> },
};

/** Material × tono. */
export const Matrix: Story = {
  decorators: [],
  render: (args) => (
    <div style={{ display: 'grid', gap: 'var(--ph-gap-related)' }}>
      {MATERIALS.map((material) => (
        <Mesa key={material} material={material}>
          <CanvasBar {...args} />
        </Mesa>
      ))}
    </div>
  ),
};

/**
 * En el lienzo de verdad: el minimapa lee las cajas del `Canvas` y sigue su cámara en cada fotograma. S, H
 * y C cambian la herramienta (con Mano, arrastrar sobre una sesión mueve el lienzo), M oculta el mapa y ?
 * abre la ayuda.
 */
function OnCanvas() {
  const canvas = useRef<CanvasHandle>(null);
  const [tool, setTool] = useState<CanvasTool>('select');
  const [open, setOpen] = useState(true);
  const [help, setHelp] = useState(false);
  const nodes = useMemo<CanvasFreeNode[]>(
    () =>
      SESSIONS.map((session, index) => ({
        id: session.id,
        ...sessionSlot(index, COLUMNS),
        attention: sessionAttention(session),
        render: (detail) => <SessionNode session={session} detail={detail} />,
      })),
    [],
  );
  const metas = useMemo(() => new Map(SESSIONS.map((session) => [session.id, metaOf(session)])), []);
  const minimap = useCanvasMinimap(canvas, metas);
  const handlers = useMemo<CommandHandlers>(
    () => ({
      'tool.select': () => setTool('select'),
      'tool.hand': () => setTool('hand'),
      'tool.comment': () => setTool('comment'),
      'view.minimap': () => setOpen((value) => !value),
      'help.shortcuts': () => setHelp((value) => !value),
    }),
    [],
  );
  return (
    <CommandProvider handlers={handlers}>
      <div data-ambient="purple" data-material="satin" data-satin="neutral" style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', background: 'var(--ph-canvas)' }}>
        <Canvas
          handleRef={canvas}
          chrome="none"
          tool={tool}
          workspace={{ ...emptyWorkspace, name: 'phantom_workspace_refactor', branch: 'main' }}
          nodes={nodes}
          defaultZoom={0.4}
          style={{ position: 'absolute', inset: 0 }}
        />
        <CanvasBar
          tool={tool}
          minimap={<Minimap {...minimap} name="Sesiones en el lienzo" />}
          minimapOpen={open}
          helpOpen={help}
          onHelpOpenChange={setHelp}
          style={{ position: 'absolute', right: 'var(--ph-inset-float)', bottom: 'var(--ph-inset-float)', zIndex: 'var(--ph-z-float)' }}
        />
      </div>
    </CommandProvider>
  );
}

export const InCanvas: Story = {
  decorators: [],
  parameters: { layout: 'fullscreen' },
  render: () => <OnCanvas />,
};
