import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useRef, useState, type CSSProperties } from 'react';
import { expect, fireEvent, within } from 'storybook/test';
import { Button } from '../../../components/Button/Button';
import { Tab, TabList, TabPanel, Tabs } from '../../../components/Tabs/Tabs';
import { Canvas, type CanvasHandle, type CanvasProps } from '../Canvas';
import type { CanvasHit } from '../engine/useSelection';
import storyStyles from './Canvas.stories.module.css';
import { createCanvasStore } from '../engine/canvasStore';
import {
  BLOCKED_TASK_ID,
  busyWorkspace,
  defaultWorkspace,
  emptyWorkspace,
  generateWorkspace,
  repoWorkspaces,
} from './fixtures';
import { nodeHeight } from '../layout';
import { TaskNode } from '../TaskNode';
import { CANVAS_STATUS_LABEL, CANVAS_STATUS_ORDER, type CanvasDetail } from '../types';

const meta = {
  title: 'Patterns/Canvas',
  component: Canvas,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  globals: { viewport: { value: 'window', isRotated: false } },
  args: { workspace: defaultWorkspace, showCancelled: false, background: 'dots', debug: false },
  argTypes: {
    defaultZoom: { control: { type: 'number', min: 0.1, max: 4, step: 0.05 } },
    showCancelled: { control: 'boolean' },
    background: { control: 'inline-radio', options: ['dots', 'lines', 'none'] },
    debug: { control: 'boolean' },
    reducedMotion: { control: 'boolean' },
    workspace: { control: false },
    defaultCamera: { control: false },
    store: { control: false },
    handleRef: { control: false },
  },
  decorators: [
    (Story, context) => (
      <div
        style={{
          height: context.parameters.fixedHeight === false ? 'auto' : context.viewMode === 'story' ? '100vh' : '40rem',
        }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Canvas>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Arranca ajustado (fit) con todo el trabajo, la card incluida, a la vista. */
export const Default: Story = {};

interface PlaygroundArgs extends CanvasProps {
  gridColor?: string;
  gridSize?: number;
  gridDot?: number;
  edgeColor?: string;
  edgeWidth?: number;
  regionFill?: string;
  canvasBackground?: string;
  motionScale?: number;
}

/** Sobrescribe en línea `--ph-canvas` y las variables `--ph-canvas-*`: juega sin tocar la paleta. */
export const Playground: StoryObj<PlaygroundArgs> = {
  args: { showCancelled: true, debug: true, gridSize: 24, gridDot: 1, edgeWidth: 1.5, motionScale: 1 },
  argTypes: {
    gridColor: { control: 'color', table: { category: 'Tokens' } },
    gridSize: { control: { type: 'range', min: 8, max: 96, step: 4 }, table: { category: 'Tokens' } },
    gridDot: { control: { type: 'range', min: 0.5, max: 4, step: 0.5 }, table: { category: 'Tokens' } },
    edgeColor: { control: 'color', table: { category: 'Tokens' } },
    edgeWidth: { control: { type: 'range', min: 0.5, max: 4, step: 0.5 }, table: { category: 'Tokens' } },
    regionFill: { control: 'color', table: { category: 'Tokens' } },
    canvasBackground: { control: 'color', table: { category: 'Tokens' } },
    motionScale: { control: { type: 'range', min: 0, max: 3, step: 0.25 }, table: { category: 'Tokens' } },
  },
  render: ({ gridColor, gridSize, gridDot, edgeColor, edgeWidth, regionFill, canvasBackground, motionScale, ...args }) => {
    const vars: Record<string, string> = {};
    if (gridColor) vars['--ph-canvas-grid-color'] = gridColor;
    if (gridSize !== undefined) vars['--ph-canvas-grid-size'] = `${gridSize}px`;
    if (gridDot !== undefined) vars['--ph-canvas-grid-dot'] = `${gridDot}px`;
    if (edgeColor) vars['--ph-canvas-edge-color'] = edgeColor;
    if (edgeWidth !== undefined) vars['--ph-canvas-edge-width'] = `${edgeWidth}px`;
    if (regionFill) vars['--ph-canvas-region-fill'] = regionFill;
    if (canvasBackground) vars['--ph-canvas'] = canvasBackground;
    if (motionScale !== undefined) vars['--ph-canvas-motion-scale'] = String(motionScale);
    return (
      <div style={{ ...(vars as CSSProperties), height: '100%' }}>
        <Canvas {...args} />
      </div>
    );
  },
};

export const Far: Story = { args: { defaultZoom: 0.5 } };

export const Mid: Story = { args: { defaultZoom: 1 } };

export const Near: Story = { args: { defaultZoom: 1.5 } };

export const Blocked: Story = {
  args: { defaultZoom: 1.5 },
  play: async ({ canvasElement }) => {
    const node = await within(canvasElement).findByRole('group', { name: /Bloqueada/ });
    node.focus();
    await expect(node).toHaveFocus();
  },
};

export const Empty: Story = {
  args: {
    workspace: emptyWorkspace,
    emptyActions: (
      <>
        <Button variant="primary" icon="plus">Nueva sesión</Button>
        <Button variant="ghost" icon="folder">Abrir carpeta</Button>
      </>
    ),
  },
};

export const Busy: Story = { args: { workspace: busyWorkspace, defaultZoom: 0.5 } };

const details: CanvasDetail[] = ['far', 'mid', 'near'];

export const Matrix: Story = {
  parameters: { fixedHeight: false },
  render: () => {
    const samples = CANVAS_STATUS_ORDER.flatMap((status) => {
      const found = defaultWorkspace.tasks.find((task) => task.status === status && task.kind === 'task');
      return found ? [found] : [];
    });
    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${details.length}, var(--ph-canvas-node-width))`,
          gap: 'var(--ph-space-16)',
          padding: 'var(--ph-space-16)',
          color: 'var(--ph-ink-2)',
          font: 'var(--ph-type-support)',
        }}
      >
        {samples.flatMap((task) =>
          details.map((detail) => (
            <div key={`${task.id}-${detail}`}>
              <div>
                {CANVAS_STATUS_LABEL[task.status]} · {detail}
              </div>
              <div style={{ height: nodeHeight(task, detail) }}>
                <TaskNode task={task} detail={detail} />
              </div>
            </div>
          )),
        )}
      </div>
    );
  },
};

export const Dots: Story = { args: { background: 'dots' } };

export const Lines: Story = { args: { background: 'lines' } };

export const NoBackground: Story = { args: { background: 'none' } };

/** Cámara lejos de lo bloqueado: aparecen indicadores en el borde. */
export const Attention: Story = {
  args: { defaultCamera: { x: -1700, y: 0, z: 1 } },
  play: async ({ canvasElement }) => {
    const indicator = await within(canvasElement).findByRole('button', { name: /bloqueada/ });
    await expect(indicator).toBeInTheDocument();
  },
};

function FlyToDemo(props: CanvasProps) {
  const handle = useRef<CanvasHandle>(null);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ display: 'flex', gap: 'var(--ph-gap-inline)', padding: 'var(--ph-space-8) var(--ph-inset-group)' }}>
        <Button size="sm" onPress={() => handle.current?.flyToTask(BLOCKED_TASK_ID)}>
          Volar a la bloqueada
        </Button>
        <Button size="sm" onPress={() => handle.current?.flyToTask('canvas-viewport')}>
          Volar a la card
        </Button>
        <Button size="sm" variant="ghost" onPress={() => handle.current?.fit()}>
          Ajustar
        </Button>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <Canvas {...props} handleRef={handle} />
      </div>
    </div>
  );
}

/** `flyTo`: aleja y acerca (van Wijk) hacia el destino; también con doble clic en un nodo. */
export const FlyTo: Story = {
  args: { defaultCamera: { x: 0, y: 0, z: 1.5 } },
  render: (args) => <FlyToDemo {...args} />,
};

const SELECTION_NODES = [
  { id: 'plan', title: 'Plan', x: 0, y: 0, width: 320, height: 220 },
  { id: 'login', title: 'Arreglar login', x: 380, y: 0, width: 320, height: 220 },
  { id: 'notas', title: 'Notas', x: 0, y: 280, width: 320, height: 220 },
  { id: 'pruebas', title: 'Pruebas', x: 380, y: 280, width: 320, height: 220 },
];

function SelectionDemo(args: CanvasProps) {
  const [nodes, setNodes] = useState(SELECTION_NODES);
  const [selection, setSelection] = useState<string[]>([]);
  const [last, setLast] = useState('Nada todavía');
  const titles = useRef(new Map(SELECTION_NODES.map((node) => [node.id, node.title])));
  /* El asa del conjunto es la cabecera (`<header>`) de cualquiera de los seleccionados. */
  const renderNode = useCallback(
    (id: string) => (
      <article className={storyStyles.free}>
        <header className={storyStyles.freehead}>{titles.current.get(id)}</header>
        <p className={storyStyles.freebody}>Mayús + clic lo suma; arrastra la cabecera para mover el conjunto.</p>
      </article>
    ),
    [],
  );
  const where = (hit: CanvasHit) => (hit.nodeId ? `sobre «${titles.current.get(hit.nodeId) ?? hit.nodeId}»` : `en el fondo (${Math.round(hit.x)}, ${Math.round(hit.y)})`);
  return (
    <div className={storyStyles.demo}>
      <p className={storyStyles.demobar} role="status" aria-label="Último gesto">
        {last}
      </p>
      <Canvas
        {...args}
        workspace={{ ...args.workspace, tasks: [] }}
        nodes={nodes}
        nodeCoordinates="plane"
        renderNode={renderNode}
        selection={selection}
        onSelectionChange={setSelection}
        onNodesMove={(ids, dx, dy) => {
          setNodes((all) => all.map((node) => (ids.includes(node.id) ? { ...node, x: node.x + dx, y: node.y + dy } : node)));
          setLast(`Movidos ${ids.length}: ${Math.round(dx)}, ${Math.round(dy)}`);
        }}
        onNodesRemove={(ids) => {
          setNodes((all) => all.filter((node) => !ids.includes(node.id)));
          setLast(`Borrados ${ids.length}`);
        }}
        onMenu={(hit) => setLast(`Menú ${where(hit)}`)}
        onPoint={(hit) => setLast(`Comentario ${where(hit)}`)}
      />
    </div>
  );
}

/**
 * Selección múltiple de nodos libres: Mayús + clic suma o quita, Mayús + arrastrar el fondo dibuja el marco,
 * la cabecera de un seleccionado mueve el conjunto (con imán; Alt lo suelta), las flechas lo desplazan y
 * Suprimir pide borrarlo. El clic derecho avisa con `onMenu`; con `tool="comment"`, un clic avisa con `onPoint`.
 */
export const Selection: Story = {
  render: (args) => <SelectionDemo {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    /* Los nodos libres se montan cuando el viewport ya se midió. */
    const head = (name: string) => canvas.findByText(name, { selector: 'header' });
    await fireEvent.pointerDown(await head('Plan'), { button: 0, shiftKey: true });
    await fireEvent.pointerDown(await head('Notas'), { button: 0, shiftKey: true });
    await expect(canvas.getByText('2 seleccionados')).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll('[data-picked]').length).toBe(2);
    /* Las flechas mueven el conjunto 8 px. */
    const plane = canvas.getByRole('group', { name: 'Plano de trabajo' });
    plane.focus();
    await fireEvent.keyDown(plane, { key: 'ArrowRight' });
    await expect(canvas.getByRole('status', { name: 'Último gesto' })).toHaveTextContent('Movidos 2: 8, 0');
    /* Mayús + clic sobre uno seleccionado lo saca. */
    await fireEvent.pointerDown(await head('Notas'), { button: 0, shiftKey: true });
    await expect(canvasElement.querySelectorAll('[data-picked]').length).toBe(0);
  },
};

/** Encuadre inicial sobre unos nodos (`defaultCamera={{ nodes }}`): lo que te necesita, sin bajar de 0,6. */
export const Focus: Story = { args: { defaultCamera: { nodes: [BLOCKED_TASK_ID] } } };

/** Cámara instantánea, sin inercia ni pulso. */
export const ReducedMotion: Story = { args: { reducedMotion: true } };

const stress100 = generateWorkspace({ seed: 100, count: 100, name: 'Stress 100' });
const stress500 = generateWorkspace({ seed: 500, count: 500, name: 'Stress 500' });
const stress1000 = generateWorkspace({ seed: 1000, count: 1000, name: 'Stress 1000' });

export const Stress100: Story = { args: { workspace: stress100, debug: true } };

export const Stress500: Story = { args: { workspace: stress500, debug: true } };

export const Stress1000: Story = { args: { workspace: stress1000, debug: true } };

const repoStore = createCanvasStore();

function MultiRepoDemo(props: CanvasProps) {
  const [repo, setRepo] = useState(repoWorkspaces[0]?.id ?? '');
  return (
    <Tabs variant="pill" className={storyStyles.repos} selectedKey={repo} onSelectionChange={(key) => setRepo(String(key))}>
      <TabList aria-label="Repos" className={storyStyles.repolist}>
        {repoWorkspaces.map((workspace) => (
          <Tab key={workspace.id} id={workspace.id}>
            {workspace.name}
          </Tab>
        ))}
      </TabList>
      {repoWorkspaces.map((workspace) => (
        <TabPanel key={workspace.id} id={workspace.id} className={storyStyles.repopanel}>
          <Canvas {...props} key={workspace.id} workspace={workspace} store={repoStore} />
        </TabPanel>
      ))}
    </Tabs>
  );
}

/** Diez repos, un canvas montado a la vez; cada repo restaura su cámara. */
export const MultiRepo: Story = {
  render: (args) => <MultiRepoDemo {...args} />,
};
