import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { busySessions, projects, sessions } from '../sidebar/fixtures';
import { mapItems, providers } from './fixtures';
import { MATERIALS, Mesa, onMesa } from './Mesa.decorators';
import { SessionRail } from './SessionRail';

const meta = {
  title: 'Patterns/Mesa/SessionRail',
  component: SessionRail,
  tags: ['!autodocs'],
  decorators: [onMesa],
  args: { projects, sessions, mapItems, providers, rowsPerBlock: 6, style: { height: '40rem' } },
  argTypes: {
    defaultExpanded: { control: 'check', options: ['attention', 'working', 'rest', 'map', 'providers'] },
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
/** Sin sesiones ni nada en el mapa: cada bloque lo dice en una línea. */
export const Empty: Story = { args: { sessions: [], mapItems: [] } };
/** Más de veinte sesiones: no hay scroll; cada bloque muestra unas filas y resume el resto en «N más». */
export const Busy: Story = { args: { sessions: busySessions } };
/** Todos los bloques abiertos: reposo, mapa y proveedores con su uso. */
export const AllOpen: Story = { args: { defaultExpanded: ['attention', 'working', 'rest', 'map', 'providers'] } };

/** Acciones por fila: «Más» al pasar el ratón o con foco (abrir, detener o reanudar, renombrar, archivar). */
export const WithActions: Story = { args: { onSessionAction: fn() } };
/** Filtro escrito: los bloques cuentan solo lo que coincide. */
export const Filtered: Story = { args: { defaultFilter: 'claude' } };
/** Contraída a riel: un botón por bloque con su cuenta; al pulsar se abre con ese bloque. */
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
