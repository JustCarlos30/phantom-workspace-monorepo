import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../Button/Button';
import { IconButton } from '../IconButton/IconButton';
import { Status } from '../Status/Status';
import { Surface } from './Surface';

const PLANES = ['well', 'flat', 'raised', 'float'] as const;
const RADII = ['control', 'group', 'panel', 'window'] as const;
const INSETS = ['none', 'group', 'panel', 'window'] as const;

const contenido = (
  <>
    <Surface.Header title="Worktree feature/canvas" actions={<IconButton icon="more" size="sm" aria-label="Más acciones" />} />
    <Surface.Body>
      <Status status="working" live>Agente trabajando</Status>
      <span>3 terminales abiertas, 14 archivos cambiados.</span>
    </Surface.Body>
  </>
);

const meta = {
  title: 'Components/Surface',
  component: Surface,
  tags: ['!autodocs'],
  args: { plane: 'flat', radius: 'panel', inset: 'panel', children: contenido, style: { width: 360 } },
  argTypes: {
    plane: { control: 'inline-radio', options: PLANES },
    radius: { control: 'inline-radio', options: RADII },
    inset: { control: 'inline-radio', options: INSETS },
    as: { control: 'inline-radio', options: ['div', 'section', 'aside', 'article'] },
    children: { control: false },
  },
} satisfies Meta<typeof Surface>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { plane: 'raised' } };
export const Well: Story = { args: { plane: 'well' } };
export const Flat: Story = { args: { plane: 'flat' } };
export const Raised: Story = { args: { plane: 'raised' } };
export const Float: Story = { args: { plane: 'float', radius: 'group', inset: 'group' } };

export const WithActions: Story = {
  args: {
    children: (
      <>
        <Surface.Header
          title="Sesiones"
          meta="7 abiertas"
          actions={<><Button size="sm" variant="ghost">Archivar</Button><Button size="sm" icon="plus">Nueva</Button></>}
        />
        <Surface.Body>La cabecera reparte título y acciones; el cuerpo separa su contenido con el hueco de lo relacionado.</Surface.Body>
      </>
    ),
  },
};

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 200px)', gap: 16 }}>
      {RADII.flatMap((radius) => PLANES.map((plane) => (
        <Surface key={`${radius}-${plane}`} plane={plane} radius={radius} inset="group">
          {plane} · {radius}
        </Surface>
      )))}
    </div>
  ),
};
