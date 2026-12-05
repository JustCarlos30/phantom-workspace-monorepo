import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ICON_NAMES } from '../Icon/iconNames';
import { TextField } from './TextField';

const SIZES = ['sm', 'md', 'lg'] as const;

const meta = {
  title: 'Components/TextField',
  component: TextField,
  tags: ['!autodocs'],
  args: {
    label: 'Nombre de la sesión',
    placeholder: 'Refactor del panel de agentes',
    size: 'md',
    mono: false,
    isInvalid: false,
    isDisabled: false,
    isReadOnly: false,
  },
  argTypes: {
    size: { control: 'inline-radio', options: SIZES },
    icon: { control: 'select', options: [undefined, ...ICON_NAMES] },
    description: { control: 'text' },
    errorMessage: { control: 'text' },
  },
  decorators: [(Story) => <div style={{ width: '20rem' }}><Story /></div>],
} satisfies Meta<typeof TextField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Playground: Story = {
  args: { icon: 'terminal', description: 'Se ve en la barra lateral y en el título de la terminal.' },
};
export const WithDescription: Story = { args: { description: 'Se ve en la barra lateral y en el título de la terminal.' } };
export const WithIcon: Story = { args: { label: 'Directorio de trabajo', icon: 'folder', mono: true, defaultValue: '~/proyectos/phantom' } };
export const Mono: Story = { args: { label: 'Rama', icon: 'branch', mono: true, defaultValue: 'phantom/terminal-8a588e2d' } };
export const Invalid: Story = {
  args: { label: 'Rama nueva', icon: 'branch', mono: true, defaultValue: 'feature/', isInvalid: true, errorMessage: 'El nombre no puede acabar en «/».' },
};
export const Disabled: Story = { args: { defaultValue: 'Sesión archivada', isDisabled: true } };
export const ReadOnly: Story = {
  args: { label: 'Worktree', icon: 'lock', mono: true, defaultValue: '~/.local/state/phantom-workspace/worktrees/8a588e2d', isReadOnly: true },
};
export const Uncontrolled: Story = { args: { defaultValue: 'Migrar tokens de color' } };

export const Controlled: Story = {
  render: (args) => {
    const [value, setValue] = useState('Migrar tokens de color');
    return <TextField {...args} value={value} onChange={setValue} description={`${value.length} caracteres`} />;
  },
};

export const Matrix: Story = {
  decorators: [(Story) => <div style={{ width: '54rem' }}><Story /></div>],
  render: (args) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 24, alignItems: 'start' }}>
      {SIZES.map((size) => <TextField key={size} {...args} size={size} label={`Sesión · ${size}`} />)}
      {SIZES.map((size) => (
        <TextField key={size} {...args} size={size} label={`Rama · ${size}`} icon="branch" mono defaultValue="main" />
      ))}
      <TextField {...args} label="Inválido" defaultValue="feature/" isInvalid errorMessage="El nombre no puede acabar en «/»." />
      <TextField {...args} label="Deshabilitado" defaultValue="Sesión archivada" isDisabled />
      <TextField {...args} label="Solo lectura" defaultValue="~/proyectos/phantom" mono isReadOnly />
    </div>
  ),
};
