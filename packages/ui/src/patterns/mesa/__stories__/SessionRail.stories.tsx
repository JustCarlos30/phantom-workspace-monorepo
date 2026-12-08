import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { busySessions, mapItems, projects, providers, sessions } from './fixtures';
import { MATERIALS, Mesa, onMesa } from './Mesa.decorators';
import { SessionRail } from '../SessionRail';

const meta = {
  title: 'Patterns/Mesa/SessionRail',
  component: SessionRail,
  tags: ['!autodocs'],
  decorators: [onMesa],
  args: { projects, sessions, mapItems, providers, rowsPerBlock: 6, style: { height: '40rem' } },
  argTypes: {
    defaultExpanded: { control: 'check', options: ['attention', 'working', 'rest', 'map'] },
    rowsPerBlock: { control: { type: 'number', min: 1, max: 12 } },
  },
} satisfies Meta<typeof SessionRail>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Lo que te necesita y lo que trabaja, abiertos. */
export const Default: Story = {};
export const Playground: Story = { args: { selectedId: sessions[0]?.id } };
/** Una sesión elegida: el lienzo vuela hasta ella. */
export const Selected: Story = { args: { selectedId: sessions[1]?.id } };
/** Sin sesiones ni nada en el mapa: dice qué aparecerá aquí y ofrece «Nueva sesión». */
export const Empty: Story = {
  args: { sessions: [], mapItems: [], onNewSession: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Nueva sesión' }));
    await expect(args.onNewSession).toHaveBeenCalledTimes(1);
  },
};
/** Conexión con el host: conectado, conectando o sin conexión (con el motivo del host). Va al pie de la barra. */
export const Host: Story = { args: { host: { state: 'connected' } } };
export const HostConnecting: Story = { args: { host: { state: 'connecting' } } };
export const HostOff: Story = {
  args: { host: { state: 'off', message: 'no encuentro el socket del host' } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status')).toHaveTextContent('Host sin conexión: no encuentro el socket del host');
  },
};
/** El mismo estado en el riel contraído, como un punto al pie. */
export const HostOffCollapsed: Story = { args: { defaultCollapsed: true, host: { state: 'off', message: 'no encuentro el socket del host' } } };
/** Sin uso que mostrar: la app dice por qué (el harness no lo da) y el pie no calla. No se pinta ningún porcentaje. */
export const UsageUnavailable: Story = {
  args: { providers: [], usageNote: 'Sin dato del harness', host: { state: 'connected' } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('region', { name: 'Uso de proveedores' })).toHaveTextContent('Sin dato del harness');
  },
};
/** Más de veinte sesiones: cada sección muestra unas filas y «Mostrar N más» despliega el resto ahí mismo. */
export const Busy: Story = { args: { sessions: busySessions } };
/** Todas las secciones abiertas: también reposo y mapa. */
export const AllOpen: Story = { args: { defaultExpanded: ['attention', 'working', 'rest', 'map'] } };

/** Tarjeta de detalle: con el puntero sobre una fila sale lo que la fila calla (motivo, repositorio, cuánto lleva, plan). */
export const Detail: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.hover(await canvas.findByRole('option', { name: /^Barra lateral con primitivas/ }));
  },
};

/** Acciones por fila: «Más» al pasar el ratón o con foco (abrir, detener o reanudar, renombrar, archivar). */
export const WithActions: Story = { args: { onSessionAction: fn() } };
/** Filtro escrito: solo quedan las secciones con coincidencias, abiertas. */
export const Filtered: Story = { args: { defaultFilter: 'claude' } };
/** Contraída a riel: una ficha por sesión (las que te necesitan primero, con su señal) y «+N» para el resto; pulsarla va a esa sesión. */
export const Collapsed: Story = { args: { defaultCollapsed: true } };

/** Material × tema: satín profundo, vidrio y sólido. */
export const Matrix: Story = {
  decorators: [],
  render: (args) => (
    <div style={{ display: 'flex', gap: 'var(--ph-gap-group)' }}>
      {MATERIALS.map((material) => (
        <Mesa key={material} material={material}>
          <SessionRail {...args} aria-label={`Resumen del espacio, ${material}`} />
        </Mesa>
      ))}
    </div>
  ),
};
