import type { Meta, StoryObj } from '@storybook/react-vite';
import { ICON_NAMES } from '../Icon/iconNames';
import { Disclosure, DisclosureGroup } from './Disclosure';

const meta = {
  title: 'Components/Disclosure',
  component: Disclosure,
  tags: ['!autodocs'],
  args: {
    title: 'Variables de entorno',
    children: 'PHANTOM_HOME, PHANTOM_WORKTREES y otras 6 variables se inyectan en cada terminal de la sesión.',
    isDisabled: false,
    headingLevel: 3,
  },
  argTypes: {
    icon: { control: 'select', options: [undefined, ...ICON_NAMES] },
    headingLevel: { control: 'inline-radio', options: [2, 3, 4, 5, 6] },
    meta: { control: 'text' },
  },
  decorators: [(Story) => <div style={{ width: 380 }}><Story /></div>],
} satisfies Meta<typeof Disclosure>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { icon: 'settings', meta: '8', defaultExpanded: true } };
export const Expanded: Story = { args: { defaultExpanded: true } };
export const WithIconAndMeta: Story = { args: { icon: 'branch', title: 'Worktrees', meta: '3' } };
export const Disabled: Story = { args: { isDisabled: true } };

export const Accordion: Story = {
  render: () => (
    <DisclosureGroup defaultExpandedKeys={['terminal']}>
      <Disclosure id="terminal" icon="terminal" title="Terminal" meta="zsh">Fuente, tamaño y shell por defecto de las terminales nuevas.</Disclosure>
      <Disclosure id="agentes" icon="bot" title="Agentes" meta="2">Modelo por defecto y permisos de cada agente.</Disclosure>
      <Disclosure id="worktrees" icon="branch" title="Worktrees" meta="3">Carpeta base y limpieza automática al cerrar una sesión.</Disclosure>
    </DisclosureGroup>
  ),
};

export const Matrix: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 24 }}>
      <Disclosure title="Cerrada">Contenido</Disclosure>
      <Disclosure title="Abierta" defaultExpanded>Contenido de la sección abierta.</Disclosure>
      <Disclosure title="Deshabilitada" isDisabled>Contenido</Disclosure>
      <DisclosureGroup variant="plain" allowsMultipleExpanded defaultExpandedKeys={['a', 'b']}>
        <Disclosure id="a" title="Plain, varias abiertas" meta="1">Primera.</Disclosure>
        <Disclosure id="b" title="Segunda" meta="2">Segunda.</Disclosure>
      </DisclosureGroup>
      <DisclosureGroup variant="divided" allowsMultipleExpanded defaultExpandedKeys={['a']}>
        <Disclosure id="a" icon="bell" title="Divided" meta="2">Separadas por una línea, sin plano.</Disclosure>
        <Disclosure id="b" icon="activity" title="Sin sangría" inset="none" meta="1">El contenido ocupa todo el ancho.</Disclosure>
      </DisclosureGroup>
      <DisclosureGroup variant="sidebar" allowsMultipleExpanded defaultExpandedKeys={['a']}>
        <Disclosure id="a" title="Sidebar, abierta" inset="none">Cabecera pequeña; el chevron sale en hover.</Disclosure>
        <Disclosure id="b" title="Sidebar, cerrada" inset="none">El chevron se queda visible mientras está cerrada.</Disclosure>
        <Disclosure id="c" title="Sidebar, con conteo" meta={3} inset="none">El conteo cede su sitio al chevron en hover.</Disclosure>
      </DisclosureGroup>
      <DisclosureGroup defaultExpandedKeys={['a']}>
        <Disclosure id="a" icon="terminal" title="Contained, una abierta">Primera.</Disclosure>
        <Disclosure id="b" icon="bot" title="Segunda">Segunda.</Disclosure>
        <Disclosure id="c" icon="lock" title="Deshabilitada" isDisabled>Tercera.</Disclosure>
      </DisclosureGroup>
    </div>
  ),
};
