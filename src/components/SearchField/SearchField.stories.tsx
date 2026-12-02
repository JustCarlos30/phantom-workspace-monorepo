import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Backdrop } from '../docs/Specimen';
import { SearchField } from './SearchField';

const SIZES = ['sm', 'md', 'lg'] as const;

const meta = {
  title: 'Components/SearchField',
  component: SearchField,
  tags: ['!autodocs'],
  args: {
    'aria-label': 'Buscar sesiones',
    placeholder: 'Buscar sesiones',
    size: 'md',
    shape: 'rounded',
    variant: 'well',
    isDisabled: false,
  },
  argTypes: {
    size: { control: 'inline-radio', options: SIZES },
    shape: { control: 'inline-radio', options: ['rounded', 'pill'] },
    variant: { control: 'inline-radio', options: ['well', 'glass', 'fill'] },
    shortcut: { control: 'text' },
    label: { control: 'text' },
    description: { control: 'text' },
  },
  decorators: [(Story) => <div style={{ width: '20rem' }}><Story /></div>],
} satisfies Meta<typeof SearchField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = { args: { shortcut: '⌘K', shape: 'pill' } };
export const WithValue: Story = { args: { defaultValue: 'terminal' } };
export const Pill: Story = { args: { shape: 'pill' } };
export const WithShortcut: Story = { args: { shortcut: '⌘K' } };
export const Glass: Story = {
  args: { variant: 'glass', shape: 'pill', shortcut: '⌘K', placeholder: 'Buscar en el lienzo' },
  decorators: [(Story) => <Backdrop><Story /></Backdrop>],
};
export const WithLabel: Story = {
  args: { label: 'Rama base', placeholder: 'Filtrar ramas', description: 'Solo ramas con worktree en este equipo.' },
};
export const Disabled: Story = { args: { isDisabled: true, shortcut: '⌘K' } };

export const Controlled: Story = {
  render: (args) => {
    const [value, setValue] = useState('agente');
    return <SearchField {...args} value={value} onChange={setValue} description={`Filtrando por «${value}»`} />;
  },
};

export const Matrix: Story = {
  decorators: [(Story) => <div style={{ width: '54rem' }}><Story /></div>],
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24, alignItems: 'start' }}>
      {SIZES.map((size) => <SearchField key={size} {...args} size={size} shortcut="⌘K" />)}
      {SIZES.map((size) => <SearchField key={size} {...args} size={size} shape="pill" defaultValue="terminal" />)}
      <SearchField {...args} isDisabled />
      <SearchField {...args} isReadOnly defaultValue="main" />
      <SearchField {...args} isInvalid defaultValue="[" errorMessage="Expresión sin cerrar." />
    </div>
  ),
};
