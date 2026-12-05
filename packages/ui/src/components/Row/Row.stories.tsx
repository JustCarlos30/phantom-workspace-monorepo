import type { Meta, StoryObj } from '@storybook/react-vite';
import { IconButton } from '../IconButton/IconButton';
import { ICON_NAMES } from '../Icon/iconNames';
import { Row, RowItem, RowList, RowSection } from './Row';

const STATUSES = ['working', 'attention', 'error', 'done', 'paused'] as const;

const acciones = (
  <>
    <IconButton icon="copy" size="xs" aria-label="Duplicar sesión" />
    <IconButton icon="more" size="xs" aria-label="Más acciones" />
  </>
);

const meta = {
  title: 'Components/Row',
  component: Row,
  tags: ['!autodocs'],
  args: { children: 'Arreglar el arranque en frío', icon: 'terminal', size: 'md', isDisabled: false },
  argTypes: {
    size: { control: 'inline-radio', options: ['md', 'lg'] },
    icon: { control: 'select', options: [undefined, ...ICON_NAMES] },
    status: { control: 'select', options: [undefined, ...STATUSES] },
    meta: { control: 'text' },
    actions: { control: false },
  },
  decorators: [(Story) => <div style={{ width: 320 }}><Story /></div>],
} satisfies Meta<typeof Row>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { meta: '12 min', actions: acciones } };
export const Selected: Story = { args: { defaultSelected: true, meta: '12 min' } };
export const WithStatus: Story = { args: { icon: undefined, status: 'working', live: true, meta: 'main' } };
export const WithActions: Story = { args: { meta: '⌘1', actions: acciones } };
export const Large: Story = { args: { size: 'lg', meta: 'hace 3 h' } };
/** Densa: 28 px y texto de apoyo. Para listas largas y secundarias; la barra de sesiones usa `md`. */
export const Small: Story = { args: { size: 'sm', meta: 'hace 3 h' } };
export const Truncated: Story = { args: { children: 'Migrar el almacenamiento de sesiones a SQLite y limpiar los worktrees huérfanos', meta: 'ayer' } };
export const Disabled: Story = { args: { isDisabled: true, meta: 'archivada' } };

export const List: Story = {
  render: () => (
    <RowList aria-label="Sesiones" defaultSelectedKeys={['cold']} disabledKeys={['old']}>
      <RowSection title="Hoy">
        <RowItem id="cold" status="attention" meta="2 min" actions={acciones}>Arreglar el arranque en frío</RowItem>
        <RowItem id="tabs" status="working" live meta="12 min" actions={acciones}>Primitivas de estructura</RowItem>
        <RowItem id="docs" status="done" meta="1 h">Rehacer la página de Foundations</RowItem>
      </RowSection>
      <RowSection title="Esta semana">
        <RowItem id="sql" status="paused" meta="lun">Migrar sesiones a SQLite</RowItem>
        <RowItem id="old" icon="lock" meta="archivada">Prototipo de lienzo</RowItem>
      </RowSection>
    </RowList>
  ),
};

export const MultipleSelection: Story = {
  render: () => (
    <RowList aria-label="Worktrees que limpiar" selectionMode="multiple" defaultSelectedKeys={['a', 'c']}>
      <RowItem id="a" icon="branch" meta="14 archivos">feature/canvas</RowItem>
      <RowItem id="b" icon="branch" meta="2 archivos">fix/cold-start</RowItem>
      <RowItem id="c" icon="branch" meta="sin cambios">chore/tokens</RowItem>
    </RowList>
  ),
};

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 2 }}>
      {(['md', 'lg'] as const).flatMap((size) => [
        <Row key={`${size}-1`} size={size} icon="terminal" meta="12 min">Reposo</Row>,
        <Row key={`${size}-2`} size={size} icon="terminal" meta="12 min" defaultSelected>Seleccionada</Row>,
        <Row key={`${size}-3`} size={size} status="working" meta="main" actions={acciones}>Con estado y acciones</Row>,
        <Row key={`${size}-4`} size={size} icon="terminal" meta="12 min" isDisabled>Deshabilitada</Row>,
      ])}
    </div>
  ),
};
