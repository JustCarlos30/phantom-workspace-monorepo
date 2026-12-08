import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { Button } from '../../../components/Button/Button';
import { HistorySheet } from '../HistorySheet';
import { ALL_BRANCHES, type HistoryGraph, type HistoryLoad } from '../model';
import { conMas, detailOf, diffs, graph, sessions, sinRepositorio } from './fixtures';

const DATA = { repositorio: graph, conMas, sinRepositorio } satisfies Record<string, HistoryGraph>;

/** Las fixtures son del 2026-12-07: las fechas de la lista se leen contra ese día. */
const NOW = new Date('2026-12-07T19:00:00Z');

interface FrameProps {
  data: keyof typeof DATA;
  state: 'ready' | 'loading' | 'error';
  branch: string;
  open: boolean;
  /** El detalle o el diff fallan con este mensaje. */
  failWith?: string;
  /** Con editor: el menú de cada archivo ofrece «Abrir en el editor». */
  editor: boolean;
  onOpenFile?: (path: string) => void;
  onLoadMore?: () => void;
}

const wait = () => new Promise((resolve) => setTimeout(resolve, 150));

/** La mesa reducida a lo que abre la hoja, con un repositorio de mentira que contesta tras una espera. */
function Frame({ data, state, branch, open: initial, failWith, editor, onOpenFile, onLoadMore }: FrameProps) {
  const [open, setOpen] = useState(initial);
  useEffect(() => setOpen(initial), [initial]);
  const load: HistoryLoad = state === 'loading' ? { state: 'loading' } : state === 'error' ? { state: 'error', message: 'Host sin conexión' } : { state: 'ready', graph: DATA[data] };
  return (
    <div style={{ minHeight: '100vh', padding: 48, boxSizing: 'border-box' }}>
      <Button variant="secondary" icon="branch" onPress={() => setOpen(true)}>
        Historial
      </Button>
      <HistorySheet
        key={`${data}-${branch}-${failWith}`}
        load={load}
        isOpen={open}
        onClose={() => setOpen(false)}
        project={{ name: 'tienda-web' }}
        sessions={sessions}
        defaultBranch={branch}
        now={NOW}
        onRefresh={() => undefined}
        onLoadMore={onLoadMore}
        onOpenFile={editor ? onOpenFile : undefined}
        onCommit={async (oid) => {
          await wait();
          if (failWith) throw new Error(failWith);
          return detailOf(oid);
        }}
        onDiff={async (_oid, file) => {
          await wait();
          if (failWith) throw new Error(failWith);
          return diffs[file.path] ?? { hunks: [] };
        }}
      />
    </div>
  );
}

const meta = {
  title: 'Patterns/History/Sheet',
  component: Frame,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { data: 'repositorio', state: 'ready', branch: ALL_BRANCHES, open: true, editor: true, onOpenFile: fn(), onLoadMore: fn() },
  argTypes: {
    data: { control: 'select', options: Object.keys(DATA) },
    state: { control: 'inline-radio', options: ['ready', 'loading', 'error'] },
    branch: { control: 'select', options: [ALL_BRANCHES, 'main', 'phantom/terminal-s-carrito', 'phantom/terminal-s-pagos', 'origin/main'] },
    open: { control: 'boolean' },
    editor: { control: 'boolean' },
    failWith: { control: 'text' },
  },
} satisfies Meta<typeof Frame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Todas las ramas: la del proyecto en su color, la sesión que sigue trabajando al lado y la que ya se mezcló. */
export const Default: Story = {};

export const Playground: Story = {};

/** Solo la rama del proyecto: lo que alcanza `main`, sin el trabajo aún sin integrar. */
export const RamaDelProyecto: Story = { args: { branch: 'main' } };

/** La rama de una sesión, nombrada por la sesión dueña. */
export const RamaDeSesion: Story = { args: { branch: 'phantom/terminal-s-carrito' } };

/** Elegir un commit enseña su mensaje y sus archivos; un commit pequeño trae los diff abiertos. */
export const ElegirCommit: Story = {
  play: async () => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Historial' }));
    await userEvent.click(sheet.getByRole('option', { name: /Carrito: el total se recalcula/ }));
    await expect(await sheet.findByText(/dejaba el total viejo/)).toBeVisible();
    await expect(await sheet.findByText(/linea\.precio \* linea\.cantidad/)).toBeVisible();
  },
};

/** Una mezcla con cinco archivos: plegados, con sus cuentas; el diff se lee al desplegar. Binario y renombrado lo dicen. */
export const Mezcla: Story = {
  play: async ({ args }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Historial' }));
    await userEvent.click(sheet.getByRole('option', { name: /Integrar la pasarela de pagos/ }));
    await expect(await sheet.findByText(/respecto a su primer padre/)).toBeVisible();
    await userEvent.click(sheet.getByRole('button', { name: 'Desplegar logo-pasarela.png' }));
    await expect(await sheet.findByText(/Archivo binario/)).toBeVisible();
    await userEvent.click(sheet.getByRole('button', { name: 'Acciones de cliente.ts' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Abrir en el editor' }));
    await expect(args.onOpenFile).toHaveBeenCalledWith('src/pagos/cliente.ts');
  },
};

/** El detalle falla: el motivo y «Reintentar», sin archivos inventados. */
export const DetalleFallido: Story = { args: { failWith: 'bad object f1a9c07' } };

/** El host leyó los primeros commits y hay más: «Leer más commits» al pie. */
export const HayMas: Story = { args: { data: 'conMas' } };

/** La carpeta no es un repositorio: lo dice con el motivo del host. */
export const SinRepositorio: Story = { args: { data: 'sinRepositorio' } };

export const Cargando: Story = { args: { state: 'loading' } };

/** No se pudo leer (host desconectado): el motivo y «Reintentar». */
export const ErrorDeLectura: Story = { args: { state: 'error' } };

/** Sin editor conectado: el menú del archivo solo copia la ruta. */
export const SinEditor: Story = { args: { editor: false } };

/** Cerrada: pulsa «Historial». */
export const Cerrada: Story = { args: { open: false } };
