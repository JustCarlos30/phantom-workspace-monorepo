import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { ContextSheet, type ContextTab } from '../ContextSheet';
import { context, emptyRepo, withProposals } from './fixtures';
import { ALL, type ContextData } from '../model';

const DATA = { todos: context, propuestas: withProposals, vacio: emptyRepo } satisfies Record<string, ContextData>;

/** Las fixtures son del 2026-12-04: las fechas se leen contra ese día. */
const NOW = new Date('2026-12-04T23:00:00Z');

interface FrameProps {
  /** Con escritura: cada memoria vigente ofrece corregir y retirar. `conflicto` rechaza como cuando otra sesión la cambió antes. */
  writes?: 'ok' | 'conflicto';
  data: keyof typeof DATA;
  project: string;
  tab: ContextTab;
  open: boolean;
}

/** La mesa reducida a lo que abre la hoja: el comando de Phantom («/contexto»). */
function Frame({ data, project, tab, open: initial, writes }: FrameProps) {
  const write = () => new Promise<void>((resolve, reject) => setTimeout(() => (writes === 'conflicto' ? reject(new Error('Otra sesión cambió esta memoria antes: no se guardó. Vuelve a leerla.')) : resolve()), 400));
  const [open, setOpen] = useState(initial);
  useEffect(() => setOpen(initial), [initial]);
  return (
    <div style={{ minHeight: '100vh', padding: 48, boxSizing: 'border-box' }}>
      <Button variant="secondary" icon="database" onPress={() => setOpen(true)}>
        Contexto
      </Button>
      <ContextSheet
        key={`${data}-${project}-${tab}`}
        data={DATA[data]}
        defaultProject={project}
        defaultTab={tab}
        isOpen={open}
        onClose={() => setOpen(false)}
        onOpenAgentSettings={() => undefined}
        {...(writes ? { onEditMemory: write, onRetireMemory: write } : {})}
        now={NOW}
      />
    </div>
  );
}

const PROJECTS = [ALL, ...context.projects.map((project) => project.id)];

const meta = {
  title: 'Patterns/Context/Sheet',
  component: Frame,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { data: 'todos', project: ALL, tab: 'memory', open: true },
  argTypes: {
    data: { control: 'select', options: Object.keys(DATA) },
    project: { control: 'select', options: PROJECTS },
    tab: { control: 'inline-radio', options: ['memory', 'skills', 'documents'] },
    open: { control: 'boolean' },
  },
} satisfies Meta<typeof Frame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Todos los proyectos: 13 memorias vivas, arriba las que perdieron su fuente, y las propuestas del harness y de la app. */
export const Default: Story = {};

export const Playground: Story = {};

/** phantom-workspace: 7 memorias, una dice ser vigente con su documento borrado, y dos propuestas. */
export const Proyecto: Story = { args: { project: 'phantom-workspace' } };

/** Este repo tal cual: 0 memorias. Lo que sabe vive en 8 documentos que nadie lee. */
export const SinMemoria: Story = { args: { data: 'vacio', project: 'phantom_workspace_refactor' } };

/** Este repo con la primera propuesta colgada: un proceso que cada brief repite a mano. */
export const PorConsolidar: Story = { args: { data: 'propuestas', project: 'phantom_workspace_refactor' } };

/** Skills por origen, con los conflictos reales: catálogo atrasado, dos sin publicar y la copia de Claude Code distinta. */
export const Skills: Story = { args: { tab: 'skills' } };

/** Los .md de este repo, cada uno con su propuesta: a memoria, a skill o se queda. */
export const Documentos: Story = { args: { project: 'phantom_workspace_refactor', tab: 'documents' } };

/** Un proyecto con skills propias: las generales más las suyas, sin las de otros proyectos. */
export const SkillsDeProyecto: Story = { args: { project: 'phantom-workspace', tab: 'skills' } };

/** Cerrada: pulsa «Contexto». */
export const Cerrada: Story = { args: { open: false } };

/** Con escritura conectada: al abrir una memoria vigente se puede corregir o retirar, con motivo y confirmación. */
export const Editable: Story = { args: { project: 'phantom-workspace', writes: 'ok' } };

/** La escritura se rechaza (otra sesión cambió la memoria): el motivo se dice en el formulario y lo escrito sigue ahí. */
export const EscrituraRechazada: Story = { args: { project: 'phantom-workspace', writes: 'conflicto' } };
