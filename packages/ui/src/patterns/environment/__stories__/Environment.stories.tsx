import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '../../../components/Button/Button';
import { EnvironmentSheet } from '../EnvironmentSheet';
import { ALL_PROJECTS, serviceState, type EnvAction, type EnvLoad, type EnvProject, type EnvService, type EnvSnapshot } from '../model';
import { REGISTRO, sinCompose, sinDocker, snapshot } from './fixtures';

const DATA = { todo: snapshot, sinCompose, sinDocker } satisfies Record<string, EnvSnapshot>;
const NEXT: Record<EnvAction, string> = { start: 'running', stop: 'exited', restart: 'running' };

interface FrameProps {
  data: keyof typeof DATA;
  state: 'ready' | 'loading' | 'error';
  project?: string;
  open: boolean;
  /** Solo lectura: el host no ofrece acciones ni registro. */
  readOnly: boolean;
  /** La acción falla con este mensaje. */
  failWith?: string;
  onAction?: (project: string, service: string, action: EnvAction) => void;
  onOpenInCanvas?: (url: string, title: string) => void;
  onOpenExternal?: (url: string) => void;
}

/** La mesa reducida a lo que abre la hoja, con un host de mentira que aplica la acción tras una espera. */
function Frame({ data, state, project, open: initial, readOnly, failWith, onAction, onOpenInCanvas, onOpenExternal }: FrameProps) {
  const [open, setOpen] = useState(initial);
  const [current, setCurrent] = useState<EnvSnapshot>(DATA[data]);
  useEffect(() => setOpen(initial), [initial]);
  useEffect(() => setCurrent(DATA[data]), [data]);
  const load: EnvLoad =
    state === 'loading' ? { state: 'loading' } : state === 'error' ? { state: 'error', message: 'El host se desconectó; el resultado de la operación es desconocido.' } : { state: 'ready', snapshot: current };
  const act = async (target: EnvProject, service: EnvService, action: EnvAction) => {
    onAction?.(target.id, service.name, action);
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (failWith) throw new Error(failWith);
    setCurrent((now) => ({
      ...now,
      projects: now.projects.map((item) =>
        item.id !== target.id
          ? item
          : { ...item, services: item.services.map((row) => (row.name === service.name ? { ...row, status: NEXT[action], state: serviceState(NEXT[action]), containers: Math.max(1, row.containers) } : row)) },
      ),
    }));
  };
  return (
    <div style={{ minHeight: '100vh', padding: 48, boxSizing: 'border-box' }}>
      <Button variant="secondary" icon="plug" onPress={() => setOpen(true)}>
        Entorno
      </Button>
      <EnvironmentSheet
        key={`${data}-${project}`}
        load={load}
        isOpen={open}
        onClose={() => setOpen(false)}
        defaultProject={project}
        onRefresh={() => setCurrent(DATA[data])}
        onAction={readOnly ? undefined : act}
        onLogs={readOnly ? undefined : async () => REGISTRO}
        onOpenInCanvas={onOpenInCanvas}
        onOpenExternal={onOpenExternal}
      />
    </div>
  );
}

const meta = {
  title: 'Patterns/Environment/Sheet',
  component: Frame,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { data: 'todo', state: 'ready', open: true, readOnly: false, onAction: fn(), onOpenInCanvas: fn(), onOpenExternal: fn() },
  argTypes: {
    data: { control: 'select', options: Object.keys(DATA) },
    state: { control: 'inline-radio', options: ['ready', 'loading', 'error'] },
    project: { control: 'select', options: [undefined, ALL_PROJECTS, ...snapshot.projects.map((project) => project.id)] },
    open: { control: 'boolean' },
    readOnly: { control: 'boolean' },
    failWith: { control: 'text' },
  },
} satisfies Meta<typeof Frame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** El proyecto abierto: sus servicios, con estado, direcciones y lo que se puede pedir, y sus puertos. */
export const Default: Story = {};

export const Playground: Story = {};

/** Todos los proyectos: los que tienen servicios, el que no se pudo consultar y, al pie, los que no tienen Compose. */
export const Todos: Story = { args: { project: ALL_PROJECTS } };

/** Detener un servicio del proyecto abierto no pregunta: se pide y la fila dice «En curso…» hasta que el host contesta. */
export const Detener: Story = {
  play: async ({ args }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Entorno' }));
    await userEvent.click(sheet.getByRole('button', { name: 'Detener web en tienda-web' }));
    await expect(args.onAction).toHaveBeenCalledWith('tienda', 'web', 'stop');
    await waitFor(() => expect(sheet.getByRole('button', { name: 'Iniciar web en tienda-web' })).toBeVisible());
  },
};

/** Un servicio de otro proyecto pide tu sí antes de detenerse; cancelar no pide nada al host. */
export const OtroProyecto: Story = {
  args: { project: 'blog' },
  play: async ({ args }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Entorno' }));
    await userEvent.click(sheet.getByRole('button', { name: 'Detener sitio en blog' }));
    const confirm = within(await screen.findByRole('alertdialog'));
    await expect(confirm.getByText(/otro proyecto/)).toBeVisible();
    await expect(args.onAction).not.toHaveBeenCalled();
    await userEvent.click(confirm.getByRole('button', { name: 'Detener sitio' }));
    await expect(args.onAction).toHaveBeenCalledWith('blog', 'sitio', 'stop');
  },
};

/** El registro se abre debajo de su fila, en el plano hundido. */
export const Registro: Story = {
  play: async () => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Entorno' }));
    await userEvent.click(sheet.getByRole('button', { name: 'Registro de web en tienda-web' }));
    await expect(await sheet.findByText(/pasarela sin respuesta/)).toBeVisible();
  },
};

/** Abrir la dirección de un servicio crea un navegador en el lienzo. */
export const AbrirEnElLienzo: Story = {
  play: async ({ args }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Entorno' }));
    await userEvent.click(sheet.getByRole('button', { name: 'Abrir http://127.0.0.1:8080/ en el lienzo' }));
    await expect(args.onOpenInCanvas).toHaveBeenCalledWith('http://127.0.0.1:8080/', 'web');
  },
};

/** La acción falla: el motivo se ve y el estado no cambia. */
export const AccionFallida: Story = {
  args: { failWith: 'docker: port is already allocated' },
  play: async () => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Entorno' }));
    await userEvent.click(sheet.getByRole('button', { name: 'Iniciar db en tienda-web' }));
    await expect(await sheet.findByText(/port is already allocated/)).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Iniciar db en tienda-web' })).toBeVisible();
  },
};

/** El proyecto abierto no tiene Compose: se dice, sin inventar servicios. */
export const SinCompose: Story = { args: { data: 'sinCompose' } };

/** Docker no responde: cada proyecto trae el motivo que dio el host. */
export const SinDocker: Story = { args: { data: 'sinDocker', project: ALL_PROJECTS } };

/** Mientras se consulta. */
export const Cargando: Story = { args: { state: 'loading' } };

/** No se pudo leer (host desconectado): el motivo y «Reintentar». */
export const ErrorDeLectura: Story = { args: { state: 'error' } };

/** Sin acciones conectadas: la hoja solo lee, no pinta botones que no hacen nada. */
export const SoloLectura: Story = { args: { readOnly: true } };

/** Cerrada: pulsa «Entorno». */
export const Cerrada: Story = { args: { open: false } };
