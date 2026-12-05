import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, useMemo, useState, type CSSProperties } from 'react';
import { fn } from 'storybook/test';
import { Button } from '../../../components/Button/Button';
import { collectCss, downloadTaskHtml, taskHtml, taskMarkup } from '../exportHtml';
import { blockedCard, completedCard, directTask, repairedChild } from './fixtures';
import { taskTitle, type TaskRecord } from '../model';
import { TaskSheet } from '../TaskSheet';

const TASKS = {
  bloqueada: blockedCard,
  completada: completedCard,
  directa: directTask,
  hijo: repairedChild,
} satisfies Record<string, TaskRecord>;

type TaskKey = keyof typeof TASKS;

interface FrameProps {
  task: TaskKey;
  /** Abierta al cargar. Cerrada, pulsa «Abrir la ficha». */
  open: boolean;
  onOpenReview?: () => void;
}

/** La mesa reducida a un botón que abre la ficha. */
function Frame({ task: key, open, onOpenReview }: FrameProps) {
  const task = TASKS[key];
  const [isOpen, setOpen] = useState(open);
  useLayoutEffect(() => setOpen(open), [open, key]);
  const frame: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' };
  return (
    <main style={frame}>
      <Button variant="secondary" onPress={() => setOpen(true)}>
        Abrir la ficha de «{taskTitle(task, 40)}»
      </Button>
      <TaskSheet key={key} task={task} isOpen={isOpen} onClose={() => setOpen(false)} onOpenReview={onOpenReview} />
    </main>
  );
}

const meta = {
  title: 'Patterns/Task/Ficha',
  component: Frame,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { task: 'bloqueada', open: true, onOpenReview: fn() },
  argTypes: {
    task: { control: 'select', options: Object.keys(TASKS) },
    open: { control: 'boolean' },
  },
} satisfies Meta<typeof Frame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** La card «Cadena de sesiones y avisos»: seis hijos verdes, la suite ya no terminaba en la base y la verificación conjunta la bloqueó. */
export const Default: Story = {};

export const Playground: Story = {};

/** Igual que Default: lo primero es cómo destrabarla, con el aviso de que el check ya fallaba antes. */
export const Bloqueada: Story = { args: { task: 'bloqueada' } };

/** «Retención de worktrees»: tres hijos (uno espera a otro), integrada, juez a favor y publicada. */
export const Completada: Story = { args: { task: 'completada' } };

/** Una tarea directa sin hijos: dos rondas con el juez entre medias. */
export const Directa: Story = { args: { task: 'directa' } };

/** La ficha de un hijo suelto: «cadena» falló dos checks en la primera ronda y pasó en la segunda. */
export const Hijo: Story = { args: { task: 'hijo' } };

/** Cerrada: pulsa el botón para abrirla y Esc para recogerla. */
export const Cerrada: Story = { args: { open: false } };

/* ---------- HTML exportado ---------- */

interface ExportProps {
  task: TaskKey;
  theme: 'dark' | 'light';
}

/**
 * El `.html` que descarga «Exportar HTML», dentro de un iframe: el mismo `TaskDocument` con el CSS sacado de
 * la página (tokens y clases que usa), sin scripts ni recursos externos.
 */
function Exported({ task: key, theme }: ExportProps) {
  const task = TASKS[key];
  const [html, setHtml] = useState('');
  /* El CSS se lee de las hojas ya cargadas: después de pintar, cuando están todas. */
  useLayoutEffect(() => {
    setHtml(taskHtml(task, { css: collectCss(taskMarkup(task)), theme, exportedAt: new Date('2026-12-04T22:30:00Z') }));
  }, [task, theme]);
  const size = useMemo(() => `${Math.round(new Blob([html]).size / 1024)} KB`, [html]);
  const wrap: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 12, height: '100vh', padding: 16, boxSizing: 'border-box' };
  return (
    <main style={wrap}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <h1 style={{ margin: 0, font: 'var(--ph-type-headline)' }}>HTML exportado</h1>
        <Button size="sm" variant="secondary" icon="download" onPress={() => downloadTaskHtml(task, { theme })}>
          Descargar
        </Button>
        <span style={{ color: 'var(--ph-ink-2)', font: 'var(--ph-type-support)' }}>
          ficha-{task.id.slice(5, 13)}.html · {size} · sin scripts
        </span>
      </div>
      <iframe title={`HTML exportado de ${taskTitle(task, 60)}`} srcDoc={html} style={{ flex: 1, border: 0, borderRadius: 12, background: 'var(--ph-canvas)' }} />
    </main>
  );
}

export const HTMLExportado: StoryObj<typeof Exported> = {
  name: 'HTML exportado',
  render: (args) => <Exported {...args} />,
  args: { task: 'bloqueada', theme: 'dark' },
  argTypes: {
    task: { control: 'select', options: Object.keys(TASKS) },
    theme: { control: 'inline-radio', options: ['dark', 'light'] },
  },
};
