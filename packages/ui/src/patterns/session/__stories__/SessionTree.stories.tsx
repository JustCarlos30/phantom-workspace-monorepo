import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState, type CSSProperties } from 'react';
import { SESSION_NODE_SIZE, SessionNode } from '../SessionNode';
import { SessionTree } from '../SessionTree';
import { movePhase, type SessionTreeData } from '../tree';
import * as trees from './treeFixtures';

const TREES = {
  organizadora: trees.organizadora,
  cadena: trees.cadena,
  fundamentos: trees.fundamentos,
  fundamentosAceptada: trees.fundamentosAceptada,
  revision: trees.revision,
  arbol: trees.arbol,
  vistaPrevia: trees.vistaPrevia,
  vistaDormida: trees.vistaDormida,
  vistaLevantando: trees.vistaLevantando,
} satisfies Record<string, SessionTreeData>;

type TreeKey = keyof typeof TREES;

/** Ancho útil del nodo cercano: la caja menos su relleno de grupo. */
const box: CSSProperties = {
  width: SESSION_NODE_SIZE.width,
  boxSizing: 'border-box',
  background: 'var(--ph-surface)',
  border: 'var(--ph-line) solid var(--ph-border)',
  borderRadius: 'var(--ph-radius-panel)',
  boxShadow: 'var(--ph-shadow-raised)',
  overflow: 'hidden',
};

interface FrameProps {
  tree: TreeKey;
  defaultExpanded?: boolean;
}

/** El árbol suelto, en el ancho del nodo y vivo: las fases se mueven como lo haría el host. */
function Frame({ tree, defaultExpanded = true }: FrameProps) {
  const [data, setData] = useState<SessionTreeData>(TREES[tree]);
  useEffect(() => setData(TREES[tree]), [tree]);
  return (
    <div style={box}>
      <SessionTree
        key={tree}
        data={data}
        defaultExpanded={defaultExpanded}
        onPhase={(id, move) => setData((current) => ({ ...current, phases: movePhase(current.phases ?? [], id, move) }))}
        onPhasesReorder={(ids) => setData((current) => ({ ...current, phases: ids.map((id) => current.phases!.find((phase) => phase.id === id)!) }))}
        onLaunchAction={() => {}}
        onOpen={() => {}}
        onOrigin={() => {}}
      />
    </div>
  );
}

const meta = {
  title: 'Patterns/Session/SessionTree',
  component: Frame,
  tags: ['!autodocs'],
  parameters: { layout: 'centered' },
  args: { tree: 'organizadora', defaultExpanded: true },
  argTypes: {
    tree: { control: 'select', options: Object.keys(TREES) },
    defaultExpanded: { control: 'boolean' },
  },
} satisfies Meta<typeof Frame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** La Organizadora: sus seis fases (se arrastran o se mueven desde el menú), una tarea, un proceso y doce encargos en tres proyectos. */
export const Default: Story = {};
export const Playground: Story = {};

/**
 * «Cadena de sesiones y avisos»: vino de la Organizadora y lanzó una card de seis hijos. Todos entregaron,
 * pero la verificación conjunta agotó su tiempo: la card lleva más de 8 h bloqueada y sube como «Sin avances».
 */
export const CardBlocked: Story = { args: { tree: 'cadena' } };

/** La card de los fundamentos en marcha: un hijo entregó, otro trabaja (su raíl respira) y el tercero espera su entrega. */
export const CardRunning: Story = { args: { tree: 'fundamentos' } };

/** La misma card aceptada: aceptada no es integrada, va en neutro. */
export const CardAccepted: Story = { args: { tree: 'fundamentosAceptada' } };

/** Un subagente revisor en segundo plano y el encargo que salió de su revisión. */
export const SubagentAndHandoff: Story = { args: { tree: 'revision' } };

/** Esta sesión: encargo de la Organizadora y su Storybook propio levantado con `env up vista`. */
export const Service: Story = { args: { tree: 'arbol' } };

/** La vista previa de la sesión: fila fija bajo la cabecera, con su host, que lleva al navegador. «En vivo» es del proyecto. */
export const Preview: Story = { args: { tree: 'vistaPrevia' } };

/** La vista se durmió al pasar el tope de 4 vistas vivas: la fila dice «Despertar». */
export const PreviewAsleep: Story = { args: { tree: 'vistaDormida' } };

/** Levantando: aún no hay a dónde ir. Se ve con el árbol plegado. */
export const PreviewStarting: Story = { args: { tree: 'vistaLevantando', defaultExpanded: false } };

/** Cerrado: una línea con la fase en curso y cuánto te espera. Así nace si nada te espera. */
export const Collapsed: Story = { args: { tree: 'organizadora', defaultExpanded: false } };

/** En su hueco: el árbol ocupa la franja de plan del nodo cercano y el hilo se queda con el resto. */
export const InTheNode: Story = {
  parameters: { layout: 'centered' },
  render: () => (
    <div style={{ ...SESSION_NODE_SIZE }}>
      <SessionNode session={trees.cadenaSession} detail="near" tree={<SessionTree data={trees.cadena} onOpen={() => {}} onLaunchAction={() => {}} onOrigin={() => {}} />} />
    </div>
  ),
};
